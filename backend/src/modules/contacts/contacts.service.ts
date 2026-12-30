import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { toSkipTake } from '../../common/dto/pagination-query.dto';
import type { PaginatedResponse } from '../../common/dto/paginated-response';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-request';
import { toNumber } from '../../common/utils/ids';
import { withConflictMapping } from '../../common/utils/prisma-errors';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService, type Tx } from '../../prisma/prisma.service';
import type { ContactResponseDto } from './dto/contact-response.dto';
import type { CreateContactDto } from './dto/create-contact.dto';
import type { ListContactsQueryDto } from './dto/list-contacts-query.dto';
import type { UpdateContactDto } from './dto/update-contact.dto';

const contactSelect = {
  id: true,
  uniqueCode: true,
  email: true,
  firstName: true,
  lastName: true,
  phoneNumber: true,
  companyName: true,
  jobTitle: true,
  country: true,
  contactStatus: true,
  customFields: true,
  createdDate: true,
  modifiedDate: true,
  contactTagMappings: {
    where: { isDeleted: false, contactTag: { isDeleted: false } },
    select: { contactTag: { select: { tagName: true } } },
  },
} as const satisfies Prisma.ContactSelect;

type ContactRow = Prisma.ContactGetPayload<{ select: typeof contactSelect }>;

const duplicateEmailMessage =
  'A contact with this email address already exists';

/** Removes blanks and repeats, keeping the first spelling of each tag. */
function normalizeTags(tags: string[] | undefined): string[] | undefined {
  if (!tags) return undefined;

  const seen = new Set<string>();
  const result: string[] = [];

  for (const tag of tags.map((value) => value.trim()).filter(Boolean)) {
    const key = tag.toLowerCase();

    if (!seen.has(key)) {
      seen.add(key);
      result.push(tag);
    }
  }

  return result;
}

function toDto(row: ContactRow): ContactResponseDto {
  const { contactTagMappings, createdDate, modifiedDate, ...rest } = row;

  return {
    ...rest,
    id: toNumber(row.id),
    tags: contactTagMappings
      .map((m) => m.contactTag.tagName)
      .sort((a, b) => a.localeCompare(b)),
    createdAt: createdDate,
    updatedAt: modifiedDate,
  };
}

