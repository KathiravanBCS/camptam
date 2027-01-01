import { registerAs } from '@nestjs/config';

/** MAIL_JOBS_ROLE: `all` (default) runs jobs inside the API, `api` only queues them, `worker` only runs them. */
export const jobsConfig = registerAs('jobs', () => {
  const role = process.env.MAIL_JOBS_ROLE ?? 'all';

  if (!['all', 'api', 'worker'].includes(role)) {
    throw new Error('MAIL_JOBS_ROLE must be all, api or worker');
  }

  return {
    runsJobs: role !== 'api' && process.env.MAIL_JOBS_DISABLED !== 'true',
    intervalMs: Number(process.env.MAIL_JOBS_INTERVAL_MS ?? 5000),
    batchSize: Number(process.env.MAIL_JOBS_BATCH_SIZE ?? 5),
    leaseMs: Number(process.env.MAIL_JOBS_LEASE_MS ?? 120_000),
  };
});
