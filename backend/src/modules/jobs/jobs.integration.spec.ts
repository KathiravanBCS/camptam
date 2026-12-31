import { PrismaService } from '../../prisma/prisma.service';
import { JobRunnerService } from './job-runner.service';
import { PermanentJobError, RetryLaterError } from './job-backoff';
import { JobsService } from './jobs.service';

/** Needs a PostgreSQL with prisma/migrations applied: TEST_DATABASE_URL=postgresql://... npm test */
const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;

suite('jobs table and runner', () => {
  let prisma: PrismaService;
  let jobs: JobsService;
  let runner: JobRunnerService;
  const type = `test.${Date.now()}`;

  beforeAll(async () => {
    prisma = new PrismaService({ url: url } as never);
    await prisma.$connect();
    jobs = new JobsService(prisma);
    runner = new JobRunnerService(jobs, {
      runsJobs: false,
      intervalMs: 1000,
      batchSize: 10,
      leaseMs: 60_000,
    } as never);
  });

  afterAll(async () => {
    await prisma.job.deleteMany({
      where: { jobType: { startsWith: 'test.' } },
    });
    await prisma.$disconnect();
  });

  const byType = (suffix: string) =>
    prisma.job.findFirstOrThrow({ where: { jobType: `${type}.${suffix}` } });

  it('runs a due job once and marks it done', async () => {
    const calls: string[] = [];
    runner.register(`${type}.ok`, (job) => {
      calls.push(String(job.id));
      return Promise.resolve();
    });
    await jobs.enqueue(`${type}.ok`, { a: 1 });

    await runner.tick();
    await runner.tick();

    expect(calls).toHaveLength(1);
    expect((await byType('ok')).status).toBe('done');
  });

  it('ignores a duplicate dedupe key while the first job is open', async () => {
    expect(
      await jobs.enqueue(`${type}.dup`, {}, { dedupeKey: `${type}-k` }),
    ).toBe(true);
    expect(
      await jobs.enqueue(`${type}.dup`, {}, { dedupeKey: `${type}-k` }),
    ).toBe(false);
  });

  it('does not run a job before its time', async () => {
    runner.register(`${type}.later`, () =>
      Promise.reject(new Error('too early')),
    );
    await jobs.enqueue(
      `${type}.later`,
      {},
      { runAt: new Date(Date.now() + 3_600_000) },
    );
    await runner.tick();

    expect((await byType('later')).attempts).toBe(0);
  });

  it('retries a failing job later, then buries it after its last attempt', async () => {
    runner.register(`${type}.fail`, () => Promise.reject(new Error('boom')));
    await jobs.enqueue(`${type}.fail`, {}, { maxAttempts: 2 });

    await runner.tick();
    let row = await byType('fail');
    expect(row.status).toBe('queued');
    expect(row.attempts).toBe(1);
    expect(row.runAt.getTime()).toBeGreaterThanOrEqual(Date.now() - 1000);

    await prisma.job.update({
      where: { id: row.id },
      data: { runAt: new Date() },
    });
    await runner.tick();
    row = await byType('fail');
    expect(row.status).toBe('dead');
    expect(row.lastError).toBe('boom');
  });

  it('honours the wait a handler asks for, and buries permanent failures at once', async () => {
    runner.register(`${type}.wait`, () =>
      Promise.reject(new RetryLaterError('slow down', 120_000)),
    );
    runner.register(`${type}.perm`, () =>
      Promise.reject(new PermanentJobError('never')),
    );
    await jobs.enqueue(`${type}.wait`);
    await jobs.enqueue(`${type}.perm`);
    await runner.tick();

    const waiting = await byType('wait');
    expect(waiting.status).toBe('queued');
    expect(waiting.runAt.getTime()).toBeGreaterThan(Date.now() + 100_000);
    expect((await byType('perm')).status).toBe('dead');
  });

  it('never hands the same job to two workers', async () => {
    await jobs.enqueue(`${type}.once`);
    const claims = await Promise.all([
      jobs.claim('w1', 10, 60_000),
      jobs.claim('w2', 10, 60_000),
    ]);
    const mine = claims.flat().filter((job) => job.jobType === `${type}.once`);

    expect(mine).toHaveLength(1);
  });
});
