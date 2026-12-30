import { Injectable, NotFoundException } from '@nestjs/common';
import { toSkipTake } from '../../common/dto/pagination-query.dto';
import type { PaginatedResponse } from '../../common/dto/paginated-response';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-request';
import { toNumber } from '../../common/utils/ids';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService, type Tx } from '../../prisma/prisma.service';
import type { CreateTemplateDto } from './dto/create-template.dto';
import type { ListTemplatesQueryDto } from './dto/list-templates-query.dto';
import type {
  TemplateResponseDto,
  TemplateSummaryDto,
} from './dto/template-response.dto';
import type { UpdateTemplateDto } from './dto/update-template.dto';

const summarySelect = {
  id: true,
  uniqueCode: true,
  templateName: true,
  subject: true,
  category: true,
  status: true,
  createdDate: true,
  modifiedDate: true,
} as const satisfies Prisma.EmailTemplateSelect;

const detailSelect = {
  ...summarySelect,
  htmlContent: true,
  plainTextContent: true,
  _count: {
    select: { emailTemplateVersions: { where: { isDeleted: false } } },
  },
} as const satisfies Prisma.EmailTemplateSelect;

type SummaryRow = Prisma.EmailTemplateGetPayload<{
  select: typeof summarySelect;
}>;
type DetailRow = Prisma.EmailTemplateGetPayload<{
  select: typeof detailSelect;
}>;

function toSummary(row: SummaryRow): TemplateSummaryDto {
  const { createdDate, modifiedDate, ...rest } = row;

  return {
    ...rest,
    id: toNumber(row.id),
    createdAt: createdDate,
    updatedAt: modifiedDate,
  };
}

function toDetail(row: DetailRow): TemplateResponseDto {
  const { htmlContent, plainTextContent, _count, ...summary } = row;

  return {
    ...toSummary(summary),
    htmlContent,
    plainTextContent,
    versionCount: _count.emailTemplateVersions,
  };
}

@Injectable()
export class TemplatesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    actor: AuthenticatedUser,
    query: ListTemplatesQueryDto,
  ): Promise<PaginatedResponse<TemplateSummaryDto>> {
    const where: Prisma.EmailTemplateWhereInput = {
      organizationId: actor.organizationId,
      isDeleted: false,
      status: query.status,
      category: query.category,
      ...(query.q && {
        OR: [
          { templateName: { contains: query.q, mode: 'insensitive' } },
          { subject: { contains: query.q, mode: 'insensitive' } },
        ],
      }),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.emailTemplate.findMany({
        where,
        select: summarySelect,
        orderBy: [{ [query.sort]: query.order }, { id: query.order }],
        ...toSkipTake(query),
      }),
      this.prisma.emailTemplate.count({ where }),
    ]);

    return {
      items: items.map(toSummary),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async get(
    actor: AuthenticatedUser,
    id: number,
  ): Promise<TemplateResponseDto> {
    return toDetail(await this.find(this.prisma, actor, id));
  }

  create(
    actor: AuthenticatedUser,
    dto: CreateTemplateDto,
  ): Promise<TemplateResponseDto> {
    return this.prisma.runAs(actor.id, async (tx) => {
      const created = await tx.emailTemplate.create({
        data: { ...dto, organizationId: actor.organizationId },
        select: { id: true },
      });

      return toDetail(await this.find(tx, actor, created.id));
    });
  }

  update(
    actor: AuthenticatedUser,
    id: number,
    dto: UpdateTemplateDto,
  ): Promise<TemplateResponseDto> {
    const { changeDescription, ...data } = dto;

    return this.prisma.runAs(actor.id, async (tx) => {
      await this.find(tx, actor, id);

      // The database snapshots a new version whenever the subject or body changes (a trigger); this
      // is the note it stores with that version.
      await tx.$executeRaw`SELECT set_config('app.change_description', ${changeDescription ?? ''}, true)`;
      await tx.emailTemplate.update({
        where: { id },
        data,
        select: { id: true },
      });

      return toDetail(await this.find(tx, actor, id));
    });
  }

  /** Soft delete: campaigns that already used the template keep working. */
  async remove(actor: AuthenticatedUser, id: number): Promise<void> {
    await this.prisma.runAs(actor.id, async (tx) => {
      const { count } = await tx.emailTemplate.updateMany({
        where: { id, organizationId: actor.organizationId, isDeleted: false },
        data: { isDeleted: true },
      });

      if (count === 0) {
        throw new NotFoundException('Template not found');
      }
    });
  }

  private async find(
    db: Pick<Tx, 'emailTemplate'>,
    actor: AuthenticatedUser,
    id: number | bigint,
  ) {
    const template = await db.emailTemplate.findFirst({
      where: { id, organizationId: actor.organizationId, isDeleted: false },
      select: detailSelect,
    });

    if (!template) {
      throw new NotFoundException('Template not found');
    }

    return template;
  }
}
