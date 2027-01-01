import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { MailAuditService } from '../audit/mail-audit.service';
import { SecretBoxService } from '../email/secret-box.service';
import { PermanentJobError, RetryLaterError } from '../jobs/job-backoff';
import { GraphClient, GraphError } from './graph-client';
import {
  MailboxAccessService,
  MailboxReauthRequiredError,
} from './mailbox-access.service';

export const syncedFolders = ['inbox', 'sentitems'] as const;
type SyncedFolder = (typeof syncedFolders)[number];

const selectFields = [
  'id',
  'internetMessageId',
  'conversationId',
  'subject',
  'from',
  'toRecipients',
  'ccRecipients',
  'receivedDateTime',
  'sentDateTime',
  'bodyPreview',
  'hasAttachments',
  'isRead',
  'importance',
].join(',');

const maxPagesPerRun = 400;

interface GraphAddress {
  emailAddress?: { name?: string; address?: string };
}

interface GraphDeltaItem {
  id: string;
  '@removed'?: { reason?: string };
  internetMessageId?: string;
  conversationId?: string;
  subject?: string;
  from?: GraphAddress;
  toRecipients?: GraphAddress[];
  ccRecipients?: GraphAddress[];
  receivedDateTime?: string;
  sentDateTime?: string;
  bodyPreview?: string;
  hasAttachments?: boolean;
  isRead?: boolean;
  importance?: string;
}

interface GraphDeltaPage {
  value: GraphDeltaItem[];
  '@odata.nextLink'?: string;
  '@odata.deltaLink'?: string;
}

const people = (list?: GraphAddress[]) =>
  (list ?? [])
    .filter((item) => item.emailAddress?.address)
    .map((item) => ({
      name: item.emailAddress?.name ?? null,
      email: item.emailAddress?.address ?? '',
    }));

export interface SyncResult {
  upserted: number;
  removed: number;
  resynced: boolean;
}

/**
 * Keeps a local copy of message metadata (never the full body) up to date with Microsoft's delta queries.
 * Webhooks only say "something changed"; this is what actually reads the changes.
 */
@Injectable()
export class MailSyncService {
  private readonly logger = new Logger(MailSyncService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: MailboxAccessService,
    private readonly graph: GraphClient,
    private readonly secrets: SecretBoxService,
    private readonly audit: MailAuditService,
  ) {}

  async syncMailbox(
    organizationId: number,
    mailboxId: number,
  ): Promise<SyncResult> {
    const mailbox = await this.prisma.mailboxConnection.findFirst({
      where: {
        id: BigInt(mailboxId),
        organizationId: BigInt(organizationId),
        isDeleted: false,
      },
    });

    if (!mailbox?.syncEnabled || mailbox.status !== 'connected') {
      // Paused, disconnected or needs reconnecting: nothing to do and nothing to retry.
      return { upserted: 0, removed: 0, resynced: false };
    }

    const access = this.access.forMailbox(mailbox.organizationId, mailbox.id);
    const total: SyncResult = { upserted: 0, removed: 0, resynced: false };

    try {
      for (const folder of syncedFolders) {
        const done = await this.syncFolder(
          organizationId,
          mailboxId,
          folder,
          mailbox.syncStartDate,
          access,
        );
        total.upserted += done.upserted;
        total.removed += done.removed;
        total.resynced ||= done.resynced;
      }
    } catch (error) {
      await this.handleFailure(organizationId, mailboxId, error);
    }

    await this.prisma.mailboxConnection.update({
      where: { id: mailbox.id },
      data: { lastSyncAt: new Date(), lastErrorCode: null },
    });

    return total;
  }

