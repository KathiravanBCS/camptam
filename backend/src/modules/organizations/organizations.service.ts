import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OrganizationRole } from '../../common/constants/organization-roles';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-request';
import { toNumber } from '../../common/utils/ids';
import { withConflictMapping } from '../../common/utils/prisma-errors';
import { PrismaService, type Tx } from '../../prisma/prisma.service';
import type {
  AddMemberDto,
  MemberDto,
  OrganizationDto,
  UpdateMemberDto,
  UpdateOrganizationDto,
} from './dto/organization.dto';

const organizationSelect = {
  id: true,
  uniqueCode: true,
  name: true,
  slug: true,
  industry: true,
  website: true,
  country: true,
  timezone: true,
  status: true,
} as const;

const memberSelect = {
  id: true,
  uniqueCode: true,
  userId: true,
  role: true,
  status: true,
  joinedAt: true,
  user: { select: { email: true, firstName: true, lastName: true } },
} as const;

type MemberRow = {
  id: bigint;
  uniqueCode: string;
  userId: bigint;
  role: string;
  status: string;
  joinedAt: Date | null;
  user: { email: string; firstName: string; lastName: string | null };
};

const duplicateMemberMessage =
  'This user is already a member of the organization';

function toMemberDto(row: MemberRow): MemberDto {
  return {
    id: toNumber(row.id),
    uniqueCode: row.uniqueCode,
    userId: toNumber(row.userId),
    email: row.user.email,
    firstName: row.user.firstName,
    lastName: row.user.lastName,
    role: row.role,
    status: row.status,
    joinedAt: row.joinedAt,
  };
}

@Injectable()
export class OrganizationsService {
  constructor(private readonly prisma: PrismaService) {}

  async getCurrent(actor: AuthenticatedUser): Promise<OrganizationDto> {
    const org = await this.prisma.organization.findFirst({
      where: { id: actor.organizationId, isDeleted: false },
      select: organizationSelect,
    });

    if (!org) {
      throw new NotFoundException('Organization not found');
    }

    return { ...org, id: toNumber(org.id) };
  }

  async updateCurrent(
    actor: AuthenticatedUser,
    dto: UpdateOrganizationDto,
  ): Promise<OrganizationDto> {
    const org = await this.prisma.runAs(actor.id, (tx) =>
      tx.organization.update({
        where: { id: actor.organizationId },
        data: dto,
        select: organizationSelect,
      }),
    );

    return { ...org, id: toNumber(org.id) };
  }

  async listMembers(actor: AuthenticatedUser): Promise<MemberDto[]> {
    const rows = await this.prisma.organizationMember.findMany({
      where: {
        organizationId: actor.organizationId,
        isDeleted: false,
        status: { not: 'removed' },
      },
      select: memberSelect,
      orderBy: { id: 'asc' },
    });

    return rows.map(toMemberDto);
  }

  async addMember(
    actor: AuthenticatedUser,
    dto: AddMemberDto,
  ): Promise<MemberDto> {
    this.assertMayGrant(actor, dto.role);

    const user = await this.prisma.user.findFirst({
      where: {
        email: { equals: dto.email, mode: 'insensitive' },
        isDeleted: false,
        accountStatus: 'active',
      },
      select: { id: true },
    });

    if (!user) {
      throw new NotFoundException('No active account uses this email address');
    }

    const row = await withConflictMapping(
      () =>
        this.prisma.runAs(actor.id, async (tx) => {
          const existing = await tx.organizationMember.findFirst({
            where: {
              organizationId: actor.organizationId,
              userId: user.id,
              isDeleted: false,
            },
            select: { id: true },
          });

          if (existing) {
            throw new ConflictException(duplicateMemberMessage);
          }

          return tx.organizationMember.create({
            data: {
              organizationId: actor.organizationId,
              userId: user.id,
              role: dto.role,
              status: 'active',
              joinedAt: new Date(),
            },
            select: memberSelect,
          });
        }),
      duplicateMemberMessage,
    );

    return toMemberDto(row);
  }

  async updateMember(
    actor: AuthenticatedUser,
    memberId: number,
    dto: UpdateMemberDto,
  ): Promise<MemberDto> {
    if (dto.role) this.assertMayGrant(actor, dto.role);

    const row = await this.prisma.runAs(actor.id, async (tx) => {
      const member = await this.findMember(tx, actor, memberId);

      this.assertMayTouch(actor, member.role);

      const losesOwnership =
        member.role === OrganizationRole.Owner &&
        ((dto.role && dto.role !== OrganizationRole.Owner) ||
          dto.status === 'suspended');

      if (losesOwnership) await this.assertNotLastOwner(tx, actor, memberId);

      return tx.organizationMember.update({
        where: { id: memberId },
        data: { role: dto.role, status: dto.status },
        select: memberSelect,
      });
    });

    return toMemberDto(row);
  }

  async removeMember(
    actor: AuthenticatedUser,
    memberId: number,
  ): Promise<void> {
    await this.prisma.runAs(actor.id, async (tx) => {
      const member = await this.findMember(tx, actor, memberId);

      this.assertMayTouch(actor, member.role);

      if (member.role === OrganizationRole.Owner) {
        await this.assertNotLastOwner(tx, actor, memberId);
      }

      // Soft delete: the row stays for history; the partial unique index frees the slot for a re-join.
      await tx.organizationMember.update({
        where: { id: memberId },
        data: { status: 'removed', isDeleted: true },
        select: { id: true },
      });
    });
  }

  private async findMember(tx: Tx, actor: AuthenticatedUser, memberId: number) {
    // Always scoped to the actor's organization: another tenant's member id is simply "not found".
    const member = await tx.organizationMember.findFirst({
      where: {
        id: memberId,
        organizationId: actor.organizationId,
        isDeleted: false,
      },
      select: { id: true, role: true },
    });

    if (!member) {
      throw new NotFoundException('Member not found');
    }

    return member;
  }

  /** Only an owner can create or change owners. */
  private assertMayGrant(actor: AuthenticatedUser, role: string): void {
    if (
      role === OrganizationRole.Owner &&
      actor.role !== OrganizationRole.Owner
    ) {
      throw new ForbiddenException('Only an owner can assign the owner role');
    }
  }

  /** An admin cannot change or remove an owner. */
  private assertMayTouch(actor: AuthenticatedUser, targetRole: string): void {
    if (
      targetRole === OrganizationRole.Owner &&
      actor.role !== OrganizationRole.Owner
    ) {
      throw new ForbiddenException('Only an owner can change an owner');
    }
  }

  private async assertNotLastOwner(
    tx: Tx,
    actor: AuthenticatedUser,
    memberId: number,
  ): Promise<void> {
    const others = await tx.organizationMember.count({
      where: {
        organizationId: actor.organizationId,
        role: OrganizationRole.Owner,
        status: 'active',
        isDeleted: false,
        id: { not: memberId },
      },
    });

    if (others === 0) {
      throw new BadRequestException(
        'An organization needs at least one active owner',
      );
    }
  }
}
