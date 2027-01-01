import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-request';
import { PrismaService } from '../../prisma/prisma.service';
import { MailAuditService } from '../audit/mail-audit.service';
import { RetryLaterError } from '../jobs/job-backoff';
import { JobsService } from '../jobs/jobs.service';
import type { MailboxConnection } from '../../generated/prisma/client';
import type { MailOutboundMessage } from '../../generated/prisma/client';
import { GraphClient, GraphError } from './graph-client';
import { OutboundMessageDto, type SendMailDto } from './dto/outbound-dtos';
import { sanitizeEmailHtml } from './mail-html';
import {
  MailboxAccessService,
  MailboxReauthRequiredError,
} from './mailbox-access.service';
import { MailboxesService } from './mailboxes.service';

const emailPattern = /^[^\s@<>()",;:\\]+@[^\s@<>()",;:\\]+\.[^\s@<>()",;:\\]+$/;
const maxRecipients = 50;
export const defaultDailySendCap = 100;
export const idempotencyHeader = 'x-camptam-key';

export interface OutboundInput {
  to: string[];
  cc?: string[];
  subject: string;
  bodyHtml: string;
  kind: 'new' | 'reply' | 'automation';
  idempotencyKey?: string;
  replyToMessageId?: string;
  scheduledFor?: Date;
  automationRunId?: bigint;
}

/** Normalises and checks an address list. Throws a 400 naming the problem (never the whole list). */
export function cleanRecipients(list: string[] | undefined, label: string) {
  const seen = new Set<string>();

  for (const raw of list ?? []) {
    const address = raw.trim().toLowerCase();

    if (address.length > 320 || !emailPattern.test(address)) {
      throw new BadRequestException(`${label} has an invalid email address`);
    }

    seen.add(address);
  }

  return [...seen];
}

/**
 * Sending through the user's own mailbox. The message is saved first (so nothing is lost), then sent as
 * draft-then-send so there is an id to look up afterwards. The send call is never repeated blindly: if its
 * outcome is unclear the row says `unknown` and a check decides, so a message cannot go out twice.
 */
@Injectable()
export class MailOutboundService {
  private readonly logger = new Logger(MailOutboundService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailboxes: MailboxesService,
    private readonly access: MailboxAccessService,
    private readonly graph: GraphClient,
    private readonly jobs: JobsService,
    private readonly audit: MailAuditService,
  ) {}

  async queueForUser(
    actor: AuthenticatedUser,
    mailboxId: number,
    dto: SendMailDto,
  ): Promise<OutboundMessageDto> {
    const mailbox = await this.mailboxes.getOwnMailbox(actor, mailboxId);
    const row = await this.queue(mailbox, actor.id, {
      to: dto.to,
      cc: dto.cc,
      subject: dto.subject,
      bodyHtml: dto.bodyHtml,
      kind: dto.replyToMessageId ? 'reply' : 'new',
      idempotencyKey: dto.idempotencyKey,
      replyToMessageId: dto.replyToMessageId,
      scheduledFor: dto.scheduledFor ? new Date(dto.scheduledFor) : undefined,
    });

    return this.toDto(row);
  }

  /** Used by users and by automations: checks, saves, and schedules the send job. */
  async queue(
    mailbox: MailboxConnection,
    actorId: number | null,
    input: OutboundInput,
  ): Promise<MailOutboundMessage> {
    if (mailbox.status !== 'connected') {
      throw new BadRequestException('Reconnect this mailbox before sending');
    }

    // Drafts need Mail.ReadWrite; mailboxes connected before sending existed lack it.
    if (
      !mailbox.grantedScopes.includes('Mail.Send') ||
      !mailbox.grantedScopes.includes('Mail.ReadWrite')
    ) {
      throw new BadRequestException(
        'This mailbox was connected without permission to send. Reconnect it.',
      );
    }

    const key = input.idempotencyKey ?? randomUUID();
    const existing = await this.prisma.mailOutboundMessage.findUnique({
      where: {
        mailboxConnectionId_idempotencyKey: {
          mailboxConnectionId: mailbox.id,
          idempotencyKey: key,
        },
      },
    });

    // The same request again (a double click, a retry after a timeout): answer with the first one.
    if (existing) return existing;

    const to = cleanRecipients(input.to, 'To');
    const cc = cleanRecipients(input.cc, 'Cc').filter((a) => !to.includes(a));

    if (to.length + cc.length > maxRecipients) {
      throw new BadRequestException(
        `A message can have at most ${maxRecipients} recipients`,
      );
    }

    if (/[\r\n]/.test(input.subject) || input.subject.trim() === '') {
      throw new BadRequestException('The subject is empty or has line breaks');
    }

    const scheduledFor = input.scheduledFor ?? new Date();

    if (Number.isNaN(scheduledFor.getTime())) {
      throw new BadRequestException('The send time is not a valid date');
    }

    await this.assertUnderDailyCap(mailbox);

    const body = sanitizeEmailHtml(input.bodyHtml).html;

    if (body.trim() === '') {
      throw new BadRequestException('The message is empty');
    }

    const row = await this.prisma.mailOutboundMessage.create({
      data: {
        organizationId: mailbox.organizationId,
        mailboxConnectionId: mailbox.id,
        idempotencyKey: key,
        kind: input.kind,
        replyToMessageId: input.replyToMessageId ?? null,
        toAddresses: to,
        ccAddresses: cc,
        subject: input.subject.trim(),
        bodyHtml: body,
        scheduledFor,
        automationRunId: input.automationRunId ?? null,
        createdBy: actorId === null ? null : BigInt(actorId),
      },
    });

    await this.jobs.enqueue(
      'mail.outbound.send',
      { outboundId: Number(row.id) },
      {
        organizationId: Number(mailbox.organizationId),
        runAt: scheduledFor,
        maxAttempts: 8,
        dedupeKey: `outbound:${row.id}`,
      },
    );
    await this.audit.record({
      organizationId: Number(mailbox.organizationId),
      userId: actorId ?? undefined,
      mailboxConnectionId: mailbox.id,
      action: 'mail.outbound.queued',
      resourceType: 'outbound',
      resourceId: String(row.id),
      status: 'success',
      metadata: { kind: input.kind, recipients: to.length + cc.length },
    });

    return row;
  }

  async listForUser(
    actor: AuthenticatedUser,
    mailboxId: number,
  ): Promise<OutboundMessageDto[]> {
    const mailbox = await this.mailboxes.getOwnMailbox(actor, mailboxId);
    const rows = await this.prisma.mailOutboundMessage.findMany({
      where: { mailboxConnectionId: mailbox.id },
      orderBy: { id: 'desc' },
      take: 50,
    });

    return rows.map((row) => this.toDto(row));
  }

  async cancel(
    actor: AuthenticatedUser,
    mailboxId: number,
    outboundId: number,
  ): Promise<OutboundMessageDto> {
    const mailbox = await this.mailboxes.getOwnMailbox(actor, mailboxId);
    const changed = await this.prisma.mailOutboundMessage.updateMany({
      where: {
        id: BigInt(outboundId),
        mailboxConnectionId: mailbox.id,
        state: 'queued',
      },
      data: { state: 'cancelled', modifiedDate: new Date() },
    });
    const row = await this.prisma.mailOutboundMessage.findFirst({
      where: { id: BigInt(outboundId), mailboxConnectionId: mailbox.id },
    });

    if (!row) throw new NotFoundException('Message not found');

    if (changed.count === 0) {
      throw new BadRequestException(
        'This message is already being sent and can no longer be cancelled',
      );
    }

    return this.toDto(row);
  }

  /** The send job. Safe to run twice: only one run can move a message out of `queued`. */
  async process(outboundId: number): Promise<void> {
    const claimed = await this.prisma.$queryRaw<{ id: bigint }[]>`
      UPDATE mail_outbound_messages
         SET state = 'submitting', submitted_at = NOW(), modified_date = NOW()
       WHERE id = ${outboundId} AND state = 'queued' AND scheduled_for <= NOW()
       RETURNING id`;

    if (claimed.length === 0) {
      // Not due yet (clock differences of a moment, or a job that ran early): come back, never drop it.
      const waiting = await this.prisma.mailOutboundMessage.findFirst({
        where: { id: BigInt(outboundId), state: 'queued' },
      });

      if (waiting) {
        throw new RetryLaterError(
          'Not due yet',
          Math.max(1_000, waiting.scheduledFor.getTime() - Date.now()),
        );
      }

      return;
    }

    const row = await this.prisma.mailOutboundMessage.findUniqueOrThrow({
      where: { id: BigInt(outboundId) },
    });
    const mailbox = await this.prisma.mailboxConnection.findFirst({
      where: {
        id: row.mailboxConnectionId,
        organizationId: row.organizationId,
        isDeleted: false,
      },
    });

    if (!mailbox || mailbox.status !== 'connected') {
      await this.finish(row.id, 'failed', 'mailbox_not_connected');

      return;
    }

    const access = this.access.forMailbox(mailbox.organizationId, mailbox.id);
    let draftId = row.draftProviderId;

    try {
      if (!draftId) {
        draftId = await this.createDraft(access, row);
        await this.prisma.mailOutboundMessage.update({
          where: { id: row.id },
          data: { draftProviderId: draftId },
        });
      }
    } catch (error) {
      await this.failBeforeSend(mailbox, row, error);

      return;
    }

    try {
      await this.graph.send(access, {
        method: 'POST',
        path: `/me/messages/${encodeURIComponent(draftId)}/send`,
      });
    } catch (error) {
      await this.failDuringSend(mailbox, row, error);

      return;
    }

    await this.prisma.mailOutboundMessage.update({
      where: { id: row.id },
      data: { state: 'accepted', acceptedAt: new Date(), errorCode: null },
    });
    await this.audit.record({
      organizationId: Number(mailbox.organizationId),
      mailboxConnectionId: mailbox.id,
      action: 'mail.outbound.accepted',
      resourceType: 'outbound',
      resourceId: String(row.id),
      status: 'success',
    });
  }

  /** Decides what really happened to messages whose outcome we did not see. */
  async reconcile(outboundId: number): Promise<MailOutboundMessage['state']> {
    const row = await this.prisma.mailOutboundMessage.findFirst({
      where: { id: BigInt(outboundId), state: 'unknown' },
    });

    if (!row) return 'accepted';

    if (!row.draftProviderId) {
      await this.finish(row.id, 'failed', 'no_draft');

      return 'failed';
    }

    const access = this.access.forMailbox(
      row.organizationId,
      row.mailboxConnectionId,
    );

    try {
      const message = await this.graph.request<{ isDraft?: boolean }>(access, {
        path: `/me/messages/${encodeURIComponent(row.draftProviderId)}`,
        query: { $select: 'isDraft' },
      });

      if (message.isDraft === false) {
        await this.prisma.mailOutboundMessage.update({
          where: { id: row.id },
          data: { state: 'accepted', acceptedAt: new Date(), errorCode: null },
        });

        return 'accepted';
      }

      // Still a draft: Microsoft never sent it, so sending it again cannot duplicate anything.
      await this.finish(row.id, 'failed', 'not_sent_confirmed');

      return 'failed';
    } catch (error) {
      if (error instanceof GraphError && error.status === 404) {
        // Gone from Drafts, so most likely sent and moved; we cannot be sure. Say so rather than guess.
        await this.prisma.mailOutboundMessage.update({
          where: { id: row.id },
          data: { errorCode: 'draft_not_found' },
        });
      }

      return 'unknown';
    }
  }

  /** Queues a check for every message stuck in `unknown` for more than a minute. */
  async enqueueReconciles(): Promise<number> {
    const stuck = await this.prisma.mailOutboundMessage.findMany({
      where: {
        state: 'unknown',
        submittedAt: { lt: new Date(Date.now() - 60_000) },
      },
      take: 50,
      select: { id: true, organizationId: true },
    });

    for (const row of stuck) {
      await this.jobs.enqueue(
        'mail.outbound.reconcile',
        { outboundId: Number(row.id) },
        {
          organizationId: Number(row.organizationId),
          dedupeKey: `reconcile:${row.id}`,
        },
      );
    }

    return stuck.length;
  }

  private async createDraft(
    access: ReturnType<MailboxAccessService['forMailbox']>,
    row: MailOutboundMessage,
  ): Promise<string> {
    const to = (row.toAddresses as string[]).map(recipient);
    const cc = (row.ccAddresses as string[]).map(recipient);
    const message = {
      subject: row.subject,
      body: { contentType: 'HTML', content: row.bodyHtml },
      toRecipients: to,
      ccRecipients: cc,
      // Lets us find this message again if a timeout hides the outcome.
      internetMessageHeaders: [
        { name: idempotencyHeader, value: row.idempotencyKey.slice(0, 100) },
      ],
    };

    if (row.replyToMessageId) {
      const draft = await this.graph.request<{ id: string }>(access, {
        method: 'POST',
        path: `/me/messages/${encodeURIComponent(row.replyToMessageId)}/createReply`,
        body: { message },
      });

      return draft.id;
    }

    const draft = await this.graph.request<{ id: string }>(access, {
      method: 'POST',
      path: '/me/messages',
      body: message,
    });

    return draft.id;
  }

  /** Nothing was sent yet, so waiting and trying again is safe. */
  private async failBeforeSend(
    mailbox: MailboxConnection,
    row: MailOutboundMessage,
    error: unknown,
  ): Promise<void> {
    if (error instanceof MailboxReauthRequiredError) {
      await this.access.markNeedsReauth(
        mailbox.organizationId,
        mailbox.id,
        'send_reauth_required',
      );
      await this.finish(row.id, 'failed', 'reauth_required');

      return;
    }

    if (
      error instanceof GraphError &&
      (error.status === 429 || error.status >= 500 || error.status === 0)
    ) {
      await this.prisma.mailOutboundMessage.update({
        where: { id: row.id },
        data: { state: 'queued', errorCode: `retry_${error.status}` },
      });

      throw new RetryLaterError(
        `Microsoft answered ${error.status}`,
        error.retryAfterMs ?? 30_000,
      );
    }

    await this.finish(
      row.id,
      'failed',
      error instanceof GraphError
        ? `graph_${error.status}`
        : 'unexpected_error',
    );
  }

  private async failDuringSend(
    mailbox: MailboxConnection,
    row: MailOutboundMessage,
    error: unknown,
  ): Promise<void> {
    if (error instanceof MailboxReauthRequiredError) {
      await this.access.markNeedsReauth(
        mailbox.organizationId,
        mailbox.id,
        'send_reauth_required',
      );
      await this.finish(row.id, 'failed', 'reauth_required');

      return;
    }

    if (error instanceof GraphError && error.status === 429) {
      // Refused before acceptance, so a later send cannot duplicate it.
      await this.prisma.mailOutboundMessage.update({
        where: { id: row.id },
        data: { state: 'queued', errorCode: 'retry_429' },
      });

      throw new RetryLaterError(
        'Microsoft asked us to wait',
        error.retryAfterMs ?? 30_000,
      );
    }

    if (
      error instanceof GraphError &&
      error.status >= 400 &&
      error.status < 500
    ) {
      await this.finish(row.id, 'failed', `graph_${error.status}`);

      return;
    }

    // Timeout, lost connection or a 5xx after submitting: Microsoft may or may not have sent it.
    await this.finish(row.id, 'unknown', 'outcome_unclear');
    await this.audit.record({
      organizationId: Number(mailbox.organizationId),
      mailboxConnectionId: mailbox.id,
      action: 'mail.outbound.unknown',
      resourceType: 'outbound',
      resourceId: String(row.id),
      status: 'failure',
    });
  }

  private async finish(
    id: bigint,
    state: 'failed' | 'unknown',
    errorCode: string,
  ) {
    await this.prisma.mailOutboundMessage.update({
      where: { id },
      data: { state, errorCode, modifiedDate: new Date() },
    });
  }

  private async assertUnderDailyCap(mailbox: MailboxConnection) {
    const settings = await this.prisma.mailSettings.findUnique({
      where: { organizationId: mailbox.organizationId },
    });
    const cap = settings?.dailySendCap ?? defaultDailySendCap;
    const used = await this.prisma.mailOutboundMessage.count({
      where: {
        mailboxConnectionId: mailbox.id,
        state: { notIn: ['failed', 'cancelled'] },
        createdDate: { gt: new Date(Date.now() - 24 * 3_600_000) },
      },
    });

    if (used >= cap) {
      throw new HttpException(
        `The daily limit of ${cap} messages for this mailbox is used up`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private toDto(row: MailOutboundMessage): OutboundMessageDto {
    return {
      id: Number(row.id),
      kind: row.kind,
      state: row.state,
      to: row.toAddresses as string[],
      subject: row.subject,
      scheduledFor: row.scheduledFor.toISOString(),
      submittedAt: row.submittedAt?.toISOString() ?? null,
      errorCode: row.errorCode,
      createdAt: row.createdDate.toISOString(),
    };
  }
}

const recipient = (address: string) => ({ emailAddress: { address } });
