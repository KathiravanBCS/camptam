import {
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type {
  EmailProviderAdapter,
  ProviderCredentials,
} from '../email/email-provider';
import { ProviderRegistry } from '../email/provider-registry';
import { SecretBoxService } from '../email/secret-box.service';
import { PrismaService } from '../../prisma/prisma.service';

export interface LoadedConnection {
  id: number;
  uniqueCode: string;
  organizationId: number;
  providerCode: string;
  connectionStatus: string;
  adapter: EmailProviderAdapter;
  credentials: ProviderCredentials;
}

/** The one place that decrypts provider credentials. Nothing it returns ever leaves the server. */
@Injectable()
export class ConnectionCredentialsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly secrets: SecretBoxService,
    private readonly registry: ProviderRegistry,
  ) {}

  async load(
    where: { organizationId: number; id: number } | { uniqueCode: string },
  ): Promise<LoadedConnection> {
    const row = await this.prisma.organizationProviderConnection.findFirst({
      where: {
        ...('uniqueCode' in where
          ? { uniqueCode: where.uniqueCode }
          : { organizationId: where.organizationId, id: where.id }),
        isDeleted: false,
      },
      include: { emailProvider: { select: { providerCode: true } } },
    });

    if (!row) throw new NotFoundException('Provider connection not found');

    return this.fromRow(row);
  }

  fromRow(row: {
    id: bigint;
    uniqueCode: string;
    organizationId: bigint;
    connectionStatus: string;
    credentialsEncrypted: string | null;
    emailProvider: { providerCode: string };
  }): LoadedConnection {
    if (!row.credentialsEncrypted) {
      throw new UnprocessableEntityException(
        'This connection has no stored credentials',
      );
    }

    return {
      id: Number(row.id),
      uniqueCode: row.uniqueCode,
      organizationId: Number(row.organizationId),
      providerCode: row.emailProvider.providerCode,
      connectionStatus: row.connectionStatus,
      adapter: this.registry.get(row.emailProvider.providerCode),
      credentials: JSON.parse(
        this.secrets.decrypt(row.credentialsEncrypted),
      ) as ProviderCredentials,
    };
  }
}
