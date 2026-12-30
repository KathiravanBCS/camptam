import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import {
  isPrismaError,
  PrismaErrorCode,
} from '../../common/utils/prisma-errors';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService, type Tx } from '../../prisma/prisma.service';
import type { NormalizedEvent } from '../email/email-provider';
import { ProviderRegistry } from '../email/provider-registry';
import { SecretBoxService } from '../email/secret-box.service';
import {
  SuppressionService,
  type SuppressionKind,
} from '../email/suppression.service';
import { ConnectionCredentialsService } from '../providers/connection-credentials.service';

/** A later state never goes back to an earlier one, whatever order the events arrive in. */
const messageRank: Record<string, number> = {
  queued: 0,
  sent: 1,
  deferred: 2,
  delivered: 3,
  failed: 4,
  blocked: 4,
  bounced: 5,
  complained: 6,
};
const recipientRank: Record<string, number> = {
  pending: 0,
  queued: 1,
  sent: 2,
  delivered: 3,
  opened: 4,
  clicked: 5,
  failed: 6,
  bounced: 7,
  complained: 8,
  unsubscribed: 8,
};

const maxAttempts = 5;
const retryAfterMs = 60_000;

interface Outcome {
  messageStatus?: string;
  recipientStatus?: string;
}

/** What an event does to the message and the recipient. Soft bounces and deferrals only get logged. */
function outcomeOf(event: NormalizedEvent): Outcome {
  switch (event.type) {
    case 'sent':
      return { messageStatus: 'sent', recipientStatus: 'sent' };
    case 'delivered':
      return { messageStatus: 'delivered', recipientStatus: 'delivered' };
    case 'opened':
      return { recipientStatus: 'opened' };
    case 'clicked':
      return { recipientStatus: 'clicked' };
    case 'deferred':
      return { messageStatus: 'deferred' };
    case 'bounced':
      return event.subtype === 'soft'
        ? {}
        : { messageStatus: 'bounced', recipientStatus: 'bounced' };
    case 'blocked':
      return { messageStatus: 'blocked', recipientStatus: 'failed' };
    case 'failed':
      return { messageStatus: 'failed', recipientStatus: 'failed' };
    case 'complained':
      return { messageStatus: 'complained', recipientStatus: 'complained' };
    case 'unsubscribed':
      return { recipientStatus: 'unsubscribed' };
  }
}

function suppressionOf(event: NormalizedEvent): SuppressionKind | null {
  if (event.type === 'complained') return 'spam_complaint';
  if (event.type === 'unsubscribed') return 'unsubscribed';
  if (event.type === 'bounced' && event.subtype === 'hard')
    return 'hard_bounce';
  if (event.type === 'bounced' && event.subtype === 'invalid') return 'invalid';

  return null;
}

@Injectable()
export class WebhooksService {
  private readonly logger = new Logger(WebhooksService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly credentials: ConnectionCredentialsService,
    private readonly registry: ProviderRegistry,
    private readonly secrets: SecretBoxService,
    private readonly suppressions: SuppressionService,
  ) {}

  /**
   * Handles one provider call. The secret is checked before anything is read from the body; every
   * event is stored (and de-duplicated on our own event id) before the answer is sent, and the
   * answer is 200 even when processing an event fails, because that is retried from the stored copy.
   */
  async receive(
    connectionCode: string,
    headers: Record<string, string | string[] | undefined>,
    body: unknown,
  ): Promise<{ received: number; duplicates: number }> {
    const connection = await this.credentials
      .load({ uniqueCode: connectionCode })
      .catch(() => null);

    // The same answer for "no such connection" and "wrong secret": nothing to learn from probing.
    if (!connection) throw new UnauthorizedException();

    const check = connection.adapter.verifyWebhook(
      headers,
      connection.credentials,
      (a, b) => this.secrets.safeEqual(a, b),
    );

    if (!check.ok || check.method === 'none') throw new UnauthorizedException();

    const events = connection.adapter.parseWebhook(body);
    let duplicates = 0;
    const stored: bigint[] = [];

    for (const event of events) {
      try {
        const row = await this.prisma.runAs(null, (tx) =>
          tx.providerWebhookEvent.create({
            data: {
              organizationId: connection.organizationId,
              providerConnectionId: connection.id,
              providerEventId: event.providerEventId,
              eventType: event.rawType,
              payload: event.raw as Prisma.InputJsonValue,
              verificationMethod: check.method,
              signatureVerified: true,
            },
            select: { id: true },
          }),
        );

        stored.push(row.id);
      } catch (error) {
        if (!isPrismaError(error, PrismaErrorCode.UniqueConstraintViolation))
          throw error;

        duplicates += 1;
      }
    }

    for (const id of stored) await this.process(id);

    return { received: stored.length, duplicates };
  }

  /** Processes events that were stored but not applied (a failure, or a crash in between). */
  async retryPending(): Promise<number> {
    const rows = await this.prisma.providerWebhookEvent.findMany({
      where: {
        isDeleted: false,
        processingStatus: { in: ['received', 'failed'] },
        processingAttempts: { lt: maxAttempts },
        receivedAt: { lt: new Date(Date.now() - retryAfterMs) },
      },
      select: { id: true },
      orderBy: { id: 'asc' },
      take: 50,
    });

    for (const row of rows) await this.process(row.id);

    return rows.length;
  }

