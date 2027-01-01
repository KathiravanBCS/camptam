import { Inject, Injectable, Logger } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { GraphClient, GraphError } from './graph-client';
import { MailboxAccessService } from './mailbox-access.service';
import { microsoftConfig } from './microsoft.config';

/** Microsoft allows about 7 days for mail; a little under 3 is safe for both old and new limits. */
const lifetimeMinutes = 4230;
const renewWindowMs = 24 * 3_600_000;

const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex');

interface GraphSubscriptionBody {
  id: string;
  expirationDateTime: string;
}

/** Microsoft change notifications for one mailbox: create, renew, remove, and check who is calling. */
@Injectable()
export class GraphSubscriptionsService {
  private readonly logger = new Logger(GraphSubscriptionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: MailboxAccessService,
    private readonly graph: GraphClient,
    @Inject(microsoftConfig.KEY)
    private readonly config: ConfigType<typeof microsoftConfig>,
  ) {}

  /** Microsoft only accepts a public https address, so on a developer's computer there are no webhooks. */
  get available(): boolean {
    return this.config.webhookBaseUrl.startsWith('https://');
  }

  /** Makes sure the mailbox has a live subscription. Returns false when webhooks are not possible here. */
  async ensure(organizationId: number, mailboxId: number): Promise<boolean> {
    if (!this.available) return false;

    const mailbox = await this.prisma.mailboxConnection.findFirst({
      where: {
        id: BigInt(mailboxId),
        organizationId: BigInt(organizationId),
        isDeleted: false,
        status: 'connected',
        syncEnabled: true,
      },
    });

    if (!mailbox) return false;

    const existing = await this.prisma.graphSubscription.findFirst({
      where: { mailboxConnectionId: mailbox.id, status: 'active' },
    });

    if (existing && existing.expiresAt.getTime() > Date.now() + renewWindowMs) {
      return true;
    }

    const access = this.access.forMailbox(mailbox.organizationId, mailbox.id);

    if (existing) {
      const renewed = await this.renew(
        access,
        existing.id,
        existing.subscriptionId,
      );

      if (renewed) return true;
    }

    const clientState = randomBytes(24).toString('base64url');
    const expires = new Date(Date.now() + lifetimeMinutes * 60_000);
    const created = await this.graph.request<GraphSubscriptionBody>(access, {
      method: 'POST',
      path: '/subscriptions',
      body: {
        changeType: 'created,updated,deleted',
        notificationUrl: `${this.config.webhookBaseUrl}/notifications`,
        lifecycleNotificationUrl: `${this.config.webhookBaseUrl}/lifecycle`,
        resource: 'me/messages',
        expirationDateTime: expires.toISOString(),
        clientState,
      },
    });

    await this.prisma.graphSubscription.create({
      data: {
        organizationId: mailbox.organizationId,
        mailboxConnectionId: mailbox.id,
        subscriptionId: created.id,
        resource: 'me/messages',
        expiresAt: new Date(created.expirationDateTime),
        clientStateHash: sha256(clientState),
      },
    });

    return true;
  }

  /** Renews every active subscription that runs out within a day. Returns how many were handled. */
  async renewDue(): Promise<number> {
    const due = await this.prisma.graphSubscription.findMany({
      where: {
        status: 'active',
        expiresAt: { lt: new Date(Date.now() + renewWindowMs) },
      },
      take: 200,
    });
    let handled = 0;

    for (const subscription of due) {
      try {
        const mailbox = await this.prisma.mailboxConnection.findFirst({
          where: {
            id: subscription.mailboxConnectionId,
            organizationId: subscription.organizationId,
            isDeleted: false,
            status: 'connected',
            syncEnabled: true,
          },
        });

        if (!mailbox) {
          await this.prisma.graphSubscription.update({
            where: { id: subscription.id },
            data: { status: 'removed' },
          });
          continue;
        }

        await this.ensure(
          Number(subscription.organizationId),
          Number(subscription.mailboxConnectionId),
        );
        handled += 1;
      } catch (error) {
        this.logger.warn(
          `Could not renew subscription ${subscription.subscriptionId}: ${error instanceof Error ? error.message : 'unknown'}`,
        );
      }
    }

    return handled;
  }

  /** Best effort: tells Microsoft to stop, then forgets it. Never throws. */
  async removeAll(organizationId: bigint, mailboxId: bigint): Promise<void> {
    const subscriptions = await this.prisma.graphSubscription.findMany({
      where: {
        organizationId,
        mailboxConnectionId: mailboxId,
        status: 'active',
      },
    });
    const access = this.access.forMailbox(organizationId, mailboxId);

    for (const subscription of subscriptions) {
      try {
        await this.graph.request(access, {
          method: 'DELETE',
          path: `/subscriptions/${encodeURIComponent(subscription.subscriptionId)}`,
        });
      } catch {
        // Microsoft expires it by itself within days.
      }

      await this.prisma.graphSubscription.update({
        where: { id: subscription.id },
        data: { status: 'removed' },
      });
    }
  }

  async markRemoved(subscriptionId: string): Promise<void> {
    await this.prisma.graphSubscription.updateMany({
      where: { subscriptionId },
      data: { status: 'removed' },
    });
  }

  /** The subscription, but only when the caller knew the secret we gave Microsoft. */
  async verify(subscriptionId: string, clientState: unknown) {
    const subscription = await this.prisma.graphSubscription.findUnique({
      where: { subscriptionId },
    });

    if (!subscription || subscription.status !== 'active') return null;
    if (typeof clientState !== 'string') return null;

    const given = Buffer.from(sha256(clientState));
    const stored = Buffer.from(subscription.clientStateHash);

    return given.length === stored.length && timingSafeEqual(given, stored)
      ? subscription
      : null;
  }

  private async renew(
    access: ReturnType<MailboxAccessService['forMailbox']>,
    rowId: bigint,
    subscriptionId: string,
  ): Promise<boolean> {
    try {
      const renewed = await this.graph.request<GraphSubscriptionBody>(access, {
        method: 'PATCH',
        path: `/subscriptions/${encodeURIComponent(subscriptionId)}`,
        body: {
          expirationDateTime: new Date(
            Date.now() + lifetimeMinutes * 60_000,
          ).toISOString(),
        },
      });
      await this.prisma.graphSubscription.update({
        where: { id: rowId },
        data: {
          expiresAt: new Date(renewed.expirationDateTime),
          lastRenewedAt: new Date(),
        },
      });

      return true;
    } catch (error) {
      if (error instanceof GraphError && error.status === 404) {
        await this.prisma.graphSubscription.update({
          where: { id: rowId },
          data: { status: 'expired' },
        });

        return false;
      }

      throw error;
    }
  }
}
