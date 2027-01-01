import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export interface EnqueueOptions {
  organizationId?: number;
  runAt?: Date;
  maxAttempts?: number;
  /** While a job with this key is queued or running, enqueueing it again does nothing. */
  dedupeKey?: string;
}

export interface ClaimedJob {
  id: bigint;
  jobType: string;
  payload: Prisma.JsonValue;
  attempts: number;
  maxAttempts: number;
  organizationId: bigint | null;
}

interface ClaimedRow {
  id: bigint;
  job_type: string;
  payload: Prisma.JsonValue;
  attempts: number;
  max_attempts: number;
  organization_id: bigint | null;
}

/** The job table: put work in, take it out safely when several instances run. */
@Injectable()
export class JobsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Returns true when a job was added, false when the dedupe key already has an open job. */
  async enqueue(
    jobType: string,
    payload: Prisma.InputJsonValue = {},
    options: EnqueueOptions = {},
  ): Promise<boolean> {
    const inserted = await this.prisma.$executeRaw`
      INSERT INTO jobs (job_type, payload, organization_id, run_at, max_attempts, dedupe_key)
      VALUES (${jobType}, ${JSON.stringify(payload)}::jsonb, ${options.organizationId ?? null},
              ${options.runAt ?? new Date()}, ${options.maxAttempts ?? 5}, ${options.dedupeKey ?? null})
      ON CONFLICT (dedupe_key) WHERE dedupe_key IS NOT NULL AND status IN ('queued','running')
      DO NOTHING`;

    return inserted > 0;
  }

  /**
   * Takes up to `limit` due jobs for `worker`. Rows are locked with SKIP LOCKED, so two instances never
   * get the same job. A job whose lease ran out (the worker died) is taken again, until it has used all
   * its attempts.
   */
  async claim(
    worker: string,
    limit: number,
    leaseMs: number,
  ): Promise<ClaimedJob[]> {
    const rows = await this.prisma.$queryRaw<ClaimedRow[]>`
      UPDATE jobs SET status = 'running', locked_by = ${worker},
                      locked_until = NOW() + (${leaseMs} * INTERVAL '1 millisecond'),
                      attempts = attempts + 1
      WHERE id IN (
        SELECT id FROM jobs
        WHERE (status = 'queued' AND run_at <= NOW())
           OR (status = 'running' AND locked_until < NOW() AND attempts < max_attempts)
        ORDER BY run_at
        LIMIT ${limit}
        FOR UPDATE SKIP LOCKED)
      RETURNING id, job_type, payload, attempts, max_attempts, organization_id`;

    return rows.map((row) => ({
      id: row.id,
      jobType: row.job_type,
      payload: row.payload,
      attempts: row.attempts,
      maxAttempts: row.max_attempts,
      organizationId: row.organization_id,
    }));
  }

  async complete(id: bigint): Promise<void> {
    await this.prisma.job.update({
      where: { id },
      data: {
        status: 'done',
        lockedBy: null,
        lockedUntil: null,
        finishedDate: new Date(),
        lastError: null,
      },
    });
  }

  /** Puts the job back for a later attempt. */
  async retryAt(id: bigint, runAt: Date, error: string): Promise<void> {
    await this.prisma.job.update({
      where: { id },
      data: {
        status: 'queued',
        runAt,
        lockedBy: null,
        lockedUntil: null,
        lastError: error.slice(0, 2000),
      },
    });
  }

  /** The dead list: jobs that failed for good. They stay in the table for inspection. */
  async bury(id: bigint, error: string): Promise<void> {
    await this.prisma.job.update({
      where: { id },
      data: {
        status: 'dead',
        lockedBy: null,
        lockedUntil: null,
        finishedDate: new Date(),
        lastError: error.slice(0, 2000),
      },
    });
  }

  /** Jobs whose lease ran out after their last attempt can never run again: move them to the dead list. */
  async buryExhausted(): Promise<number> {
    return this.prisma.$executeRaw`
      UPDATE jobs SET status = 'dead', locked_by = NULL, locked_until = NULL, finished_date = NOW(),
                      last_error = COALESCE(last_error, 'Worker stopped during the last attempt')
      WHERE status = 'running' AND locked_until < NOW() AND attempts >= max_attempts`;
  }
}
