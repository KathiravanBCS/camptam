import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { toSkipTake } from '../../common/dto/pagination-query.dto';
import type { PaginatedResponse } from '../../common/dto/paginated-response';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-request';
import { toNumber } from '../../common/utils/ids';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService, type Tx } from '../../prisma/prisma.service';
import { batchSize, minScheduleLeadMs } from './campaign-rules';
import type {
  CampaignResponseDto,
  CampaignStatsDto,
  CreateCampaignDto,
  ListCampaignsQueryDto,
  ListRecipientsQueryDto,
  RecipientResponseDto,
  SendCampaignDto,
  SendResultDto,
  UpdateCampaignDto,
} from './dto/campaign-dtos';

const emptyStats = (): CampaignStatsDto => ({
  recipients: 0,
  sent: 0,
  delivered: 0,
  opened: 0,
  clicked: 0,
  bounced: 0,
  complained: 0,
  unsubscribed: 0,
  failed: 0,
  suppressed: 0,
});

type CampaignRow = Prisma.CampaignGetPayload<object>;

function toDto(row: CampaignRow, stats: CampaignStatsDto): CampaignResponseDto {
  return {
    id: toNumber(row.id),
    uniqueCode: row.uniqueCode,
    campaignName: row.campaignName,
    campaignStatus: row.campaignStatus,
    emailTemplateId:
      row.emailTemplateId === null ? null : toNumber(row.emailTemplateId),
    providerConnectionId:
      row.providerConnectionId === null
        ? null
        : toNumber(row.providerConnectionId),
    senderIdentityId:
      row.senderIdentityId === null ? null : toNumber(row.senderIdentityId),
    subject: row.subject,
    previewText: row.previewText,
    scheduledAt: row.scheduledAt,
    startedAt: row.startedAt,
    completedAt: row.completedAt,
    createdAt: row.createdDate,
    stats,
  };
}

