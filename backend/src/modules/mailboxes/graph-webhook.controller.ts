import {
  Body,
  Controller,
  HttpCode,
  Logger,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { createHash } from 'node:crypto';
import type { FastifyReply } from 'fastify';
import { PrismaService } from '../../prisma/prisma.service';
import { JobsService } from '../jobs/jobs.service';
import { GraphSubscriptionsService } from './graph-subscriptions.service';

interface Notification {
  subscriptionId?: unknown;
  clientState?: unknown;
  changeType?: unknown;
  resource?: unknown;
  lifecycleEvent?: unknown;
  resourceData?: { id?: unknown; '@odata.etag'?: unknown };
}

const asText = (value: unknown, fallback = '') =>
  typeof value === 'string' ? value : fallback;

const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex');

/**
 * Where Microsoft tells us "something changed". Not signed in: the secret `clientState` we gave Microsoft
 * is the check. The answer is always quick and empty; the work happens in a job.
 */
@ApiExcludeController()
@Controller('webhooks/microsoft')
@SkipThrottle()
export class GraphWebhookController {
  private readonly logger = new Logger(GraphWebhookController.name);

  constructor(
    private readonly subscriptions: GraphSubscriptionsService,
    private readonly prisma: PrismaService,
    private readonly jobs: JobsService,
  ) {}

  @Post('notifications')
  @HttpCode(202)
  async notifications(
    @Query('validationToken') validationToken: string | undefined,
    @Body() body: unknown,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    if (validationToken !== undefined) return this.echo(validationToken, reply);

    for (const item of this.items(body)) {
      const subscription = await this.subscriptions.verify(
        asText(item.subscriptionId),
        item.clientState,
      );

      if (!subscription) {
        this.logger.warn(
          'Ignored a notification with an unknown subscription or secret',
        );
        continue;
      }

      const hash = sha256(
        JSON.stringify([
          item.resource,
          item.changeType,
          item.resourceData?.id,
          item.resourceData?.['@odata.etag'],
        ]),
      );
      const fresh = await this.prisma.graphNotificationEvent.createMany({
        data: [
          {
            subscriptionId: subscription.subscriptionId,
            dedupeHash: hash,
            changeType: asText(item.changeType, 'unknown').slice(0, 30),
          },
        ],
        skipDuplicates: true,
      });

      if (fresh.count > 0) await this.enqueueSync(subscription);
    }

    return {};
  }

  @Post('lifecycle')
  @HttpCode(202)
  async lifecycle(
    @Query('validationToken') validationToken: string | undefined,
    @Body() body: unknown,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    if (validationToken !== undefined) return this.echo(validationToken, reply);

    for (const item of this.items(body)) {
      const subscription = await this.subscriptions.verify(
        asText(item.subscriptionId),
        item.clientState,
      );

      if (!subscription) continue;

      const payload = {
        organizationId: Number(subscription.organizationId),
        mailboxId: Number(subscription.mailboxConnectionId),
      };

      if (item.lifecycleEvent === 'subscriptionRemoved') {
        await this.subscriptions.markRemoved(subscription.subscriptionId);
      }

      await this.jobs.enqueue('mail.subscription.ensure', payload, {
        organizationId: payload.organizationId,
        dedupeKey: `subscribe:${payload.mailboxId}`,
      });
      // Anything could have been missed meanwhile.
      await this.enqueueSync(subscription);
    }

    return {};
  }

  private echo(token: string, reply: FastifyReply): string {
    void reply.status(200).header('content-type', 'text/plain; charset=utf-8');

    return token;
  }

  private items(body: unknown): Notification[] {
    const value = (body as { value?: unknown } | null)?.value;

    return Array.isArray(value) ? (value.slice(0, 100) as Notification[]) : [];
  }

  private enqueueSync(subscription: {
    organizationId: bigint;
    mailboxConnectionId: bigint;
  }) {
    return this.jobs.enqueue(
      'mail.sync',
      {
        organizationId: Number(subscription.organizationId),
        mailboxId: Number(subscription.mailboxConnectionId),
      },
      {
        organizationId: Number(subscription.organizationId),
        dedupeKey: `sync:${subscription.mailboxConnectionId}`,
      },
    );
  }
}
