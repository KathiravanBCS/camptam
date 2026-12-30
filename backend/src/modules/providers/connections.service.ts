import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-request';
import { toNumber } from '../../common/utils/ids';
import { withConflictMapping } from '../../common/utils/prisma-errors';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { webhookSecretHeader } from '../email/brevo.adapter';
import { emailConfig } from '../email/email.config';
import {
  ProviderError,
  type ProviderCredentials,
} from '../email/email-provider';
import { ProviderRegistry } from '../email/provider-registry';
import { SecretBoxService } from '../email/secret-box.service';
import { ConnectionCredentialsService } from './connection-credentials.service';
import type {
  ConnectionResponseDto,
  CreateConnectionDto,
  UpdateConnectionDto,
  WebhookSecretResponseDto,
} from './dto/provider-dtos';

const connectionInclude = {
  emailProvider: { select: { providerCode: true } },
} as const satisfies Prisma.OrganizationProviderConnectionInclude;

type Row = Prisma.OrganizationProviderConnectionGetPayload<{
  include: typeof connectionInclude;
}>;

/** Brevo blocks calls from addresses that are not on its authorised IP list, with a 401 like a bad key. */
const ipBlockHint =
  ' Brevo only accepts calls from authorised IP addresses: add this server’s address, or turn IP blocking off, at https://app.brevo.com/security/authorised_ips.';

const logger = new Logger('ProviderConnection');

/** Turns a failed provider call into a message the user can act on, with the provider's own reason. */
function rejection(error: unknown): never {
  if (error instanceof ProviderError) {
    // Only the status, code and the provider's message are logged, never the key.
    logger.warn(
      `Provider call failed: ${error.status} ${error.code ?? ''} ${error.message}`,
    );

    if (error.status === 401 || error.status === 403) {
      const ip = /\bip\b|authorised|authorized/i.test(error.message);

      throw new BadRequestException(
        `Brevo refused the request (${error.status}): ${error.message}.${ip ? ipBlockHint : ''}`,
      );
    }

    throw new BadRequestException(
      `The provider could not be reached or answered with an error (${error.status}): ${error.message}`,
    );
  }

  throw error;
}

