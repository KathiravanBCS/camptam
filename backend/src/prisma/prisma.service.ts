import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { databaseConfig } from '../config/database.config';
import { Prisma, PrismaClient } from '../generated/prisma/client';
import { createPgAdapter } from './pg-adapter';

/** A Prisma client bound to one transaction (what runAs() hands to its callback). */
export type Tx = Prisma.TransactionClient;

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  constructor(
    @Inject(databaseConfig.KEY) config: ConfigType<typeof databaseConfig>,
  ) {
    super({
      adapter: createPgAdapter(config.url),
      // Opening a new connection can take several seconds (more when a scale-to-zero database has to
      // wake up), longer than Prisma's default 2 s `maxWait` for starting a transaction. Transactions
      // that pass their own options keep them.
      transactionOptions: { maxWait: 10_000, timeout: 15_000 },
    });
  }

  async onModuleInit() {
    try {
      await this.$connect();
      this.logger.log('Database connection established');
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Unknown error';
      this.logger.error(`Database connection failed: ${reason}`);
    }
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }

  /**
   * Runs `work` in ONE transaction in which the database knows who is acting.
   *
   * The audit trigger fills created_by / modified_by / deleted_by from `app.current_user_id`, and the
   * unique_code trigger runs generate_unique_code() in the same transaction, so a code is allocated
   * only if the row that carries it is committed. Every write to a business table must go through
   * here; `null` means "the system" (a webhook, a job, a registration before the user exists).
   */
  runAs<T>(
    actorId: number | null,
    work: (tx: Tx) => Promise<T>,
    options?: { isolationLevel?: Prisma.TransactionIsolationLevel },
  ): Promise<T> {
    return this.$transaction(async (tx) => {
      await setActor(tx, actorId);
      return work(tx);
    }, options);
  }
}

/** Sets the acting user for the rest of the current transaction (transaction-local, never leaks). */
export async function setActor(tx: Tx, actorId: number | null): Promise<void> {
  await tx.$executeRaw`SELECT set_config('app.current_user_id', ${actorId === null ? '' : String(actorId)}, true)`;
}