  private async syncFolder(
    organizationId: number,
    mailboxId: number,
    folder: SyncedFolder,
    startDate: Date | null,
    access: ReturnType<MailboxAccessService['forMailbox']>,
  ): Promise<SyncResult> {
    const result: SyncResult = { upserted: 0, removed: 0, resynced: false };
    const state = await this.prisma.mailboxSyncState.upsert({
      where: {
        mailboxConnectionId_folder: {
          mailboxConnectionId: BigInt(mailboxId),
          folder,
        },
      },
      create: {
        organizationId: BigInt(organizationId),
        mailboxConnectionId: BigInt(mailboxId),
        folder,
      },
      update: {},
    });
    let next: string | undefined = state.deltaLinkEncrypted
      ? this.secrets.decrypt(state.deltaLinkEncrypted)
      : undefined;
    let first = next === undefined;
    let deltaLink: string | undefined;

    for (let page = 0; page < maxPagesPerRun; page++) {
      let body: GraphDeltaPage;

      try {
        body = await this.graph.request<GraphDeltaPage>(
          access,
          next
            ? { path: next, headers: pagePreference }
            : {
                path: `/me/mailFolders/${folder}/messages/delta`,
                query: {
                  $select: selectFields,
                  ...(startDate
                    ? {
                        $filter: `receivedDateTime ge ${startDate.toISOString()}`,
                      }
                    : {}),
                },
                headers: pagePreference,
              },
        );
      } catch (error) {
        if (error instanceof GraphError && error.status === 410 && !first) {
          // Microsoft dropped our bookmark: start this folder over.
          await this.prisma.mailboxSyncState.update({
            where: { id: state.id },
            data: {
              deltaLinkEncrypted: null,
              resyncCount: { increment: 1 },
            },
          });
          result.resynced = true;
          next = undefined;
          first = true;
          continue;
        }

        throw error;
      }

      const counts = await this.store(
        organizationId,
        mailboxId,
        folder,
        body.value,
      );
      result.upserted += counts.upserted;
      result.removed += counts.removed;
      first = false;

      if (body['@odata.nextLink']) {
        next = body['@odata.nextLink'];
        continue;
      }

      deltaLink = body['@odata.deltaLink'];
      break;
    }

    if (deltaLink) {
      await this.prisma.mailboxSyncState.update({
        where: { id: state.id },
        data: {
          deltaLinkEncrypted: this.secrets.encrypt(deltaLink),
          lastSyncAt: new Date(),
          status: 'idle',
          lastError: null,
          modifiedDate: new Date(),
        },
      });
    } else {
      this.logger.warn(
        `Folder ${folder} of mailbox ${mailboxId} has more pages than one run reads; it continues next run`,
      );
    }

    return result;
  }

  private async store(
    organizationId: number,
    mailboxId: number,
    folder: SyncedFolder,
    items: GraphDeltaItem[],
  ): Promise<{ upserted: number; removed: number }> {
    let upserted = 0;
    let removed = 0;

    await this.prisma.$transaction(async (tx) => {
      for (const item of items) {
        if (item['@removed']) {
          const res = await tx.mailboxMessage.updateMany({
            where: {
              mailboxConnectionId: BigInt(mailboxId),
              providerMessageId: item.id,
            },
            data: { isRemoved: true, modifiedDate: new Date() },
          });
          removed += res.count;
          continue;
        }

        const from = people(item.from ? [item.from] : [])[0];
        const data = {
          internetMessageId: item.internetMessageId ?? null,
          conversationId: item.conversationId ?? null,
          folder,
          subject: (item.subject ?? '').slice(0, 998),
          fromAddress: from?.email ?? null,
          fromName: from?.name?.slice(0, 300) ?? null,
          toAddresses: people(item.toRecipients),
          ccAddresses: people(item.ccRecipients),
          receivedAt: item.receivedDateTime
            ? new Date(item.receivedDateTime)
            : null,
          sentAt: item.sentDateTime ? new Date(item.sentDateTime) : null,
          bodyPreview: (item.bodyPreview ?? '').slice(0, 600),
          hasAttachments: item.hasAttachments ?? false,
          isRead: item.isRead ?? false,
          importance: ['low', 'normal', 'high'].includes(item.importance ?? '')
            ? (item.importance as string)
            : 'normal',
          isRemoved: false,
        };

        await tx.mailboxMessage.upsert({
          where: {
            mailboxConnectionId_providerMessageId: {
              mailboxConnectionId: BigInt(mailboxId),
              providerMessageId: item.id,
            },
          },
          create: {
            organizationId: BigInt(organizationId),
            mailboxConnectionId: BigInt(mailboxId),
            providerMessageId: item.id,
            ...data,
          },
          update: { ...data, modifiedDate: new Date() },
        });
        upserted += 1;
      }
    });

    return { upserted, removed };
  }

  /** Decides whether a failure is worth retrying. Always throws. */
  private async handleFailure(
    organizationId: number,
    mailboxId: number,
    error: unknown,
  ): Promise<never> {
    if (error instanceof MailboxReauthRequiredError) {
      await this.access.markNeedsReauth(
        BigInt(organizationId),
        BigInt(mailboxId),
        'sync_reauth_required',
      );
      throw new PermanentJobError('Mailbox needs to be reconnected');
    }

    if (error instanceof GraphError) {
      await this.audit.record({
        organizationId,
        mailboxConnectionId: BigInt(mailboxId),
        action: 'mailbox.sync_failed',
        status: 'failure',
        metadata: { status: error.status, code: error.code },
      });

      if (error.status === 429 || error.status >= 500 || error.status === 0) {
        throw new RetryLaterError(
          `Microsoft answered ${error.status}`,
          error.retryAfterMs ?? 60_000,
        );
      }

      if (error.status === 403) {
        await this.prisma.mailboxConnection.update({
          where: { id: BigInt(mailboxId) },
          data: { lastErrorCode: 'sync_forbidden' },
        });
        throw new PermanentJobError('Microsoft refused access to the mailbox');
      }
    }

    throw error;
  }
}

const pagePreference = {
  prefer: 'IdType="ImmutableId", odata.maxpagesize=50',
};
