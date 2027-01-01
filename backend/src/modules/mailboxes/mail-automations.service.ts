import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { canManageContent } from '../../common/constants/organization-roles';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-request';
import { PrismaService } from '../../prisma/prisma.service';
import { MailAuditService } from '../audit/mail-audit.service';
import { SuppressionService } from '../email/suppression.service';
import type {
  MailAutomation,
  MailAutomationRun,
} from '../../generated/prisma/client';
import {
  AutomationDto,
  AutomationRunDto,
  type CreateAutomationDto,
} from './dto/automation-dtos';
import {
  isValidSchedule,
  isValidTimeZone,
  nextOccurrence,
  type Schedule,
} from './automation-schedule';
import { cleanRecipients, MailOutboundService } from './mail-outbound.service';
import { MailboxesService } from './mailboxes.service';

export const authorizationText =
  'I allow CampTam to send the emails of this automation from my mailbox, at the times I set, to the recipients I listed. I can turn it off at any time, and it stops if I disconnect the mailbox.';

const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex');

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function fill(
  source: string,
  values: Record<string, string>,
  escape: (v: string) => string,
) {
  return source.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (_m, key: string) =>
    escape(values[key.toLowerCase()] ?? ''),
  );
}

/**
 * Business e-mails sent on a schedule or on demand. Deliberately small: a few named recipients, each
 * e-mail separate and one-to-one. It is not a way to send to a list; that is what campaigns are for.
 */