@Injectable()
export class ConnectionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly secrets: SecretBoxService,
    private readonly registry: ProviderRegistry,
    private readonly credentials: ConnectionCredentialsService,
    @Inject(emailConfig.KEY)
    private readonly config: ConfigType<typeof emailConfig>,
  ) {}

  async list(actor: AuthenticatedUser): Promise<ConnectionResponseDto[]> {
    const rows = await this.prisma.organizationProviderConnection.findMany({
      where: { organizationId: actor.organizationId, isDeleted: false },
      include: connectionInclude,
      orderBy: { id: 'asc' },
    });

    return rows.map((row) => this.toDto(row));
  }

  async create(
    actor: AuthenticatedUser,
    dto: CreateConnectionDto,
  ): Promise<ConnectionResponseDto> {
    const adapter = this.registry.get(dto.providerCode);
    const provider = await this.prisma.emailProvider.findFirst({
      where: {
        providerCode: dto.providerCode,
        status: 'active',
        isDeleted: false,
      },
      select: { id: true },
    });

    if (!provider)
      throw new BadRequestException('This provider is not available');

    const credentials: ProviderCredentials = {
      apiKey: dto.apiKey,
      webhookSecret: this.secrets.randomSecret(),
    };
    const { accountName } = await adapter
      .verifyCredentials(credentials)
      .catch(rejection);
    const created = await withConflictMapping(
      () =>
        this.prisma.runAs(actor.id, async (tx) => {
          const first =
            (await tx.organizationProviderConnection.count({
              where: { organizationId: actor.organizationId, isDeleted: false },
            })) === 0;
          const makeDefault = dto.isDefault ?? first;

          if (makeDefault) await this.clearDefault(tx, actor.organizationId);

          return tx.organizationProviderConnection.create({
            data: {
              organizationId: actor.organizationId,
              providerId: provider.id,
              connectionName: dto.connectionName,
              connectionMode: 'customer_owned',
              credentialsEncrypted: this.secrets.encrypt(
                JSON.stringify(credentials),
              ),
              providerConfig: {
                accountName: accountName ?? null,
                webhookRegistered: false,
              },
              isDefault: makeDefault,
              connectionStatus: 'verified',
              verifiedAt: new Date(),
            },
            include: connectionInclude,
          });
        }),
      'A connection with this name already exists',
    );

    return this.toDto(created);
  }

  async update(
    actor: AuthenticatedUser,
    id: number,
    dto: UpdateConnectionDto,
  ): Promise<ConnectionResponseDto> {
    const current = await this.credentials.load({
      organizationId: actor.organizationId,
      id,
    });
    let encrypted: string | undefined;
    let accountName: string | null | undefined;

    if (dto.apiKey) {
      const next = { ...current.credentials, apiKey: dto.apiKey };
      const checked = await current.adapter
        .verifyCredentials(next)
        .catch(rejection);

      encrypted = this.secrets.encrypt(JSON.stringify(next));
      accountName = checked.accountName ?? null;
    }

    const row = await withConflictMapping(
      () =>
        this.prisma.runAs(actor.id, async (tx) => {
          if (dto.isDefault) await this.clearDefault(tx, actor.organizationId);

          const existing =
            await tx.organizationProviderConnection.findFirstOrThrow({
              where: { id, organizationId: actor.organizationId },
              select: { providerConfig: true },
            });

          return tx.organizationProviderConnection.update({
            where: { id },
            data: {
              connectionName: dto.connectionName,
              // `isDefault: false` is ignored: one connection stays the default until another replaces it.
              isDefault: dto.isDefault || undefined,
              ...(encrypted && {
                credentialsEncrypted: encrypted,
                connectionStatus: 'verified',
                verifiedAt: new Date(),
                providerConfig: {
                  ...(existing.providerConfig as object),
                  accountName,
                },
              }),
            },
            include: connectionInclude,
          });
        }),
      'A connection with this name already exists',
    );

    return this.toDto(row);
  }

  async remove(actor: AuthenticatedUser, id: number): Promise<void> {
    await this.credentials.load({ organizationId: actor.organizationId, id });

    const inUse = await this.prisma.campaign.count({
      where: {
        organizationId: actor.organizationId,
        providerConnectionId: id,
        isDeleted: false,
        campaignStatus: { in: ['scheduled', 'queued', 'processing', 'paused'] },
      },
    });

    if (inUse > 0) {
      throw new ConflictException(
        'Campaigns that are scheduled or sending use this connection',
      );
    }

    await this.prisma.runAs(actor.id, async (tx) => {
      await tx.emailSenderIdentity.updateMany({
        where: {
          organizationId: actor.organizationId,
          providerConnectionId: id,
          isDeleted: false,
        },
        data: { isDeleted: true, isDefault: false },
      });
      await tx.organizationProviderConnection.update({
        where: { id },
        data: { isDeleted: true, isDefault: false },
      });
    });
  }

  /** Checks the stored key again and records the result. */
  async verify(
    actor: AuthenticatedUser,
    id: number,
  ): Promise<ConnectionResponseDto> {
    const current = await this.credentials.load({
      organizationId: actor.organizationId,
      id,
    });
    let status: 'verified' | 'failed' = 'verified';
    try {
      await current.adapter.verifyCredentials(current.credentials);
    } catch (error) {
      if (!(error instanceof ProviderError)) throw error;

      status = 'failed';
    }

    const row = await this.prisma.runAs(actor.id, (tx) =>
      tx.organizationProviderConnection.update({
        where: { id },
        data: {
          connectionStatus: status,
          verifiedAt: status === 'verified' ? new Date() : undefined,
        },
        include: connectionInclude,
      }),
    );

    return this.toDto(row);
  }

  /** Asks the provider to start sending delivery events to our webhook endpoint. */
  async registerWebhook(
    actor: AuthenticatedUser,
    id: number,
  ): Promise<ConnectionResponseDto> {
    const current = await this.credentials.load({
      organizationId: actor.organizationId,
      id,
    });

    await current.adapter
      .registerWebhook(current.credentials, this.webhookUrl(current.uniqueCode))
      .catch(rejection);

    const row = await this.prisma.runAs(actor.id, async (tx) => {
      const existing = await tx.organizationProviderConnection.findFirstOrThrow(
        {
          where: { id, organizationId: actor.organizationId },
          select: { providerConfig: true },
        },
      );

      return tx.organizationProviderConnection.update({
        where: { id },
        data: {
          providerConfig: {
            ...(existing.providerConfig as object),
            webhookRegistered: true,
          },
        },
        include: connectionInclude,
      });
    });

    return this.toDto(row);
  }

  /**
   * Makes a new webhook secret and returns it once, for providers that have to be set up by hand.
   * A provider that was registered through the API must be registered again afterwards.
   */
  async rotateWebhookSecret(
    actor: AuthenticatedUser,
    id: number,
  ): Promise<WebhookSecretResponseDto> {
    const current = await this.credentials.load({
      organizationId: actor.organizationId,
      id,
    });
    const next = {
      ...current.credentials,
      webhookSecret: this.secrets.randomSecret(),
    };

    await this.prisma.runAs(actor.id, async (tx) => {
      const existing = await tx.organizationProviderConnection.findFirstOrThrow(
        {
          where: { id, organizationId: actor.organizationId },
          select: { providerConfig: true },
        },
      );

      await tx.organizationProviderConnection.update({
        where: { id },
        data: {
          credentialsEncrypted: this.secrets.encrypt(JSON.stringify(next)),
          providerConfig: {
            ...(existing.providerConfig as object),
            webhookRegistered: false,
          },
        },
      });
    });

    return {
      webhookUrl: this.webhookUrl(current.uniqueCode),
      headerName: webhookSecretHeader,
      secret: next.webhookSecret,
    };
  }

  webhookUrl(connectionCode: string): string {
    return `${this.config.publicApiUrl}/webhooks/email/${connectionCode}`;
  }

  private async clearDefault(
    tx: Prisma.TransactionClient,
    organizationId: number,
  ) {
    await tx.organizationProviderConnection.updateMany({
      where: { organizationId, isDefault: true, isDeleted: false },
      data: { isDefault: false },
    });
  }

  private toDto(row: Row): ConnectionResponseDto {
    const config = (row.providerConfig ?? {}) as {
      accountName?: string | null;
      webhookRegistered?: boolean;
    };

    return {
      id: toNumber(row.id),
      uniqueCode: row.uniqueCode,
      connectionName: row.connectionName,
      providerCode: row.emailProvider.providerCode,
      connectionStatus: row.connectionStatus,
      isDefault: row.isDefault,
      accountName: config.accountName ?? null,
      webhookRegistered: config.webhookRegistered === true,
      webhookUrl: this.webhookUrl(row.uniqueCode),
      verifiedAt: row.verifiedAt,
      createdAt: row.createdDate,
    };
  }
}