@Injectable()
export class CampaignsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    actor: AuthenticatedUser,
    query: ListCampaignsQueryDto,
  ): Promise<PaginatedResponse<CampaignResponseDto>> {
    const where: Prisma.CampaignWhereInput = {
      organizationId: actor.organizationId,
      isDeleted: false,
      campaignStatus: query.status,
      ...(query.q && {
        campaignName: { contains: query.q, mode: 'insensitive' },
      }),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.campaign.findMany({
        where,
        orderBy: [{ [query.sort]: query.order }, { id: query.order }],
        ...toSkipTake(query),
      }),
      this.prisma.campaign.count({ where }),
    ]);
    const stats = await this.statsFor(
      actor.organizationId,
      rows.map((r) => r.id),
    );

    return {
      items: rows.map((row) => toDto(row, stats.get(row.id) ?? emptyStats())),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async get(
    actor: AuthenticatedUser,
    id: number,
  ): Promise<CampaignResponseDto> {
    const row = await this.find(this.prisma, actor, id);
    const stats = await this.statsFor(actor.organizationId, [row.id]);

    return toDto(row, stats.get(row.id) ?? emptyStats());
  }

  async create(
    actor: AuthenticatedUser,
    dto: CreateCampaignDto,
  ): Promise<CampaignResponseDto> {
    return this.prisma.runAs(actor.id, async (tx) => {
      const refs = await this.checkReferences(tx, actor, dto);
      const created = await tx.campaign.create({
        data: {
          organizationId: actor.organizationId,
          campaignName: dto.campaignName,
          subject: dto.subject,
          previewText: dto.previewText,
          ...refs,
        },
      });

      return toDto(created, emptyStats());
    });
  }

  async update(
    actor: AuthenticatedUser,
    id: number,
    dto: UpdateCampaignDto,
  ): Promise<CampaignResponseDto> {
    return this.prisma.runAs(actor.id, async (tx) => {
      const current = await this.find(tx, actor, id);

      if (current.campaignStatus !== 'draft') {
        throw new ConflictException('Only a draft campaign can be edited');
      }

      const idOrUndefined = (value: bigint | null) =>
        value === null ? undefined : toNumber(value);
      const currentConnection = idOrUndefined(current.providerConnectionId);
      // A sender belongs to one connection: switching the connection drops the old sender.
      const switched =
        dto.providerConnectionId !== undefined &&
        dto.providerConnectionId !== currentConnection;
      const refs = await this.checkReferences(tx, actor, {
        emailTemplateId:
          dto.emailTemplateId ?? idOrUndefined(current.emailTemplateId),
        providerConnectionId: dto.providerConnectionId ?? currentConnection,
        senderIdentityId:
          dto.senderIdentityId ??
          (switched ? undefined : idOrUndefined(current.senderIdentityId)),
      });
      const updated = await tx.campaign.update({
        where: { id },
        data: {
          campaignName: dto.campaignName,
          subject: dto.subject,
          previewText: dto.previewText,
          emailTemplateId: refs.emailTemplateId ?? null,
          providerConnectionId: refs.providerConnectionId ?? null,
          senderIdentityId: refs.senderIdentityId ?? null,
        },
      });

      return toDto(updated, emptyStats());
    });
  }

  async remove(actor: AuthenticatedUser, id: number): Promise<void> {
    await this.prisma.runAs(actor.id, async (tx) => {
      const current = await this.find(tx, actor, id);

      if (
        ['scheduled', 'queued', 'processing'].includes(current.campaignStatus)
      ) {
        throw new ConflictException(
          'Pause or cancel the campaign before deleting it',
        );
      }

      await tx.campaign.update({ where: { id }, data: { isDeleted: true } });
    });
  }

  /**
   * Builds the audience and starts (or schedules) the campaign. Recipients are written now, so the
   * list of who gets the email is fixed at this moment; addresses that are suppressed are recorded
   * as such instead of being dropped silently.
   */
  async send(
    actor: AuthenticatedUser,
    id: number,
    dto: SendCampaignDto,
  ): Promise<SendResultDto> {
    if ((dto.listId === undefined) === (dto.allSubscribed !== true)) {
      throw new BadRequestException('Choose either listId or allSubscribed');
    }

    if (
      dto.scheduledAt &&
      dto.scheduledAt.getTime() < Date.now() + minScheduleLeadMs
    ) {
      throw new BadRequestException(
        'scheduledAt must be at least a minute from now',
      );
    }

    return this.prisma.runAs(actor.id, async (tx) => {
      const campaign = await this.find(tx, actor, id);

      if (campaign.campaignStatus !== 'draft') {
        throw new ConflictException('Only a draft campaign can be sent');
      }

      await this.assertReady(tx, actor, campaign);

      const version = await tx.emailTemplateVersion.findFirst({
        where: {
          organizationId: actor.organizationId,
          emailTemplateId: campaign.emailTemplateId!,
          isDeleted: false,
        },
        orderBy: { versionNumber: 'desc' },
        select: { id: true },
      });

      if (!version)
        throw new ConflictException('The template has no saved content yet');

      const audience = await this.audience(tx, actor.organizationId, dto);
      const eligible = audience.filter((c) => !c.suppressed);

      if (eligible.length === 0) {
        throw new BadRequestException(
          'No subscribed contact in this audience can be emailed',
        );
      }

      for (
        let start = 0, number = 1;
        start < eligible.length;
        start += batchSize, number += 1
      ) {
        const slice = eligible.slice(start, start + batchSize);
        const batch = await tx.campaignBatch.create({
          data: {
            organizationId: actor.organizationId,
            campaignId: id,
            batchNumber: number,
            totalRecipients: slice.length,
          },
          select: { id: true },
        });

        await tx.campaignRecipient.createMany({
          data: slice.map((c) => ({
            organizationId: actor.organizationId,
            campaignId: id,
            campaignBatchId: batch.id,
            contactId: c.id,
            recipientEmail: c.email,
            recipientStatus: 'queued',
          })),
        });
      }

      const suppressed = audience.filter((c) => c.suppressed);

      if (suppressed.length > 0) {
        await tx.campaignRecipient.createMany({
          data: suppressed.map((c) => ({
            organizationId: actor.organizationId,
            campaignId: id,
            contactId: c.id,
            recipientEmail: c.email,
            recipientStatus: 'suppressed',
          })),
        });
      }

      if (dto.scheduledAt) {
        await tx.campaignSchedule.create({
          data: {
            organizationId: actor.organizationId,
            campaignId: id,
            scheduledAt: dto.scheduledAt,
          },
        });
      }

      const updated = await tx.campaign.update({
        where: { id },
        data: {
          campaignStatus: dto.scheduledAt ? 'scheduled' : 'queued',
          scheduledAt: dto.scheduledAt ?? null,
          emailTemplateVersionId: version.id,
        },
      });
      const stats = await this.statsFor(actor.organizationId, [updated.id], tx);

      return {
        campaign: toDto(updated, stats.get(updated.id) ?? emptyStats()),
        eligible: eligible.length,
        suppressed: suppressed.length,
        notSubscribed: await this.countNotSubscribed(
          tx,
          actor.organizationId,
          dto,
        ),
      };
    });
  }

  pause(actor: AuthenticatedUser, id: number) {
    return this.transition(
      actor,
      id,
      ['scheduled', 'queued', 'processing'],
      'paused',
    );
  }

  async resume(actor: AuthenticatedUser, id: number) {
    return this.prisma.runAs(actor.id, async (tx) => {
      const current = await this.find(tx, actor, id);

      if (current.campaignStatus !== 'paused') {
        throw new ConflictException('Only a paused campaign can be resumed');
      }

      const later =
        current.scheduledAt && current.scheduledAt.getTime() > Date.now();
      const updated = await tx.campaign.update({
        where: { id },
        data: { campaignStatus: later ? 'scheduled' : 'queued' },
      });

      return this.withStats(actor, updated, tx);
    });
  }

  /** Stops the campaign for good: what was not sent yet is skipped. */
  async cancel(actor: AuthenticatedUser, id: number) {
    return this.prisma.runAs(actor.id, async (tx) => {
      const current = await this.find(tx, actor, id);

      if (
        !['scheduled', 'queued', 'processing', 'paused'].includes(
          current.campaignStatus,
        )
      ) {
        throw new ConflictException('This campaign cannot be cancelled');
      }

      await tx.campaignRecipient.updateMany({
        where: {
          organizationId: actor.organizationId,
          campaignId: id,
          recipientStatus: 'queued',
        },
        data: { recipientStatus: 'skipped' },
      });
      await tx.campaignBatch.updateMany({
        where: {
          organizationId: actor.organizationId,
          campaignId: id,
          batchStatus: { in: ['pending', 'processing'] },
        },
        data: { batchStatus: 'cancelled' },
      });
      await tx.campaignSchedule.updateMany({
        where: {
          organizationId: actor.organizationId,
          campaignId: id,
          scheduleStatus: 'pending',
        },
        data: { scheduleStatus: 'cancelled' },
      });

      const updated = await tx.campaign.update({
        where: { id },
        data: { campaignStatus: 'cancelled' },
      });

      return this.withStats(actor, updated, tx);
    });
  }

  async recipients(
    actor: AuthenticatedUser,
    id: number,
    query: ListRecipientsQueryDto,
  ): Promise<PaginatedResponse<RecipientResponseDto>> {
    await this.find(this.prisma, actor, id);

    const where: Prisma.CampaignRecipientWhereInput = {
      organizationId: actor.organizationId,
      campaignId: id,
      isDeleted: false,
      recipientStatus: query.status,
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.campaignRecipient.findMany({
        where,
        orderBy: { id: query.order },
        ...toSkipTake(query),
      }),
      this.prisma.campaignRecipient.count({ where }),
    ]);

    const failures = await this.failureReasons(
      rows.filter((r) => r.recipientStatus === 'failed').map((r) => r.id),
    );

    return {
      items: rows.map((r) => ({
        id: toNumber(r.id),
        contactId: toNumber(r.contactId),
        email: r.recipientEmail,
        status: r.recipientStatus,
        sentAt: r.sentAt,
        deliveredAt: r.deliveredAt,
        openedAt: r.openedAt,
        clickedAt: r.clickedAt,
        bouncedAt: r.bouncedAt,
        failureReason: failures.get(r.id) ?? null,
      })),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  /** The provider's reason for each failed recipient, from the "failed" event the worker saved. */
  private async failureReasons(recipientIds: bigint[]) {
    const reasons = new Map<bigint, string>();

    if (recipientIds.length === 0) return reasons;

    const messages = await this.prisma.emailMessage.findMany({
      where: { campaignRecipientId: { in: recipientIds }, isDeleted: false },
      select: {
        campaignRecipientId: true,
        emailEvents: {
          where: { eventType: 'failed' },
          orderBy: { id: 'desc' },
          take: 1,
          select: { eventData: true },
        },
      },
    });

    for (const message of messages) {
      const data = message.emailEvents[0]?.eventData as {
        reason?: unknown;
      } | null;

      if (message.campaignRecipientId && typeof data?.reason === 'string') {
        reasons.set(message.campaignRecipientId, data.reason);
      }
    }

    return reasons;
  }

  private async transition(
    actor: AuthenticatedUser,
    id: number,
    from: string[],
    to: string,
  ): Promise<CampaignResponseDto> {
    return this.prisma.runAs(actor.id, async (tx) => {
      const current = await this.find(tx, actor, id);

      if (!from.includes(current.campaignStatus)) {
        throw new ConflictException(
          `A ${current.campaignStatus} campaign cannot be changed to ${to}`,
        );
      }

      const updated = await tx.campaign.update({
        where: { id },
        data: { campaignStatus: to },
      });

      return this.withStats(actor, updated, tx);
    });
  }

  private async withStats(actor: AuthenticatedUser, row: CampaignRow, tx: Tx) {
    const stats = await this.statsFor(actor.organizationId, [row.id], tx);

    return toDto(row, stats.get(row.id) ?? emptyStats());
  }

  private async find(
    db: Pick<Tx, 'campaign'>,
    actor: AuthenticatedUser,
    id: number,
  ) {
    const row = await db.campaign.findFirst({
      where: { id, organizationId: actor.organizationId, isDeleted: false },
    });

    if (!row) throw new NotFoundException('Campaign not found');

    return row;
  }

  /** The template, connection and sender must exist in this organization; the sender must belong to the connection. */
  private async checkReferences(
    tx: Tx,
    actor: AuthenticatedUser,
    refs: {
      emailTemplateId?: number;
      providerConnectionId?: number;
      senderIdentityId?: number;
    },
  ) {
    const org = actor.organizationId;

    if (refs.emailTemplateId !== undefined) {
      const template = await tx.emailTemplate.findFirst({
        where: {
          id: refs.emailTemplateId,
          organizationId: org,
          isDeleted: false,
        },
        select: { id: true },
      });

      if (!template) throw new BadRequestException('Template not found');
    }

    if (refs.providerConnectionId !== undefined) {
      const connection = await tx.organizationProviderConnection.findFirst({
        where: {
          id: refs.providerConnectionId,
          organizationId: org,
          isDeleted: false,
        },
        select: { id: true },
      });

      if (!connection)
        throw new BadRequestException('Provider connection not found');
    }

    if (refs.senderIdentityId !== undefined) {
      if (refs.providerConnectionId === undefined) {
        throw new BadRequestException(
          'Choose the provider connection of the sender too',
        );
      }

      const sender = await tx.emailSenderIdentity.findFirst({
        where: {
          id: refs.senderIdentityId,
          organizationId: org,
          providerConnectionId: refs.providerConnectionId,
          isDeleted: false,
        },
        select: { id: true },
      });

      if (!sender)
        throw new BadRequestException('Sender not found on this connection');
    }

    return {
      emailTemplateId: refs.emailTemplateId,
      providerConnectionId: refs.providerConnectionId,
      senderIdentityId: refs.senderIdentityId,
    };
  }

  private async assertReady(
    tx: Tx,
    actor: AuthenticatedUser,
    campaign: CampaignRow,
  ) {
    if (
      !campaign.subject ||
      !campaign.emailTemplateId ||
      !campaign.providerConnectionId ||
      !campaign.senderIdentityId
    ) {
      throw new BadRequestException(
        'Set the subject, template, provider connection and sender first',
      );
    }

    const connection = await tx.organizationProviderConnection.findFirstOrThrow(
      {
        where: {
          id: campaign.providerConnectionId,
          organizationId: actor.organizationId,
        },
        select: { connectionStatus: true },
      },
    );
    const sender = await tx.emailSenderIdentity.findFirstOrThrow({
      where: {
        id: campaign.senderIdentityId,
        organizationId: actor.organizationId,
      },
      select: { verificationStatus: true },
    });

    if (connection.connectionStatus !== 'verified') {
      throw new ConflictException('The provider connection is not verified');
    }

    if (sender.verificationStatus !== 'verified') {
      throw new ConflictException(
        'The sender address is not verified with the provider yet',
      );
    }
  }

  private audienceFilter(dto: SendCampaignDto) {
    return dto.listId === undefined
      ? Prisma.empty
      : Prisma.sql`AND EXISTS (SELECT 1 FROM contact_list_members m
          WHERE m.contact_id = c.id AND m.organization_id = c.organization_id
            AND m.contact_list_id = ${dto.listId} AND NOT m.is_deleted)`;
  }

  /** Subscribed contacts of the audience, each flagged when its address is suppressed. */
  private async audience(tx: Tx, organizationId: number, dto: SendCampaignDto) {
    if (dto.listId !== undefined) {
      const list = await tx.contactList.findFirst({
        where: { id: dto.listId, organizationId, isDeleted: false },
        select: { id: true },
      });

      if (!list) throw new BadRequestException('Contact list not found');
    }

    const rows = await tx.$queryRaw<
      { id: bigint; email: string; suppressed: boolean }[]
    >`
      SELECT c.id, lower(c.email) AS email,
             EXISTS (SELECT 1 FROM email_suppressions s
                     WHERE s.organization_id = c.organization_id AND lower(s.email) = lower(c.email)
                       AND NOT s.is_deleted)
             OR EXISTS (SELECT 1 FROM contact_suppressions cs
                     WHERE cs.organization_id = c.organization_id AND cs.contact_id = c.id
                       AND cs.channel = 'email' AND NOT cs.is_deleted) AS suppressed
      FROM contacts c
      WHERE c.organization_id = ${organizationId} AND NOT c.is_deleted
        AND c.contact_status = 'subscribed' ${this.audienceFilter(dto)}
      ORDER BY c.id`;
    const seen = new Set<string>();

    return rows
      .map((r) => ({ id: r.id, email: r.email, suppressed: r.suppressed }))
      .filter((r) => (seen.has(r.email) ? false : (seen.add(r.email), true)));
  }

  private async countNotSubscribed(
    tx: Tx,
    organizationId: number,
    dto: SendCampaignDto,
  ) {
    const [row] = await tx.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n FROM contacts c
      WHERE c.organization_id = ${organizationId} AND NOT c.is_deleted
        AND c.contact_status <> 'subscribed' ${this.audienceFilter(dto)}`;

    return Number(row?.n ?? 0);
  }

  /** Counts per campaign, from the recipient rows (the source of truth). */
  async statsFor(
    organizationId: number,
    campaignIds: bigint[],
    db: Pick<Tx, '$queryRaw'> = this.prisma,
  ): Promise<Map<bigint, CampaignStatsDto>> {
    const result = new Map<bigint, CampaignStatsDto>();

    if (campaignIds.length === 0) return result;

    const rows = await db.$queryRaw<
      {
        campaign_id: bigint;
        recipients: bigint;
        sent: bigint;
        delivered: bigint;
        opened: bigint;
        clicked: bigint;
        bounced: bigint;
        complained: bigint;
        unsubscribed: bigint;
        failed: bigint;
        suppressed: bigint;
      }[]
    >`
      SELECT campaign_id,
             count(*) AS recipients, count(sent_at) AS sent, count(delivered_at) AS delivered,
             count(opened_at) AS opened, count(clicked_at) AS clicked, count(bounced_at) AS bounced,
             count(*) FILTER (WHERE recipient_status = 'complained') AS complained,
             count(*) FILTER (WHERE recipient_status = 'unsubscribed') AS unsubscribed,
             count(*) FILTER (WHERE recipient_status = 'failed') AS failed,
             count(*) FILTER (WHERE recipient_status = 'suppressed') AS suppressed
      FROM campaign_recipients
      WHERE organization_id = ${organizationId} AND NOT is_deleted
        AND campaign_id IN (${Prisma.join(campaignIds)})
      GROUP BY campaign_id`;

    for (const r of rows) {
      result.set(r.campaign_id, {
        recipients: Number(r.recipients),
        sent: Number(r.sent),
        delivered: Number(r.delivered),
        opened: Number(r.opened),
        clicked: Number(r.clicked),
        bounced: Number(r.bounced),
        complained: Number(r.complained),
        unsubscribed: Number(r.unsubscribed),
        failed: Number(r.failed),
        suppressed: Number(r.suppressed),
      });
    }

    return result;
  }
}
