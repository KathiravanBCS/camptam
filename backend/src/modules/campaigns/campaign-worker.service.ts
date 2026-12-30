import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { toNumber } from '../../common/utils/ids';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { emailConfig } from '../email/email.config';
import { ProviderError } from '../email/email-provider';
import { renderMessage } from '../email/message-renderer';
import { SuppressionService } from '../email/suppression.service';
import {
  ConnectionCredentialsService,
  type LoadedConnection,
} from '../providers/connection-credentials.service';
import { UnsubscribeService } from '../unsubscribe/unsubscribe.service';
import { WebhooksService } from '../webhooks/webhooks.service';
import { sendConcurrency } from './campaign-rules';

const maxSendAttempts = 4;

const recipientInclude = {
  contact: {
    select: {
      firstName: true,
      lastName: true,
      companyName: true,
      contactStatus: true,
    },
  },
} as const satisfies Prisma.CampaignRecipientInclude;

type RecipientWithContact = Prisma.CampaignRecipientGetPayload<{
  include: typeof recipientInclude;
}>;

interface SendContext {
  organizationId: number;
  campaignId: number;
  campaignCode: string;
  connection: LoadedConnection;
  connectionId: bigint;
  sender: { name: string; email: string; replyTo?: string };
  subject: string;
  html: string;
  text: string | null;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Sends queued campaigns through their provider, a batch at a time, and retries unapplied webhook
 * events. It runs inside the API process on a timer (one instance is assumed), and every step is
 * saved as it happens, so a restart continues where it stopped.
 */
@Injectable()
export class CampaignWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CampaignWorker.name);
  private timer?: NodeJS.Timeout;
  private readonly running = new Set<number>();
  private ticking = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly credentials: ConnectionCredentialsService,
    private readonly unsubscribe: UnsubscribeService,
    private readonly suppressions: SuppressionService,
    private readonly webhooks: WebhooksService,
    @Inject(emailConfig.KEY)
    private readonly config: ConfigType<typeof emailConfig>,
  ) {}

  onModuleInit() {
    if (this.config.workerDisabled) return;

    this.timer = setInterval(
      () => void this.tick(),
      this.config.workerIntervalMs,
    );
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  /** One pass: start what is due, send what is queued, retry stored webhook events. */
  async tick(): Promise<void> {
    if (this.ticking) return;

    this.ticking = true;

    try {
      await this.prisma.$executeRaw`
        UPDATE campaigns SET campaign_status = 'queued'
        WHERE campaign_status = 'scheduled' AND scheduled_at <= now() AND NOT is_deleted`;

      const due = await this.prisma.campaign.findMany({
        where: {
          campaignStatus: { in: ['queued', 'processing'] },
          isDeleted: false,
        },
        select: { id: true },
        orderBy: { id: 'asc' },
        take: 5,
      });

      await Promise.all(
        due
          .map((c) => toNumber(c.id))
          .filter((id) => !this.running.has(id))
          .map((id) => this.processCampaign(id)),
      );
      await this.webhooks.retryPending();
    } catch (error) {
      this.logger.error(
        `Worker pass failed: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    } finally {
      this.ticking = false;
    }
  }

  async processCampaign(campaignId: number): Promise<void> {
    this.running.add(campaignId);

    try {
      const claimed = await this.prisma.runAs(null, async (tx) => {
        // A batch left "processing" by a crash goes back to "pending" (this process owns the campaign now).
        await tx.campaignBatch.updateMany({
          where: { campaignId, batchStatus: 'processing' },
          data: { batchStatus: 'pending' },
        });

        const { count } = await tx.campaign.updateMany({
          where: {
            id: campaignId,
            campaignStatus: { in: ['queued', 'processing'] },
          },
          data: { campaignStatus: 'processing' },
        });

        await tx.$executeRaw`UPDATE campaigns SET started_at = now() WHERE id = ${campaignId} AND started_at IS NULL`;

        return count === 1;
      });

      if (!claimed) return;

      const context = await this.loadContext(campaignId);

      for (;;) {
        const status = await this.prisma.campaign.findUnique({
          where: { id: campaignId },
          select: { campaignStatus: true },
        });

        // Paused or cancelled while sending: stop before the next batch.
        if (status?.campaignStatus !== 'processing') return;

        const batch = await this.claimBatch(campaignId);

        if (!batch) break;

        await this.sendBatch(context, batch.id);
      }

      await this.finish(campaignId);
    } catch (error) {
      this.logger.error(
        `Campaign ${campaignId} stopped: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      await this.prisma.runAs(null, (tx) =>
        tx.campaign.updateMany({
          where: { id: campaignId, campaignStatus: 'processing' },
          data: { campaignStatus: 'failed', completedAt: new Date() },
        }),
      );
    } finally {
      this.running.delete(campaignId);
    }
  }

  private async loadContext(campaignId: number): Promise<SendContext> {
    const campaign = await this.prisma.campaign.findUniqueOrThrow({
      where: { id: campaignId },
      include: {
        emailSenderIdentity: true,
        emailTemplateVersion: true,
      },
    });

    if (
      !campaign.providerConnectionId ||
      !campaign.emailSenderIdentity ||
      !campaign.emailTemplateVersion
    ) {
      throw new Error('The campaign is not fully set up');
    }

    const connection = await this.credentials.load({
      organizationId: toNumber(campaign.organizationId),
      id: toNumber(campaign.providerConnectionId),
    });

    return {
      organizationId: toNumber(campaign.organizationId),
      campaignId,
      campaignCode: campaign.uniqueCode,
      connection,
      connectionId: campaign.providerConnectionId,
      sender: {
        name: campaign.emailSenderIdentity.senderName,
        email: campaign.emailSenderIdentity.senderEmail,
        replyTo: campaign.emailSenderIdentity.replyToEmail ?? undefined,
      },
      subject: campaign.subject ?? campaign.emailTemplateVersion.subject ?? '',
      html: campaign.emailTemplateVersion.htmlContent,
      text: campaign.emailTemplateVersion.plainTextContent,
    };
  }

  /** Takes the next pending batch; the conditional update makes sure only one worker gets it. */
  private async claimBatch(campaignId: number) {
    const next = await this.prisma.campaignBatch.findFirst({
      where: { campaignId, batchStatus: 'pending' },
      orderBy: { batchNumber: 'asc' },
      select: { id: true },
    });

    if (!next) return null;

    const { count } = await this.prisma.runAs(null, (tx) =>
      tx.campaignBatch.updateMany({
        where: { id: next.id, batchStatus: 'pending' },
        data: { batchStatus: 'processing', startedAt: new Date() },
      }),
    );

    return count === 1 ? next : null;
  }

  private async sendBatch(context: SendContext, batchId: bigint) {
    const recipients = await this.prisma.campaignRecipient.findMany({
      where: {
        campaignBatchId: batchId,
        recipientStatus: 'queued',
        isDeleted: false,
      },
      include: recipientInclude,
      orderBy: { id: 'asc' },
    });

    for (let i = 0; i < recipients.length; i += sendConcurrency) {
      await Promise.all(
        recipients
          .slice(i, i + sendConcurrency)
          .map((r) => this.sendOne(context, r)),
      );
    }

    await this.prisma.runAs(null, async (tx) => {
      const failed = await tx.campaignRecipient.count({
        where: {
          campaignBatchId: batchId,
          recipientStatus: { in: ['failed', 'suppressed'] },
        },
      });
      const total = await tx.campaignBatch.findUniqueOrThrow({
        where: { id: batchId },
        select: { totalRecipients: true },
      });

      await tx.campaignBatch.update({
        where: { id: batchId },
        data: {
          batchStatus: 'completed',
          completedAt: new Date(),
          processedCount: total.totalRecipients,
          failedCount: failed,
        },
      });
    });
  }

  private async sendOne(context: SendContext, recipient: RecipientWithContact) {
    const email = recipient.recipientEmail;

    // Checked again right before sending: the person may have unsubscribed since the campaign was queued.
    const blocked = await this.prisma.runAs(null, async (tx) => {
      const suppressed =
        recipient.contact.contactStatus !== 'subscribed' ||
        (await this.suppressions.isSuppressed(
          tx,
          context.organizationId,
          email,
        ));

      if (suppressed) {
        await tx.campaignRecipient.update({
          where: { id: recipient.id },
          data: { recipientStatus: 'suppressed' },
        });
      }

      return suppressed;
    });

    if (blocked) return;

    const existing = await this.prisma.emailMessage.findFirst({
      where: { campaignRecipientId: recipient.id, isDeleted: false },
      select: { id: true, providerMessageId: true },
    });

    // A message that already has the provider's id was handed over: never send it twice.
    if (existing?.providerMessageId) {
      await this.markSent(
        recipient.id,
        existing.id,
        existing.providerMessageId,
      );
      return;
    }

    const unsubscribeUrl = this.unsubscribe.linkFor({
      o: context.organizationId,
      c: toNumber(recipient.contactId),
      r: toNumber(recipient.id),
    });
    const rendered = renderMessage(
      { subject: context.subject, html: context.html, text: context.text },
      {
        email,
        firstName: recipient.contact.firstName,
        lastName: recipient.contact.lastName,
        companyName: recipient.contact.companyName,
      },
      unsubscribeUrl,
    );
    const messageId =
      existing?.id ??
      (
        await this.prisma.runAs(null, (tx) =>
          tx.emailMessage.create({
            data: {
              organizationId: context.organizationId,
              campaignId: context.campaignId,
              campaignRecipientId: recipient.id,
              providerConnectionId: context.connectionId,
              recipientEmail: email,
              subject: rendered.subject,
            },
            select: { id: true },
          }),
        )
      ).id;

    try {
      const { providerMessageId } = await this.sendWithRetry(context, {
        from: { name: context.sender.name, email: context.sender.email },
        replyTo: context.sender.replyTo,
        to: {
          email,
          name:
            [recipient.contact.firstName, recipient.contact.lastName]
              .filter(Boolean)
              .join(' ') || undefined,
        },
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        headers: {
          'List-Unsubscribe': `<${unsubscribeUrl}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        },
        tags: [`campaign-${context.campaignCode}`],
      });

      await this.markSent(recipient.id, messageId, providerMessageId);
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Unknown error';

      await this.prisma.runAs(null, async (tx) => {
        await tx.emailMessage.update({
          where: { id: messageId },
          data: { deliveryStatus: 'failed' },
        });
        await tx.campaignRecipient.update({
          where: { id: recipient.id },
          data: { recipientStatus: 'failed' },
        });
        await tx.emailEvent.create({
          data: {
            organizationId: context.organizationId,
            emailMessageId: messageId,
            eventType: 'failed',
            eventTimestamp: new Date(),
            eventData: { reason: reason.slice(0, 500), source: 'send' },
          },
        });
      });
    }
  }

  /** Retries rate limits and server errors with a growing pause; a refusal of the message is final. */
  private async sendWithRetry(
    context: SendContext,
    message: Parameters<LoadedConnection['adapter']['send']>[1],
  ) {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await context.connection.adapter.send(
          context.connection.credentials,
          message,
        );
      } catch (error) {
        if (
          !(error instanceof ProviderError) ||
          !error.retryable ||
          attempt >= maxSendAttempts
        ) {
          throw error;
        }

        await sleep(error.retryAfterMs ?? 500 * 2 ** attempt);
      }
    }
  }

  private async markSent(
    recipientId: bigint,
    messageId: bigint,
    providerMessageId: string,
  ) {
    const now = new Date();

    await this.prisma.runAs(null, async (tx) => {
      // "queued" only: a webhook may already have moved the message on.
      await tx.emailMessage.updateMany({
        where: { id: messageId, deliveryStatus: 'queued' },
        data: { deliveryStatus: 'sent', sentAt: now },
      });
      await tx.emailMessage.update({
        where: { id: messageId },
        data: { providerMessageId },
      });
      await tx.campaignRecipient.updateMany({
        where: { id: recipientId, recipientStatus: 'queued' },
        data: { recipientStatus: 'sent', sentAt: now },
      });
      await tx.campaignRecipient.update({
        where: { id: recipientId },
        data: { providerMessageId },
      });
    });
  }

  private async finish(campaignId: number) {
    await this.prisma.runAs(null, async (tx) => {
      const open = await tx.campaignBatch.count({
        where: { campaignId, batchStatus: { in: ['pending', 'processing'] } },
      });

      if (open > 0) return;

      const sent = await tx.campaignRecipient.count({
        where: { campaignId, sentAt: { not: null } },
      });

      await tx.campaign.updateMany({
        where: { id: campaignId, campaignStatus: 'processing' },
        data: {
          campaignStatus: sent > 0 ? 'completed' : 'failed',
          completedAt: new Date(),
        },
      });
    });
  }
}