@Injectable()
export class MailAutomationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mailboxes: MailboxesService,
    private readonly outbound: MailOutboundService,
    private readonly suppression: SuppressionService,
    private readonly audit: MailAuditService,
  ) {}

  async create(
    actor: AuthenticatedUser,
    dto: CreateAutomationDto,
  ): Promise<AutomationDto> {
    this.assertMayManage(actor);

    if (!dto.authorizationConfirmed) {
      throw new BadRequestException(
        'Confirm that you allow this automation to send from your mailbox',
      );
    }

    const mailbox = await this.mailboxes.getOwnMailbox(actor, dto.mailboxId);
    const timeZone = dto.timeZone ?? 'Asia/Kolkata';

    if (!isValidTimeZone(timeZone))
      throw new BadRequestException('Unknown time zone');

    if (dto.triggerType === 'schedule' && !isValidSchedule(dto.schedule)) {
      throw new BadRequestException(
        'The schedule needs a type (daily or weekly), a time like 09:00 and, for weekly, a weekday 0-6',
      );
    }

    if (dto.triggerType === 'manual' && dto.schedule) {
      throw new BadRequestException('A manual automation has no schedule');
    }

    const template = await this.prisma.emailTemplate.findFirst({
      where: {
        id: BigInt(dto.templateId),
        organizationId: BigInt(actor.organizationId),
        isDeleted: false,
      },
    });

    if (!template) throw new BadRequestException('Template not found');

    const recipients = cleanRecipients(dto.recipients, 'Recipients');

    if (recipients.length === 0 || recipients.length > 20) {
      throw new BadRequestException(
        'Use one to 20 recipients. For larger lists use a campaign.',
      );
    }

    const created = await this.prisma.runAs(actor.id, (tx) =>
      tx.mailAutomation.create({
        data: {
          organizationId: BigInt(actor.organizationId),
          mailboxConnectionId: mailbox.id,
          name: dto.name.trim(),
          triggerType: dto.triggerType,
          schedule:
            dto.triggerType === 'schedule'
              ? (dto.schedule as object)
              : undefined,
          timeZone,
          templateId: template.id,
          recipients,
          requiresApproval: dto.requiresApproval ?? true,
          authorizedBy: BigInt(actor.id),
          authorizedAt: new Date(),
          authorizationTextHash: sha256(authorizationText),
        },
      }),
    );

    await this.audit.record({
      organizationId: actor.organizationId,
      userId: actor.id,
      mailboxConnectionId: mailbox.id,
      action: 'mail.automation.created',
      resourceType: 'automation',
      resourceId: String(created.id),
      status: 'success',
    });

    return this.toDto(created);
  }

  async list(actor: AuthenticatedUser): Promise<AutomationDto[]> {
    const rows = await this.prisma.mailAutomation.findMany({
      where: {
        organizationId: BigInt(actor.organizationId),
        isDeleted: false,
        authorizedBy: BigInt(actor.id),
      },
      orderBy: { id: 'desc' },
    });

    return rows.map((row) => this.toDto(row));
  }

  /** The kill switch. Turning on starts the schedule from now. */
  async setEnabled(
    actor: AuthenticatedUser,
    id: number,
    enabled: boolean,
  ): Promise<AutomationDto> {
    const automation = await this.ownAutomation(actor, id);

    if (enabled) {
      const mailbox = await this.mailboxes.getOwnMailbox(
        actor,
        Number(automation.mailboxConnectionId),
      );

      if (mailbox.status !== 'connected') {
        throw new BadRequestException(
          'Reconnect the mailbox before turning this on',
        );
      }
    }

    const nextRunAt =
      enabled && automation.triggerType === 'schedule'
        ? nextOccurrence(
            automation.schedule as unknown as Schedule,
            automation.timeZone,
            new Date(),
          )
        : null;
    const updated = await this.prisma.runAs(actor.id, (tx) =>
      tx.mailAutomation.update({
        where: { id: automation.id },
        data: { enabled, nextRunAt },
      }),
    );

    await this.audit.record({
      organizationId: actor.organizationId,
      userId: actor.id,
      mailboxConnectionId: automation.mailboxConnectionId,
      action: enabled ? 'mail.automation.enabled' : 'mail.automation.disabled',
      resourceType: 'automation',
      resourceId: String(id),
      status: 'success',
    });

    return this.toDto(updated);
  }

  async remove(actor: AuthenticatedUser, id: number): Promise<void> {
    const automation = await this.ownAutomation(actor, id);

    await this.prisma.runAs(actor.id, (tx) =>
      tx.mailAutomation.update({
        where: { id: automation.id },
        data: {
          enabled: false,
          nextRunAt: null,
          isDeleted: true,
          deletedBy: BigInt(actor.id),
          deletedDate: new Date(),
        },
      }),
    );
  }

  /** Starts a run now. With approval required it waits for a yes. */
  async runNow(
    actor: AuthenticatedUser,
    id: number,
  ): Promise<AutomationRunDto> {
    const automation = await this.ownAutomation(actor, id);
    const run = await this.createRun(automation, new Date());

    if (!run)
      throw new BadRequestException('A run for this moment already exists');

    return this.toRunDto(run);
  }

  async listRuns(
    actor: AuthenticatedUser,
    id: number,
  ): Promise<AutomationRunDto[]> {
    const automation = await this.ownAutomation(actor, id);
    const runs = await this.prisma.mailAutomationRun.findMany({
      where: { automationId: automation.id },
      orderBy: { id: 'desc' },
      take: 50,
    });

    return runs.map((run) => this.toRunDto(run));
  }

  async approve(
    actor: AuthenticatedUser,
    id: number,
    runId: number,
  ): Promise<AutomationRunDto> {
    const automation = await this.ownAutomation(actor, id);
    const claimed = await this.prisma.mailAutomationRun.updateMany({
      where: {
        id: BigInt(runId),
        automationId: automation.id,
        status: 'awaiting_approval',
      },
      data: {
        status: 'queued',
        approvedBy: BigInt(actor.id),
        approvedAt: new Date(),
      },
    });

    if (claimed.count === 0)
      throw new BadRequestException('This run is not waiting for approval');

    const run = await this.prisma.mailAutomationRun.findUniqueOrThrow({
      where: { id: BigInt(runId) },
    });
    await this.audit.record({
      organizationId: actor.organizationId,
      userId: actor.id,
      mailboxConnectionId: automation.mailboxConnectionId,
      action: 'mail.automation.run_approved',
      resourceType: 'automation_run',
      resourceId: String(runId),
      status: 'success',
    });

    return this.toRunDto(await this.fanOut(automation, run));
  }

  async reject(
    actor: AuthenticatedUser,
    id: number,
    runId: number,
  ): Promise<AutomationRunDto> {
    const automation = await this.ownAutomation(actor, id);
    const claimed = await this.prisma.mailAutomationRun.updateMany({
      where: {
        id: BigInt(runId),
        automationId: automation.id,
        status: 'awaiting_approval',
      },
      data: { status: 'rejected' },
    });

    if (claimed.count === 0)
      throw new BadRequestException('This run is not waiting for approval');

    return this.toRunDto(
      await this.prisma.mailAutomationRun.findUniqueOrThrow({
        where: { id: BigInt(runId) },
      }),
    );
  }

  /** Called every minute: starts one run for each schedule that is due. Safe to run on several instances. */
  async tick(now = new Date()): Promise<number> {
    const due = await this.prisma.mailAutomation.findMany({
      where: {
        enabled: true,
        isDeleted: false,
        triggerType: 'schedule',
        nextRunAt: { lte: now },
      },
      take: 50,
    });
    let started = 0;

    for (const automation of due) {
      const scheduledFor = automation.nextRunAt as Date;
      const next = nextOccurrence(
        automation.schedule as unknown as Schedule,
        automation.timeZone,
        now,
      );
      // Move the schedule on first, so a second instance cannot start the same run.
      const moved = await this.prisma.mailAutomation.updateMany({
        where: { id: automation.id, nextRunAt: scheduledFor },
        data: { nextRunAt: next },
      });

      if (moved.count === 0) continue;

      if (await this.createRun(automation, scheduledFor)) started += 1;
    }

    return started;
  }

  /** Stops every automation of a mailbox (disconnect, reconnect needed). */
  async pauseForMailbox(
    organizationId: bigint,
    mailboxId: bigint,
  ): Promise<void> {
    await this.prisma.mailAutomation.updateMany({
      where: { organizationId, mailboxConnectionId: mailboxId, enabled: true },
      data: { enabled: false, nextRunAt: null },
    });
  }

  private async createRun(automation: MailAutomation, scheduledFor: Date) {
    const inserted = await this.prisma.mailAutomationRun.createMany({
      data: [
        {
          organizationId: automation.organizationId,
          automationId: automation.id,
          scheduledFor,
          status: automation.requiresApproval ? 'awaiting_approval' : 'queued',
        },
      ],
      skipDuplicates: true,
    });

    if (inserted.count === 0) return null;

    const run = await this.prisma.mailAutomationRun.findUniqueOrThrow({
      where: {
        automationId_scheduledFor: {
          automationId: automation.id,
          scheduledFor,
        },
      },
    });

    return automation.requiresApproval ? run : this.fanOut(automation, run);
  }

  /** One separate email per recipient; suppressed addresses are skipped and counted. */
  private async fanOut(
    automation: MailAutomation,
    run: MailAutomationRun,
  ): Promise<MailAutomationRun> {
    const mailbox = await this.prisma.mailboxConnection.findFirst({
      where: {
        id: automation.mailboxConnectionId,
        organizationId: automation.organizationId,
        isDeleted: false,
      },
    });
    const template = await this.prisma.emailTemplate.findFirst({
      where: {
        id: automation.templateId,
        organizationId: automation.organizationId,
        isDeleted: false,
      },
    });

    if (!mailbox || mailbox.status !== 'connected' || !template) {
      return this.prisma.mailAutomationRun.update({
        where: { id: run.id },
        data: {
          status: 'failed',
          error: !template ? 'template_missing' : 'mailbox_not_connected',
        },
      });
    }

    let queued = 0;
    let skipped = 0;

    for (const email of automation.recipients as string[]) {
      const suppressed = await this.prisma.$transaction((tx) =>
        this.suppression.isSuppressed(
          tx,
          Number(automation.organizationId),
          email,
        ),
      );

      if (suppressed) {
        skipped += 1;
        continue;
      }

      const contact = await this.prisma.contact.findFirst({
        where: {
          organizationId: automation.organizationId,
          isDeleted: false,
          email: { equals: email, mode: 'insensitive' },
        },
      });
      const values: Record<string, string> = {
        first_name: contact?.firstName ?? '',
        last_name: contact?.lastName ?? '',
        full_name: [contact?.firstName, contact?.lastName]
          .filter(Boolean)
          .join(' '),
        email,
        company_name: contact?.companyName ?? '',
      };

      try {
        await this.outbound.queue(mailbox, Number(automation.authorizedBy), {
          to: [email],
          subject: fill(template.subject ?? automation.name, values, (v) =>
            v.replace(/[\r\n]+/g, ' '),
          ),
          bodyHtml: fill(template.htmlContent, values, escapeHtml),
          kind: 'automation',
          idempotencyKey: `automation:${automation.id}:${run.scheduledFor.toISOString()}:${sha256(email).slice(0, 16)}`,
          automationRunId: run.id,
        });
        queued += 1;
      } catch (error) {
        return this.prisma.mailAutomationRun.update({
          where: { id: run.id },
          data: {
            status: 'failed',
            recipientCount: queued,
            skippedCount: skipped,
            error:
              error instanceof Error ? error.message.slice(0, 300) : 'failed',
          },
        });
      }
    }

    return this.prisma.mailAutomationRun.update({
      where: { id: run.id },
      data: { status: 'queued', recipientCount: queued, skippedCount: skipped },
    });
  }

  private assertMayManage(actor: AuthenticatedUser) {
    if (!(canManageContent as readonly string[]).includes(actor.role)) {
      throw new ForbiddenException('Your role cannot create automations');
    }
  }

  /** Only the person who authorised an automation (and owns its mailbox) can see or change it. */
  private async ownAutomation(
    actor: AuthenticatedUser,
    id: number,
  ): Promise<MailAutomation> {
    const automation = await this.prisma.mailAutomation.findFirst({
      where: {
        id: BigInt(id),
        organizationId: BigInt(actor.organizationId),
        authorizedBy: BigInt(actor.id),
        isDeleted: false,
      },
    });

    if (!automation) throw new NotFoundException('Automation not found');

    return automation;
  }

  private toDto(row: MailAutomation): AutomationDto {
    return {
      id: Number(row.id),
      uniqueCode: row.uniqueCode,
      name: row.name,
      mailboxId: Number(row.mailboxConnectionId),
      triggerType: row.triggerType,
      schedule: row.schedule,
      timeZone: row.timeZone,
      templateId: Number(row.templateId),
      recipients: row.recipients as string[],
      enabled: row.enabled,
      requiresApproval: row.requiresApproval,
      nextRunAt: row.nextRunAt?.toISOString() ?? null,
    };
  }

  private toRunDto(row: MailAutomationRun): AutomationRunDto {
    return {
      id: Number(row.id),
      automationId: Number(row.automationId),
      scheduledFor: row.scheduledFor.toISOString(),
      status: row.status,
      recipientCount: row.recipientCount,
      skippedCount: row.skippedCount,
      error: row.error,
    };
  }
}