  private async process(id: bigint): Promise<void> {
    try {
      await this.prisma.runAs(null, (tx) => this.apply(tx, id));
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Unknown error';

      this.logger.warn(`Webhook event ${id} not applied: ${reason}`);
      await this.prisma.runAs(null, async (tx) => {
        const row = await tx.providerWebhookEvent.findUniqueOrThrow({
          where: { id },
          select: { processingAttempts: true },
        });
        const attempts = row.processingAttempts + 1;

        await tx.providerWebhookEvent.update({
          where: { id },
          data: {
            processingAttempts: attempts,
            // After the last attempt the event is kept for the record but no longer retried.
            processingStatus: attempts >= maxAttempts ? 'ignored' : 'failed',
            errorMessage: reason.slice(0, 500),
          },
        });
      });
    }
  }

  private async apply(tx: Tx, id: bigint): Promise<void> {
    const row = await tx.providerWebhookEvent.findUniqueOrThrow({
      where: { id },
      include: {
        organizationProviderConnection: {
          select: { emailProvider: { select: { providerCode: true } } },
        },
      },
    });

    if (row.processingStatus === 'processed') return;

    const adapter = this.registry.get(
      row.organizationProviderConnection.emailProvider.providerCode,
    );
    const [event] = adapter.parseWebhook(row.payload);
    const finish = (status: 'processed' | 'ignored', note?: string) =>
      tx.providerWebhookEvent.update({
        where: { id },
        data: {
          processingStatus: status,
          processingAttempts: row.processingAttempts + 1,
          processedAt: new Date(),
          errorMessage: note ?? null,
        },
      });

    if (!event) {
      await finish('ignored', 'Not an event CampTam understands');
      return;
    }

    const org = Number(row.organizationId);
    const message = await tx.emailMessage.findFirst({
      where: {
        organizationId: row.organizationId,
        providerConnectionId: row.providerConnectionId,
        providerMessageId: event.providerMessageId,
        isDeleted: false,
      },
      select: {
        id: true,
        deliveryStatus: true,
        sentAt: true,
        deliveredAt: true,
        campaignRecipientId: true,
      },
    });

    // The provider can call us before we have stored the id it gave back; the retry finds it.
    if (!message) throw new Error('Message not found (yet)');

    const known = await tx.emailEvent.findFirst({
      where: {
        emailMessageId: message.id,
        providerEventId: event.providerEventId,
        isDeleted: false,
      },
      select: { id: true },
    });

    if (!known) {
      await tx.emailEvent.create({
        data: {
          organizationId: row.organizationId,
          emailMessageId: message.id,
          eventType: event.type,
          eventSubtype: event.subtype,
          eventTimestamp: event.occurredAt,
          providerEventId: event.providerEventId,
          eventData: {
            providerEvent: event.rawType,
            ...(event.link && { link: event.link }),
            ...(event.reason && { reason: event.reason }),
          },
        },
      });
    }

    const outcome = outcomeOf(event);

    if (
      outcome.messageStatus &&
      (messageRank[outcome.messageStatus] ?? 0) >
        (messageRank[message.deliveryStatus] ?? 0)
    ) {
      await tx.emailMessage.update({
        where: { id: message.id },
        data: { deliveryStatus: outcome.messageStatus },
      });
    }

    if (event.type === 'sent' && !message.sentAt) {
      await tx.emailMessage.update({
        where: { id: message.id },
        data: { sentAt: event.occurredAt },
      });
    }

    if (event.type === 'delivered' && !message.deliveredAt) {
      await tx.emailMessage.update({
        where: { id: message.id },
        data: { deliveredAt: event.occurredAt },
      });
    }

    if (message.campaignRecipientId) {
      await this.updateRecipient(
        tx,
        message.campaignRecipientId,
        event,
        outcome,
      );
    }

    const kind = suppressionOf(event);

    if (kind) {
      await this.suppressions.apply(tx, {
        organizationId: org,
        email: event.email,
        kind,
        source: 'provider_webhook',
        reason: event.reason ?? event.rawType,
      });
    }

    await finish('processed');
  }

  private async updateRecipient(
    tx: Tx,
    recipientId: bigint,
    event: NormalizedEvent,
    outcome: Outcome,
  ) {
    const recipient = await tx.campaignRecipient.findUniqueOrThrow({
      where: { id: recipientId },
      select: {
        recipientStatus: true,
        sentAt: true,
        deliveredAt: true,
        openedAt: true,
        clickedAt: true,
        bouncedAt: true,
      },
    });
    const data: Prisma.CampaignRecipientUpdateInput = {};
    const at = event.occurredAt;

    if (event.type === 'sent' && !recipient.sentAt) data.sentAt = at;
    if (event.type === 'delivered' && !recipient.deliveredAt)
      data.deliveredAt = at;
    if (event.type === 'opened' && !recipient.openedAt) data.openedAt = at;
    if (event.type === 'clicked' && !recipient.clickedAt) data.clickedAt = at;
    if (outcome.recipientStatus === 'bounced' && !recipient.bouncedAt)
      data.bouncedAt = at;

    if (
      outcome.recipientStatus &&
      (recipientRank[outcome.recipientStatus] ?? 0) >
        (recipientRank[recipient.recipientStatus] ?? 0)
    ) {
      data.recipientStatus = outcome.recipientStatus;
    }

    if (Object.keys(data).length > 0) {
      await tx.campaignRecipient.update({ where: { id: recipientId }, data });
    }
  }
}
