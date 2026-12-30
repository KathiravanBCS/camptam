import { Injectable, NotFoundException } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-request';
import { toNumber } from '../../common/utils/ids';
import { trimString } from '../../common/utils/transforms';
import { withConflictMapping } from '../../common/utils/prisma-errors';
import { PrismaService } from '../../prisma/prisma.service';

export class CreateContactListDto {
  @ApiProperty({ example: 'Diwali customers', maxLength: 150 })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  listName!: string;
}

export class AddListMembersDto {
  @ApiProperty({ type: [Number] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(5000)
  @IsInt({ each: true })
  @Min(1, { each: true })
  contactIds!: number[];
}

export class ContactListDto {
  @ApiProperty() id!: number;
  @ApiProperty() uniqueCode!: string;
  @ApiProperty() listName!: string;
  @ApiProperty() memberCount!: number;
}

@Injectable()
export class ContactListsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(actor: AuthenticatedUser): Promise<ContactListDto[]> {
    const rows = await this.prisma.contactList.findMany({
      where: {
        organizationId: actor.organizationId,
        isDeleted: false,
        status: 'active',
      },
      select: {
        id: true,
        uniqueCode: true,
        listName: true,
        _count: {
          select: { contactListMembers: { where: { isDeleted: false } } },
        },
      },
      orderBy: { listName: 'asc' },
    });

    return rows.map((r) => ({
      id: toNumber(r.id),
      uniqueCode: r.uniqueCode,
      listName: r.listName,
      memberCount: r._count.contactListMembers,
    }));
  }

  create(
    actor: AuthenticatedUser,
    dto: CreateContactListDto,
  ): Promise<ContactListDto> {
    return withConflictMapping(
      () =>
        this.prisma.runAs(actor.id, async (tx) => {
          const row = await tx.contactList.create({
            data: {
              organizationId: actor.organizationId,
              listName: dto.listName,
            },
            select: { id: true, uniqueCode: true, listName: true },
          });

          return {
            id: toNumber(row.id),
            uniqueCode: row.uniqueCode,
            listName: row.listName,
            memberCount: 0,
          };
        }),
      'A list with this name already exists',
    );
  }

  /** Adds contacts of this organization to a list; contacts already on it are left alone. */
  async addMembers(
    actor: AuthenticatedUser,
    id: number,
    dto: AddListMembersDto,
  ): Promise<{ added: number }> {
    return this.prisma.runAs(actor.id, async (tx) => {
      const list = await tx.contactList.findFirst({
        where: { id, organizationId: actor.organizationId, isDeleted: false },
        select: { id: true },
      });

      if (!list) throw new NotFoundException('List not found');

      const [contacts, existing] = await Promise.all([
        tx.contact.findMany({
          where: {
            organizationId: actor.organizationId,
            isDeleted: false,
            id: { in: dto.contactIds },
          },
          select: { id: true },
        }),
        tx.contactListMember.findMany({
          where: {
            organizationId: actor.organizationId,
            contactListId: id,
            isDeleted: false,
          },
          select: { contactId: true },
        }),
      ]);
      const already = new Set(existing.map((m) => m.contactId));
      const fresh = contacts.filter((c) => !already.has(c.id));

      await tx.contactListMember.createMany({
        data: fresh.map((c) => ({
          organizationId: actor.organizationId,
          contactListId: id,
          contactId: c.id,
        })),
      });

      return { added: fresh.length };
    });
  }
}
