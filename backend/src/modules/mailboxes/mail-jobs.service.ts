import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';
import { JobRunnerService } from '../jobs/job-runner.service';
import { jobsConfig } from '../jobs/jobs.config';
import { JobsService, type ClaimedJob } from '../jobs/jobs.service';
import { GraphSubscriptionsService } from './graph-subscriptions.service';
import { MailAutomationsService } from './mail-automations.service';
import { MailDataService } from './mail-data.service';
import { MailOutboundService } from './mail-outbound.service';
import { MailSyncService } from './mail-sync.service';

const minute = 60_000;

const numberField = (job: ClaimedJob, name: string): number => {
  const value = (job.payload as Record<string, unknown> | null)?.[name];

  if (typeof value !== 'number')
    throw new Error(`Job ${job.id} has no ${name}`);

  return value;
};

/**
 * Connects the mailbox work to the job table: the handlers for each job type, and the timers that put
 * recurring jobs in. The timers only queue jobs (with a dedupe key), so several instances can run them.
 */
@Injectable()
export class MailJobsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MailJobsService.name);
  private readonly timers: NodeJS.Timeout[] = [];

  constructor(
    private readonly runner: JobRunnerService,
    private readonly jobs: JobsService,
    private readonly prisma: PrismaService,
    private readonly sync: MailSyncService,
    private readonly subscriptions: GraphSubscriptionsService,
    private readonly outbound: MailOutboundService,
    private readonly automations: MailAutomationsService,
    private readonly data: MailDataService,
    @Inject(jobsConfig.KEY)
    private readonly config: ConfigType<typeof jobsConfig>,
  ) {}

  onModuleInit() {
    this.runner.register('mail.sync', async (job) => {
      await this.sync.syncMailbox(
        numberField(job, 'organizationId'),
        numberField(job, 'mailboxId'),
      );
    });
    this.runner.register('mail.subscription.ensure', async (job) => {
      await this.subscriptions.ensure(
        numberField(job, 'organizationId'),
        numberField(job, 'mailboxId'),
      );
    });
    this.runner.register('mail.subscription.renew-due', async () => {
      await this.subscriptions.renewDue();
    });
    this.runner.register('mail.outbound.send', (job) =>
      this.outbound.process(numberField(job, 'outboundId')),
    );
    this.runner.register('mail.outbound.reconcile', async (job) => {
      await this.outbound.reconcile(numberField(job, 'outboundId'));
    });
    this.runner.register('mail.outbound.reconcile-due', async () => {
      await this.outbound.enqueueReconciles();
    });
    this.runner.register('mail.automations.tick', async () => {
      await this.automations.tick();
    });
    this.runner.register('mail.catchup', async () => {
      await this.enqueueCatchUpSyncs();
    });
    this.runner.register('mail.maintenance', async () => {
      await this.data.runRetention();
    });

    if (!this.config.runsJobs || process.env.NODE_ENV === 'test') return;

    this.every(15 * minute, 'mail.catchup', 'sched:catchup');
    this.every(30 * minute, 'mail.subscription.renew-due', 'sched:renew');
    this.every(minute, 'mail.automations.tick', 'sched:automations');
    this.every(2 * minute, 'mail.outbound.reconcile-due', 'sched:reconcile');
    this.every(24 * 60 * minute, 'mail.maintenance', 'sched:maintenance');
  }

  onModuleDestroy() {
    for (const timer of this.timers) clearInterval(timer);
  }

  /** The safety net under webhooks: a periodic look at every syncing mailbox. */
  async enqueueCatchUpSyncs(): Promise<number> {
    const mailboxes = await this.prisma.mailboxConnection.findMany({
      where: { syncEnabled: true, status: 'connected', isDeleted: false },
      select: { id: true, organizationId: true },
    });

    for (const mailbox of mailboxes) {
      await this.jobs.enqueue(
        'mail.sync',
        {
          organizationId: Number(mailbox.organizationId),
          mailboxId: Number(mailbox.id),
        },
        {
          organizationId: Number(mailbox.organizationId),
          dedupeKey: `sync:${mailbox.id}`,
        },
      );
      await this.jobs.enqueue(
        'mail.subscription.ensure',
        {
          organizationId: Number(mailbox.organizationId),
          mailboxId: Number(mailbox.id),
        },
        {
          organizationId: Number(mailbox.organizationId),
          dedupeKey: `subscribe:${mailbox.id}`,
        },
      );
    }

    return mailboxes.length;
  }

  private every(ms: number, jobType: string, dedupeKey: string) {
    const timer = setInterval(() => {
      this.jobs.enqueue(jobType, {}, { dedupeKey }).catch((error: unknown) => {
        this.logger.warn(
          `Could not queue ${jobType}: ${error instanceof Error ? error.message : 'unknown'}`,
        );
      });
    }, ms);

    timer.unref();
    this.timers.push(timer);
  }
}
