import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export interface MailAuditEntry {
  organizationId: number;
  userId?: number | null;
  mailboxConnectionId?: number | bigint | null;
  action: string;
  resourceType?: string;
  resourceId?: string;
  status: 'success' | 'failure' | 'denied';
  /** Never put tokens, message text or addresses of third parties here. */
  metadata?: Prisma.InputJsonObject;
}

/** Writes the append-only mailbox audit trail. A failed audit write is logged, not thrown. */
@Injectable()
export class MailAuditService {
  private readonly logger = new Logger(MailAuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async record(entry: MailAuditEntry): Promise<void> {
    try {
      await this.prisma.mailAuditLog.create({
        data: {
          organizationId: entry.organizationId,
          userId: entry.userId ?? null,
          mailboxConnectionId: entry.mailboxConnectionId ?? null,
          action: entry.action,
          resourceType: entry.resourceType,
          resourceId: entry.resourceId,
          status: entry.status,
          metadata: entry.metadata ?? {},
        },
      });
    } catch (error) {
      this.logger.error(
        `Audit write failed for ${entry.action}: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    }
  }
}
