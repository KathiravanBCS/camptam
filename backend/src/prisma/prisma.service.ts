import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { databaseConfig } from '../config/database.config';
import { PrismaClient } from '../generated/prisma/client';
import { createPgAdapter } from './pg-adapter';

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
      // wake up), longer than Prisma's default 2 s `maxWait` for starting a transaction, so a
      // `$transaction([...])` that had to open a connection (e.g. the dashboard summary after the
      // pool was idle) failed with P2028. Transactions that pass their own options keep them.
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
}