@Injectable()
export class ContactsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    actor: AuthenticatedUser,
    query: ListContactsQueryDto,
  ): Promise<PaginatedResponse<ContactResponseDto>> {
    // organizationId comes from the signed-in user, never from the request: tenant isolation.
    const where: Prisma.ContactWhereInput = {
      organizationId: actor.organizationId,
      isDeleted: false,
      contactStatus: query.contactStatus,
      ...(query.q && {
        OR: [
          { email: { contains: query.q, mode: 'insensitive' } },
          { firstName: { contains: query.q, mode: 'insensitive' } },
          { lastName: { contains: query.q, mode: 'insensitive' } },
          { companyName: { contains: query.q, mode: 'insensitive' } },
          { phoneNumber: { contains: query.q } },
        ],
      }),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.contact.findMany({
        where,
        select: contactSelect,
        // The id breaks ties so paging is stable when many rows share a value.
        orderBy: [{ [query.sort]: query.order }, { id: query.order }],
        ...toSkipTake(query),
      }),
      this.prisma.contact.count({ where }),
    ]);

    return {
      items: items.map(toDto),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async get(actor: AuthenticatedUser, id: number): Promise<ContactResponseDto> {
    const contact = await this.prisma.contact.findFirst({
      where: { id, organizationId: actor.organizationId, isDeleted: false },
      select: contactSelect,
    });

    if (!contact) {
      throw new NotFoundException('Contact not found');
    }

    return toDto(contact);
  }

  create(
    actor: AuthenticatedUser,
    dto: CreateContactDto,
  ): Promise<ContactResponseDto> {
    const { tags, customFields, email, ...rest } = dto;

    return withConflictMapping(
      () =>
        this.prisma.runAs(actor.id, async (tx) => {
          await this.assertEmailFree(tx, actor, email);

          const created = await tx.contact.create({
            data: {
              ...rest,
              email: email.toLowerCase(),
              customFields: (customFields ?? {}) as Prisma.InputJsonObject,
              organizationId: actor.organizationId,
            },
            select: { id: true },
          });

          await this.syncTags(tx, actor, created.id, normalizeTags(tags));

          return toDto(await this.reload(tx, actor, created.id));
        }),
      duplicateEmailMessage,
    );
  }

  update(
    actor: AuthenticatedUser,
    id: number,
    dto: UpdateContactDto,
  ): Promise<ContactResponseDto> {
    const { tags, customFields, email, ...rest } = dto;

    return withConflictMapping(
      () =>
        this.prisma.runAs(actor.id, async (tx) => {
          await this.reload(tx, actor, id);

          if (email) await this.assertEmailFree(tx, actor, email, id);

          await tx.contact.update({
            where: { id },
            data: {
              ...rest,
              email: email?.toLowerCase(),
              customFields: customFields as Prisma.InputJsonObject | undefined,
            },
            select: { id: true },
          });

          await this.syncTags(tx, actor, id, normalizeTags(tags));

          return toDto(await this.reload(tx, actor, id));
        }),
      duplicateEmailMessage,
    );
  }

  /** Soft delete: the row, its consent history and its campaign history are kept. */
  async remove(actor: AuthenticatedUser, id: number): Promise<void> {
    await this.prisma.runAs(actor.id, async (tx) => {
      const { count } = await tx.contact.updateMany({
        where: { id, organizationId: actor.organizationId, isDeleted: false },
        data: { isDeleted: true },
      });

      if (count === 0) {
        throw new NotFoundException('Contact not found');
      }
    });
  }

  private async reload(tx: Tx, actor: AuthenticatedUser, id: number | bigint) {
    const contact = await tx.contact.findFirst({
      where: { id, organizationId: actor.organizationId, isDeleted: false },
      select: contactSelect,
    });

    if (!contact) {
      throw new NotFoundException('Contact not found');
    }

    return contact;
  }

  private async assertEmailFree(
    tx: Tx,
    actor: AuthenticatedUser,
    email: string,
    exceptId?: number,
  ) {
    const clash = await tx.contact.findFirst({
      where: {
        organizationId: actor.organizationId,
        email: { equals: email, mode: 'insensitive' },
        isDeleted: false,
        ...(exceptId && { id: { not: exceptId } }),
      },
      select: { id: true },
    });

    if (clash) {
      throw new ConflictException(duplicateEmailMessage);
    }
  }

  /** Makes the contact's tags exactly `names` (undefined = leave as is). New tags are created. */
  private async syncTags(
    tx: Tx,
    actor: AuthenticatedUser,
    contactId: bigint | number,
    names: string[] | undefined,
  ) {
    if (!names) return;

    const organizationId = actor.organizationId;
    const wanted = new Map<string, bigint>(); // lower-case name -> tag id

    for (const name of names) {
      const existing = await tx.contactTag.findFirst({
        where: {
          organizationId,
          tagName: { equals: name, mode: 'insensitive' },
          isDeleted: false,
        },
        select: { id: true },
      });
      const tag =
        existing ??
        (await tx.contactTag.create({
          data: { organizationId, tagName: name },
          select: { id: true },
        }));

      wanted.set(name.toLowerCase(), tag.id);
    }

    const current = await tx.contactTagMapping.findMany({
      where: { organizationId, contactId, isDeleted: false },
      select: { id: true, tagId: true },
    });
    const wantedIds = new Set(wanted.values());
    const currentIds = new Set(current.map((m) => m.tagId));

    const removed = current
      .filter((m) => !wantedIds.has(m.tagId))
      .map((m) => m.id);

    if (removed.length) {
      await tx.contactTagMapping.updateMany({
        where: { id: { in: removed } },
        data: { isDeleted: true },
      });
    }

    for (const tagId of wantedIds) {
      if (!currentIds.has(tagId)) {
        await tx.contactTagMapping.create({
          data: { organizationId, contactId, tagId },
        });
      }
    }
  }
}
