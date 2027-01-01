import { Inject, Injectable, Logger } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';
import { MailAuditService } from '../audit/mail-audit.service';
import { SecretBoxService } from '../email/secret-box.service';
import {
  MICROSOFT_IDENTITY,
  type MicrosoftIdentityClient,
  ReauthRequiredError,
} from './microsoft-identity.client';
import { microsoftConfig } from './microsoft.config';

/** The mailbox needs the person to sign in again. Callers show "Reconnect", they do not retry. */
export class MailboxReauthRequiredError extends Error {
  constructor() {
    super('This mailbox needs to be reconnected');
  }
}

export interface MailboxAccess {
  organizationId: bigint;
  mailboxId: bigint;
  tokenFor(forceRefresh?: boolean): Promise<string>;
}

const refreshMarginMs = 2 * 60_000;

/**
 * Hands out short-lived Microsoft access tokens for one mailbox. The refresh token never leaves the
 * encrypted token cache; access tokens are kept in memory only, for as long as Microsoft says they last.
 */
@Injectable()
export class MailboxAccessService {
  private readonly logger = new Logger(MailboxAccessService.name);
  private readonly memory = new Map<
    string,
    { token: string; expiresAt: number }
  >();

  constructor(
    private readonly prisma: PrismaService,
    private readonly secrets: SecretBoxService,
    private readonly audit: MailAuditService,
    @Inject(MICROSOFT_IDENTITY)
    private readonly microsoft: MicrosoftIdentityClient,
    @Inject(microsoftConfig.KEY)
    private readonly config: ConfigType<typeof microsoftConfig>,
  ) {}

  forMailbox(organizationId: bigint, mailboxId: bigint): MailboxAccess {
    return {
      organizationId,
      mailboxId,
      tokenFor: (forceRefresh = false) =>
        this.token(organizationId, mailboxId, forceRefresh),
    };
  }

  private async token(
    organizationId: bigint,
    mailboxId: bigint,
    forceRefresh: boolean,
  ): Promise<string> {
    const key = String(mailboxId);
    const cached = this.memory.get(key);

    if (
      !forceRefresh &&
      cached &&
      cached.expiresAt - refreshMarginMs > Date.now()
    ) {
      return cached.token;
    }

    const credential = await this.prisma.mailboxCredential.findFirst({
      where: { organizationId, mailboxConnectionId: mailboxId },
      include: {
        mailboxConnection: { select: { status: true, isDeleted: true } },
      },
    });

    if (
      !credential ||
      credential.mailboxConnection.isDeleted ||
      credential.mailboxConnection.status !== 'connected'
    ) {
      throw new MailboxReauthRequiredError();
    }

    try {
      const result = await this.microsoft.acquireAccessToken({
        tokenCache: this.secrets.decrypt(credential.tokenCacheEncrypted),
        scopes: this.config.scopes,
        forceRefresh,
      });

      this.memory.set(key, {
        token: result.accessToken,
        expiresAt: result.expiresOn.getTime(),
      });
      await this.prisma.mailboxCredential.update({
        where: { id: credential.id },
        data: {
          tokenCacheEncrypted: this.secrets.encrypt(result.tokenCache),
          encryptionKeyId: this.secrets.keyId,
          refreshedAt: new Date(),
          refreshFailureCount: 0,
          modifiedDate: new Date(),
        },
      });

      return result.accessToken;
    } catch (error) {
      this.memory.delete(key);

      if (error instanceof ReauthRequiredError) {
        await this.markNeedsReauth(organizationId, mailboxId, error.reason);
        throw new MailboxReauthRequiredError();
      }

      this.logger.warn(
        `Token refresh failed for mailbox ${mailboxId}: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      await this.prisma.mailboxCredential.update({
        where: { id: credential.id },
        data: { refreshFailureCount: { increment: 1 } },
      });

      throw error;
    }
  }

  async markNeedsReauth(
    organizationId: bigint,
    mailboxId: bigint,
    reason: string,
  ): Promise<void> {
    this.memory.delete(String(mailboxId));
    await this.prisma.mailboxConnection.updateMany({
      where: { id: mailboxId, organizationId, status: 'connected' },
      data: {
        status: 'needs_reauth',
        syncEnabled: false,
        lastErrorCode: reason.slice(0, 100),
      },
    });
    await this.audit.record({
      organizationId: Number(organizationId),
      mailboxConnectionId: mailboxId,
      action: 'mailbox.needs_reauth',
      status: 'failure',
      metadata: { reason },
    });
  }

  /** Forget a cached access token (disconnect, reconnect). */
  forget(mailboxId: bigint): void {
    this.memory.delete(String(mailboxId));
  }
}
