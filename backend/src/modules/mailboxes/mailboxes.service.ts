import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { createHash, randomBytes } from 'node:crypto';
import {
  canManageContent,
  OrganizationRole,
} from '../../common/constants/organization-roles';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-request';
import type { MailboxConnection } from '../../generated/prisma/client';
import { JobsService } from '../jobs/jobs.service';
import { GraphSubscriptionsService } from './graph-subscriptions.service';
import { MailDataService } from './mail-data.service';
import { MailboxAccessService } from './mailbox-access.service';
import { PrismaService } from '../../prisma/prisma.service';
import { MailAuditService } from '../audit/mail-audit.service';
import { SecretBoxService } from '../email/secret-box.service';
import type {
  MailboxConfigResponseDto,
  MailboxResponseDto,
  UpdateSyncDto,
} from './dto/mailbox-dtos';
import {
  classifyMicrosoftError,
  describeMicrosoftFailure,
  failureClassifierText,
  MicrosoftConnectError,
} from './microsoft-errors';
import {
  MICROSOFT_IDENTITY,
  type MicrosoftIdentityClient,
} from './microsoft-identity.client';
import { nonceForVerifier } from './oauth-nonce';
import { microsoftConfig, personalAccountTenantId } from './microsoft.config';

const stateLifetimeMs = 10 * 60_000;
const defaultSyncWindowDays = 30;
const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex');
const canAdminister: string[] = [
  OrganizationRole.Owner,
  OrganizationRole.Admin,
];

export interface CallbackQuery {
  code?: string;
  state?: string;
  error?: string;
  error_description?: string;
}

@Injectable()
export class MailboxesService {
  private readonly logger = new Logger(MailboxesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly secrets: SecretBoxService,
    private readonly audit: MailAuditService,
    private readonly access: MailboxAccessService,
    private readonly jobs: JobsService,
    private readonly subscriptions: GraphSubscriptionsService,
    private readonly mailData: MailDataService,
    @Inject(MICROSOFT_IDENTITY)
    private readonly microsoft: MicrosoftIdentityClient,
    @Inject(microsoftConfig.KEY)
    private readonly config: ConfigType<typeof microsoftConfig>,
  ) {}

  getConfig(): MailboxConfigResponseDto {
    return {
      microsoftEnabled: this.config.enabled,
      allowPersonalAccounts: this.config.allowPersonalAccounts,
      scopes: this.config.scopes,
    };
  }

  async list(actor: AuthenticatedUser): Promise<MailboxResponseDto[]> {
    const rows = await this.prisma.mailboxConnection.findMany({
      where: {
        organizationId: actor.organizationId,
        isDeleted: false,
        ...(canAdminister.includes(actor.role) ? {} : { userId: actor.id }),
      },
      orderBy: { id: 'asc' },
    });

    return rows.map((row) => this.toDto(row, actor));
  }

  /** Creates the single-use state and PKCE verifier, and returns the Microsoft sign-in address. */
  async startMicrosoftConnect(
    actor: AuthenticatedUser,
    mailboxId?: number,
  ): Promise<{ authorizationUrl: string }> {
    this.assertEnabled();
    this.assertCanConnect(actor);

    let loginHint: string | undefined;

    if (mailboxId !== undefined) {
      const mailbox = await this.getOwnMailbox(actor, mailboxId);
      loginHint = mailbox.emailAddress;
    }

    const state = randomBytes(32).toString('base64url');
    const verifier = randomBytes(48).toString('base64url');
    const nonce = nonceForVerifier(verifier);
    const challenge = createHash('sha256').update(verifier).digest('base64url');

    await this.prisma.oAuthState.create({
      data: {
        organizationId: actor.organizationId,
        userId: actor.id,
        stateHash: sha256(state),
        pkceVerifierEncrypted: this.secrets.encrypt(verifier),
        nonceHash: sha256(nonce),
        scopeSet: this.config.scopes,
        mailboxConnectionId: mailboxId ?? null,
        expiresAt: new Date(Date.now() + stateLifetimeMs),
      },
    });
    await this.audit.record({
      organizationId: actor.organizationId,
      userId: actor.id,
      mailboxConnectionId: mailboxId,
      action: 'mailbox.connect.started',
      status: 'success',
    });

    const authorizationUrl = await this.microsoft.buildAuthUrl({
      state,
      nonce,
      codeChallenge: challenge,
      scopes: this.config.scopes,
      loginHint,
    });

    return { authorizationUrl };
  }

