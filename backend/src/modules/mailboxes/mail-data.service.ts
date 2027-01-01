import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

/** Deleting copies of a customer's mail. These are not business records, so they are really deleted. */
@Injectable()
export class MailDataService {
  constructor(private readonly prisma: PrismaService) {}

  /** Everything CampTam copied from one mailbox: messages, sync bookmarks, subscriptions, AI results. */
  async purgeMailbox(organizationId: bigint, mailboxId: bigint): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.mailMessageInsight.deleteMany({
        where: { organizationId, mailboxConnectionId: mailboxId },
      }),
      this.prisma.mailboxMessage.deleteMany({
        where: { organizationId, mailboxConnectionId: mailboxId },
      }),
      this.prisma.mailboxSyncState.deleteMany({
        where: { organizationId, mailboxConnectionId: mailboxId },
      }),
      this.prisma.graphSubscription.deleteMany({
        where: { organizationId, mailboxConnectionId: mailboxId },
      }),
    ]);
  }

  /** Housekeeping: old messages past the organization's retention, expired sign-in attempts, old receipts. */
  async runRetention(
    now = new Date(),
  ): Promise<{ messages: number; states: number; events: number }> {
    const states = await this.prisma.oAuthState.deleteMany({
      where: { expiresAt: { lt: new Date(now.getTime() - 24 * 3_600_000) } },
    });
    const events = await this.prisma.graphNotificationEvent.deleteMany({
      where: { receivedAt: { lt: new Date(now.getTime() - 14 * 86_400_000) } },
    });
    const messages = await this.prisma.$executeRaw`
      DELETE FROM mailbox_messages m
       USING (SELECT o.id AS organization_id,
                     COALESCE(s.message_retention_days, 90) AS days
                FROM organizations o
                LEFT JOIN mail_settings s ON s.organization_id = o.id) r
       WHERE m.organization_id = r.organization_id
         AND COALESCE(m.received_at, m.sent_at, m.created_date) < ${now}::timestamptz - (r.days * INTERVAL '1 day')`;

    return { messages, states: states.count, events: events.count };
  }
}
