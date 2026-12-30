import { Injectable, NotFoundException } from '@nestjs/common';
import { toSkipTake } from '../../common/dto/pagination-query.dto';
import type { PaginatedResponse } from '../../common/dto/paginated-response';
import { withConflictMapping } from '../../common/utils/prisma-errors';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { ContactResponseDto } from './dto/contact-response.dto';
import type { CreateContactDto } from './dto/create-contact.dto';
import type { ListContactsQueryDto } from './dto/list-contacts-query.dto';
import type { UpdateContactDto } from './dto/update-contact.dto';

const contactSelect = {
  id: true,
  email: true,
  name: true,
  phone: true,
  city: true,
  language: true,
  status: true,
  tags: true,
  createdAt: true,
  updatedAt: true,
} as const satisfies Prisma.ContactSelect;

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

@Injectable()
export class ContactsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    ownerId: number,
    query: ListContactsQueryDto,
  ): Promise<PaginatedResponse<ContactResponseDto>> {
    const where: Prisma.ContactWhereInput = {
      ownerId,
      status: query.status,
      ...(query.q && {
        OR: [
          { email: { contains: query.q, mode: 'insensitive' } },
          { name: { contains: query.q, mode: 'insensitive' } },
          { city: { contains: query.q, mode: 'insensitive' } },
          { phone: { contains: query.q } },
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

    return { items, total, page: query.page, pageSize: query.pageSize };
  }

  async get(ownerId: number, id: number): Promise<ContactResponseDto> {
    const contact = await this.prisma.contact.findFirst({
      where: { id, ownerId },
      select: contactSelect,
    });

    if (!contact) {
      throw new NotFoundException('Contact not found');
    }

    return contact;
  }

  create(ownerId: number, dto: CreateContactDto): Promise<ContactResponseDto> {
    return withConflictMapping(
      () =>
        this.prisma.contact.create({
          data: { ...dto, tags: normalizeTags(dto.tags), ownerId },
          select: contactSelect,
        }),
      duplicateEmailMessage,
    );
  }

  async update(
    ownerId: number,
    id: number,
    dto: UpdateContactDto,
  ): Promise<ContactResponseDto> {
    await this.get(ownerId, id);

    return withConflictMapping(
      () =>
        this.prisma.contact.update({
          where: { id },
          data: { ...dto, tags: normalizeTags(dto.tags) },
          select: contactSelect,
        }),
      duplicateEmailMessage,
    );
  }

  async remove(ownerId: number, id: number): Promise<void> {
    const { count } = await this.prisma.contact.deleteMany({
      where: { id, ownerId },
    });

    if (count === 0) {
      throw new NotFoundException('Contact not found');
    }
  }
}