  /**
   * Finishes a sign-in. Trust comes from the stored state, not from a login cookie (this is a browser
   * redirect). Always answers with an address on our own website: `?mailbox=connected`, or `?mailbox_error=<code>`.
   */
  async completeMicrosoftConnect(query: CallbackQuery): Promise<string> {
    const back = (params: Record<string, string>) =>
      `${this.config.frontendUrl}/settings?tab=mailboxes&${new URLSearchParams(params).toString()}`;
    const fail = (code: MicrosoftConnectError) => back({ mailbox_error: code });

    if (!this.config.enabled) return fail(MicrosoftConnectError.NotConfigured);

    if (!query.state || query.state.length > 200) {
      return fail(MicrosoftConnectError.InvalidRequest);
    }

    // Single use: only the request that flips used_at from null gets the row.
    const claimed = await this.prisma.oAuthState.updateMany({
      where: {
        stateHash: sha256(query.state),
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
      data: { usedAt: new Date() },
    });

    if (claimed.count !== 1) return fail(MicrosoftConnectError.InvalidRequest);

    const stored = await this.prisma.oAuthState.findUniqueOrThrow({
      where: { stateHash: sha256(query.state) },
    });
    const actorId = Number(stored.userId);
    const organizationId = Number(stored.organizationId);
    const record = (
      status: 'success' | 'failure',
      action: string,
      metadata: Record<string, string> = {},
    ) =>
      this.audit.record({
        organizationId,
        userId: actorId,
        mailboxConnectionId: stored.mailboxConnectionId,
        action,
        status,
        metadata,
      });

    if (query.error) {
      const code = classifyMicrosoftError(query.error, query.error_description);
      this.logger.warn(
        `Microsoft sign-in returned an error: ${describeMicrosoftFailure({ errorCode: query.error, message: query.error_description }).name} ${
          query.error_description?.match(/AADSTS\d+/)?.[0] ?? 'no AADSTS code'
        } -> ${code}`,
      );
      await record('failure', 'mailbox.connect.failed', { reason: code });

      return fail(code);
    }

    if (!query.code || query.code.length > 4000) {
      return fail(MicrosoftConnectError.InvalidRequest);
    }

    // The person may have lost their role or membership while signing in at Microsoft.
    const member = await this.prisma.organizationMember.findFirst({
      where: {
        organizationId: stored.organizationId,
        userId: stored.userId,
        status: 'active',
        isDeleted: false,
      },
      select: { role: true },
    });

    if (
      !member ||
      !(canManageContent as readonly string[]).includes(member.role)
    ) {
      await record('failure', 'mailbox.connect.failed', {
        reason: 'not_allowed',
      });

      return fail(MicrosoftConnectError.InvalidRequest);
    }

    let tokens;

    try {
      const codeVerifier = this.secrets.decrypt(stored.pkceVerifierEncrypted);
      tokens = await this.microsoft.exchangeCode({
        code: query.code,
        codeVerifier,
        nonce: nonceForVerifier(codeVerifier),
        scopes: stored.scopeSet,
      });
    } catch (error) {
      const failure = describeMicrosoftFailure(error);
      const { error: name, description } = failureClassifierText(error);
      const code = classifyMicrosoftError(name, description);
      this.logger.warn(
        `Microsoft code exchange failed: ${failure.name} ${failure.aadstsCode ?? 'no AADSTS code'} -> ${code}`,
      );
      await record('failure', 'mailbox.connect.failed', { reason: code });

      return fail(code);
    }

    const invalid =
      !tokens.tenantId ||
      !tokens.accountId ||
      !tokens.email.includes('@') ||
      tokens.audience !== this.config.clientId ||
      !tokens.nonce ||
      sha256(tokens.nonce) !== stored.nonceHash;

    if (invalid) {
      await record('failure', 'mailbox.connect.failed', {
        reason: 'claims_invalid',
      });

      return fail(MicrosoftConnectError.SignInFailed);
    }

    const accountKind =
      tokens.tenantId === personalAccountTenantId ? 'personal' : 'work';

    if (accountKind === 'personal' && !this.config.allowPersonalAccounts) {
      await record('failure', 'mailbox.connect.failed', {
        reason: 'personal_not_allowed',
      });

      return fail(MicrosoftConnectError.UnsupportedAccount);
    }

    const saved = await this.saveConnection(
      { actorId, organizationId },
      stored.mailboxConnectionId,
      tokens,
      accountKind,
    );

    if (saved === 'wrong_account') {
      await record('failure', 'mailbox.connect.failed', {
        reason: 'different_account',
      });

      return fail(MicrosoftConnectError.InvalidRequest);
    }

    await this.audit.record({
      organizationId,
      userId: actorId,
      mailboxConnectionId: saved.id,
      action: 'mailbox.connected',
      status: 'success',
      metadata: { accountKind },
    });

    return back({ mailbox: 'connected' });
  }

  async updateSync(
    actor: AuthenticatedUser,
    mailboxId: number,
    dto: UpdateSyncDto,
  ): Promise<MailboxResponseDto> {
    const mailbox = await this.getOwnMailbox(actor, mailboxId);

    if (dto.enabled && mailbox.status !== 'connected') {
      throw new BadRequestException(
        'Reconnect this mailbox before turning sync on',
      );
    }

    const startDate = dto.enabled
      ? dto.startDate
        ? new Date(dto.startDate)
        : (mailbox.syncStartDate ??
          new Date(Date.now() - defaultSyncWindowDays * 86_400_000))
      : mailbox.syncStartDate;

    if (startDate && startDate.getTime() > Date.now()) {
      throw new BadRequestException('The start date cannot be in the future');
    }

    const updated = await this.prisma.runAs(actor.id, (tx) =>
      tx.mailboxConnection.update({
        where: { id: mailbox.id },
        data: { syncEnabled: dto.enabled, syncStartDate: startDate },
      }),
    );
    await this.audit.record({
      organizationId: actor.organizationId,
      userId: actor.id,
      mailboxConnectionId: mailbox.id,
      action: dto.enabled ? 'mailbox.sync.enabled' : 'mailbox.sync.disabled',
      status: 'success',
    });

    if (dto.enabled) {
      const payload = {
        organizationId: actor.organizationId,
        mailboxId: Number(mailbox.id),
      };
      const options = { organizationId: actor.organizationId };

      await this.jobs.enqueue('mail.sync', payload, {
        ...options,
        dedupeKey: `sync:${mailbox.id}`,
      });
      await this.jobs.enqueue('mail.subscription.ensure', payload, {
        ...options,
        dedupeKey: `subscribe:${mailbox.id}`,
      });
    } else {
      await this.subscriptions.removeAll(mailbox.organizationId, mailbox.id);
    }

    return this.toDto(updated, actor);
  }

  /**
   * Forgets the tokens and stops everything for this mailbox: Microsoft notifications, automations and (by
   * default) the copies of mail and AI results CampTam made. `deleteData: false` keeps those copies.
   */
  async disconnect(
    actor: AuthenticatedUser,
    mailboxId: number,
    deleteData = true,
  ): Promise<void> {
    const mailbox = await this.getOwnMailbox(actor, mailboxId);

    // Needs the token, so before it is deleted. Best effort: Microsoft expires it anyway.
    await this.subscriptions.removeAll(mailbox.organizationId, mailbox.id);

    await this.prisma.$transaction(async (tx) => {
      await tx.mailboxCredential.deleteMany({
        where: {
          organizationId: mailbox.organizationId,
          mailboxConnectionId: mailbox.id,
        },
      });
      await tx.$executeRaw`SELECT set_config('app.current_user_id', ${String(actor.id)}, true)`;
      await tx.mailboxConnection.update({
        where: { id: mailbox.id },
        data: { status: 'disconnected', syncEnabled: false },
      });
    });
    this.access.forget(mailbox.id);
    await this.prisma.mailAutomation.updateMany({
      where: {
        organizationId: mailbox.organizationId,
        mailboxConnectionId: mailbox.id,
        enabled: true,
      },
      data: { enabled: false, nextRunAt: null },
    });

    if (deleteData) {
      await this.mailData.purgeMailbox(mailbox.organizationId, mailbox.id);
    }

    await this.audit.record({
      organizationId: actor.organizationId,
      userId: actor.id,
      mailboxConnectionId: mailbox.id,
      action: 'mailbox.disconnected',
      status: 'success',
    });
  }

  private async saveConnection(
    who: { actorId: number; organizationId: number },
    reconnectId: bigint | null,
    tokens: {
      tenantId: string;
      accountId: string;
      email: string;
      displayName: string | null;
      grantedScopes: string[];
      tokenCache: string;
    },
    accountKind: 'work' | 'personal',
  ): Promise<{ id: bigint } | 'wrong_account'> {
    return this.prisma.runAs(who.actorId, async (tx) => {
      const existing = await tx.mailboxConnection.findFirst({
        where: {
          organizationId: who.organizationId,
          provider: 'microsoft',
          providerTenantId: tokens.tenantId,
          providerAccountId: tokens.accountId,
          isDeleted: false,
        },
      });

      if (existing && Number(existing.userId) !== who.actorId) {
        return 'wrong_account' as const;
      }

      if (reconnectId !== null && existing?.id !== reconnectId) {
        return 'wrong_account' as const;
      }

      const data = {
        accountKind,
        emailAddress: tokens.email.toLowerCase(),
        displayName: tokens.displayName,
        status: 'connected',
        grantedScopes: tokens.grantedScopes,
        lastErrorCode: null,
      };
      const connection = existing
        ? await tx.mailboxConnection.update({
            where: { id: existing.id },
            data: { ...data, connectedAt: new Date() },
          })
        : await tx.mailboxConnection.create({
            data: {
              ...data,
              organizationId: BigInt(who.organizationId),
              userId: BigInt(who.actorId),
              provider: 'microsoft',
              providerTenantId: tokens.tenantId,
              providerAccountId: tokens.accountId,
            },
          });
      const encrypted = {
        tokenCacheEncrypted: this.secrets.encrypt(tokens.tokenCache),
        encryptionKeyId: this.secrets.keyId,
        refreshedAt: new Date(),
        refreshFailureCount: 0,
      };

      await tx.mailboxCredential.upsert({
        where: { mailboxConnectionId: connection.id },
        create: {
          ...encrypted,
          organizationId: connection.organizationId,
          mailboxConnectionId: connection.id,
        },
        update: { ...encrypted, modifiedDate: new Date() },
      });

      return { id: connection.id };
    });
  }

  /** A mailbox of this organization that belongs to the signed-in user. Anyone else's looks like "not found". */
  async getOwnMailbox(
    actor: AuthenticatedUser,
    mailboxId: number,
  ): Promise<MailboxConnection> {
    const mailbox = await this.prisma.mailboxConnection.findFirst({
      where: {
        id: mailboxId,
        organizationId: actor.organizationId,
        userId: actor.id,
        isDeleted: false,
      },
    });

    if (!mailbox) throw new NotFoundException('Mailbox not found');

    return mailbox;
  }

  private assertEnabled() {
    if (!this.config.enabled) {
      throw new ServiceUnavailableException(
        'Microsoft mailboxes are not set up on this server yet',
      );
    }
  }

  private assertCanConnect(actor: AuthenticatedUser) {
    if (!(canManageContent as readonly string[]).includes(actor.role)) {
      throw new ForbiddenException();
    }
  }

  private toDto(
    row: MailboxConnection,
    actor: AuthenticatedUser,
  ): MailboxResponseDto {
    const isOwner = Number(row.userId) === actor.id;

    return {
      id: Number(row.id),
      uniqueCode: row.uniqueCode,
      provider: row.provider,
      accountKind: row.accountKind,
      emailAddress: row.emailAddress,
      displayName: row.displayName,
      status: row.status,
      grantedScopes: row.grantedScopes,
      connectedAt: row.connectedAt.toISOString(),
      syncEnabled: row.syncEnabled,
      syncStartDate: row.syncStartDate?.toISOString() ?? null,
      lastSyncAt: row.lastSyncAt?.toISOString() ?? null,
      isOwner,
    };
  }
}
