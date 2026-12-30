import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-request';
import { toNumber } from '../../common/utils/ids';
import { withConflictMapping } from '../../common/utils/prisma-errors';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ProviderError } from '../email/email-provider';
import { ConnectionCredentialsService } from './connection-credentials.service';
import type { CreateSenderDto, SenderResponseDto } from './dto/provider-dtos';

type Row = Prisma.EmailSenderIdentityGetPayload<object>;

function toDto(row: Row): SenderResponseDto {
  return {
    id: toNumber(row.id),
    uniqueCode: row.uniqueCode,
    connectionId: toNumber(row.providerConnectionId),
    senderName: row.senderName,
    senderEmail: row.senderEmail,
    replyToEmail: row.replyToEmail,
    domain: row.domain,
    verificationStatus: row.verificationStatus,
    isDefault: row.isDefault,
  };
}

function providerFailure(error: unknown): never {
  if (error instanceof ProviderError) {
    throw new BadRequestException(error.message);
  }

  throw error;
}

@Injectable()
export class SendersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly credentials: ConnectionCredentialsService,
  ) {}

  async list(
    actor: AuthenticatedUser,
    connectionId?: number,
  ): Promise<SenderResponseDto[]> {
    const rows = await this.prisma.emailSenderIdentity.findMany({
      where: {
        organizationId: actor.organizationId,
        isDeleted: false,
        providerConnectionId: connectionId,
      },
      orderBy: { id: 'asc' },
    });

    return rows.map(toDto);
  }

  /** Registers the sender with the provider, which emails a code to the address to prove it is theirs. */
  async create(
    actor: AuthenticatedUser,
    dto: CreateSenderDto,
  ): Promise<SenderResponseDto> {
    const connection = await this.credentials.load({
      organizationId: actor.organizationId,
      id: dto.connectionId,
    });
    const email = dto.senderEmail.toLowerCase();
    const { providerSenderId } = await connection.adapter
      .createSender(connection.credentials, { name: dto.senderName, email })
      .catch(providerFailure);

    const row = await withConflictMapping(
      () =>
        this.prisma.runAs(actor.id, async (tx) => {
          const first =
            (await tx.emailSenderIdentity.count({
              where: {
                organizationId: actor.organizationId,
                providerConnectionId: dto.connectionId,
                isDeleted: false,
              },
            })) === 0;

          return tx.emailSenderIdentity.create({
            data: {
              organizationId: actor.organizationId,
              providerConnectionId: dto.connectionId,
              senderName: dto.senderName,
              senderEmail: email,
              replyToEmail: dto.replyToEmail?.toLowerCase(),
              domain: email.split('@')[1],
              providerSenderId,
              verificationStatus: 'pending',
              isDefault: first,
            },
          });
        }),
      'This sender address is already set up on this connection',
    );

    return toDto(row);
  }

  async validate(
    actor: AuthenticatedUser,
    id: number,
    otp: string,
  ): Promise<SenderResponseDto> {
    const { sender, connection } = await this.find(actor, id);

    if (!sender.providerSenderId) {
      throw new ConflictException(
        'This sender was not registered with the provider',
      );
    }

    await connection.adapter
      .validateSender(connection.credentials, sender.providerSenderId, otp)
      .catch(providerFailure);

    return this.refresh(actor, id);
  }

  /** Asks the provider whether the sender is verified now and stores the answer. */
  async refresh(
    actor: AuthenticatedUser,
    id: number,
  ): Promise<SenderResponseDto> {
    const { sender, connection } = await this.find(actor, id);

    if (!sender.providerSenderId) return toDto(sender);

    const status = await connection.adapter
      .checkSender(connection.credentials, sender.providerSenderId)
      .catch(providerFailure);
    const row = await this.prisma.runAs(actor.id, (tx) =>
      tx.emailSenderIdentity.update({
        where: { id },
        data: { verificationStatus: status },
      }),
    );

    return toDto(row);
  }

  async remove(actor: AuthenticatedUser, id: number): Promise<void> {
    const { sender, connection } = await this.find(actor, id);
    const inUse = await this.prisma.campaign.count({
      where: {
        organizationId: actor.organizationId,
        senderIdentityId: id,
        isDeleted: false,
        campaignStatus: { in: ['scheduled', 'queued', 'processing', 'paused'] },
      },
    });

    if (inUse > 0) {
      throw new ConflictException(
        'Campaigns that are scheduled or sending use this sender',
      );
    }

    // The provider copy is removed on a best-effort basis; ours is soft-deleted either way.
    if (sender.providerSenderId) {
      await connection.adapter
        .deleteSender(connection.credentials, sender.providerSenderId)
        .catch(() => undefined);
    }

    await this.prisma.runAs(actor.id, (tx) =>
      tx.emailSenderIdentity.update({
        where: { id },
        data: { isDeleted: true, isDefault: false },
      }),
    );
  }

  private async find(actor: AuthenticatedUser, id: number) {
    const sender = await this.prisma.emailSenderIdentity.findFirst({
      where: { id, organizationId: actor.organizationId, isDeleted: false },
    });

    if (!sender) throw new NotFoundException('Sender not found');

    const connection = await this.credentials.load({
      organizationId: actor.organizationId,
      id: toNumber(sender.providerConnectionId),
    });

    return { sender, connection };
  }
}
