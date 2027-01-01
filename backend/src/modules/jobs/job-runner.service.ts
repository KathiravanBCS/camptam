import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import {
  backoffDelayMs,
  PermanentJobError,
  RetryLaterError,
} from './job-backoff';
import { jobsConfig } from './jobs.config';
import { type ClaimedJob, JobsService } from './jobs.service';

export type JobHandler = (job: ClaimedJob) => Promise<void>;

/**
 * Runs due jobs on a timer inside the API process (or a worker process: see MAIL_JOBS_ROLE). Several
 * instances can run at once. A handler either returns (done), throws RetryLaterError (wait as told),
 * PermanentJobError (dead list) or any other error (retry with backoff, then dead list).
 */
@Injectable()
export class JobRunnerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(JobRunnerService.name);
  private readonly handlers = new Map<string, JobHandler>();
  private readonly workerId = `${process.pid}-${randomUUID().slice(0, 8)}`;
  private timer?: NodeJS.Timeout;
  private ticking = false;

  constructor(
    private readonly jobs: JobsService,
    @Inject(jobsConfig.KEY)
    private readonly config: ConfigType<typeof jobsConfig>,
  ) {}

  register(jobType: string, handler: JobHandler): void {
    if (this.handlers.has(jobType)) {
      throw new Error(
        `A handler for job type "${jobType}" is already registered`,
      );
    }

    this.handlers.set(jobType, handler);
  }

  onModuleInit() {
    if (!this.config.runsJobs) return;

    this.timer = setInterval(() => void this.tick(), this.config.intervalMs);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** One polling round. Public so tests can drive it without a timer. */
  async tick(): Promise<number> {
    if (this.ticking) return 0;

    this.ticking = true;

    try {
      await this.jobs.buryExhausted();

      const claimed = await this.jobs.claim(
        this.workerId,
        this.config.batchSize,
        this.config.leaseMs,
      );

      await Promise.all(claimed.map((job) => this.run(job)));

      return claimed.length;
    } catch (error) {
      this.logger.error(
        `Job polling failed: ${error instanceof Error ? error.message : 'unknown error'}`,
      );

      return 0;
    } finally {
      this.ticking = false;
    }
  }

  private async run(job: ClaimedJob): Promise<void> {
    const handler = this.handlers.get(job.jobType);

    if (!handler) {
      await this.jobs.bury(job.id, `No handler for job type "${job.jobType}"`);

      return;
    }

    try {
      await handler(job);
      await this.jobs.complete(job.id);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unknown error';

      if (
        error instanceof PermanentJobError ||
        job.attempts >= job.maxAttempts
      ) {
        this.logger.warn(`Job ${job.id} (${job.jobType}) is dead: ${message}`);
        await this.jobs.bury(job.id, message);

        return;
      }

      const delay =
        error instanceof RetryLaterError
          ? error.delayMs
          : backoffDelayMs(job.attempts);

      await this.jobs.retryAt(job.id, new Date(Date.now() + delay), message);
    }
  }
}
