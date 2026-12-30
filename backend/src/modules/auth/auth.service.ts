import {
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { randomBytes } from 'node:crypto';
import { OrganizationRole } from '../../common/constants/organization-roles';
import type { AccessTokenPayload } from '../../common/interfaces/authenticated-request';
import { toNumber } from '../../common/utils/ids';
import { withConflictMapping } from '../../common/utils/prisma-errors';
import { slugify } from '../../common/utils/slug';
import { PrismaService, setActor, type Tx } from '../../prisma/prisma.service';
import type {
  AuthOrganizationDto,
  AuthResponseDto,
  AuthUserDto,
  MeResponseDto,
} from './dto/auth-response.dto';
import type { ChangePasswordDto } from './dto/change-password.dto';
import type { LoginDto } from './dto/login.dto';
import type { RegisterDto } from './dto/register.dto';

const emailTakenMessage = 'An account with this email address already exists';
const invalidLoginMessage = 'Invalid email or password';
const freePlanName = 'Free';

const userSelect = {
  id: true,
  uniqueCode: true,
  firstName: true,
  lastName: true,
  email: true,
  emailVerified: true,
  profileImage: true,
  passwordChangedAt: true,
} as const;

const membershipSelect = {
  role: true,
  organization: {
    select: { id: true, uniqueCode: true, name: true, slug: true },
  },
} as const;

type UserRow = {
  passwordChangedAt: Date | null;
  id: bigint;
  uniqueCode: string;
  firstName: string;
  lastName: string | null;
  email: string;
  emailVerified: boolean;
  profileImage: string | null;
};

type MembershipRow = {
  role: string;
  organization: { id: bigint; uniqueCode: string; name: string; slug: string };
};

function toUserDto(user: UserRow): AuthUserDto {
  return {
    id: toNumber(user.id),
    uniqueCode: user.uniqueCode,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    emailVerified: user.emailVerified,
    profileImage: user.profileImage,
  };
}

function toOrganizationDto(membership: MembershipRow): AuthOrganizationDto {
  const { organization, role } = membership;

  return { ...organization, id: toNumber(organization.id), role };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  /**
   * Creates the user, their organization (they become its owner) and a Free subscription in ONE
   * transaction. The unique codes (USER0001, ORG0001, MEM0001, SUBS0001) are allocated by the
   * database inside that same transaction, so a failure leaves no gaps and no half-created account.
   */
  async register(dto: RegisterDto): Promise<AuthResponseDto> {
    const email = dto.email.toLowerCase();
    const passwordHash = await argon2.hash(dto.password);

    const { user, membership } = await withConflictMapping(
      () =>
        this.prisma.runAs(null, async (tx) => {
          const taken = await tx.user.findFirst({
            where: {
              email: { equals: email, mode: 'insensitive' },
              isDeleted: false,
            },
            select: { id: true },
          });

          if (taken) {
            throw new ConflictException(emailTakenMessage);
          }

          const user = await tx.user.create({
            data: {
              firstName: dto.firstName,
              lastName: dto.lastName,
              email,
              passwordHash,
              accountStatus: 'active',
            },
            select: userSelect,
          });

          // From here on the new user is the actor: they "created" their own organization.
          await setActor(tx, toNumber(user.id));

          const organization = await tx.organization.create({
            data: {
              name: dto.organizationName,
              slug: await this.freeSlug(tx, dto.organizationName),
            },
            select: { id: true, uniqueCode: true, name: true, slug: true },
          });

          const member = await tx.organizationMember.create({
            data: {
              organizationId: organization.id,
              userId: user.id,
              role: OrganizationRole.Owner,
              status: 'active',
              joinedAt: new Date(),
            },
            select: { role: true },
          });

          const plan = await tx.subscriptionPlan.findFirst({
            where: {
              planName: freePlanName,
              status: 'active',
              isDeleted: false,
            },
            select: { id: true },
          });

          if (plan) {
            await tx.organizationSubscription.create({
              data: {
                organizationId: organization.id,
                subscriptionPlanId: plan.id,
                subscriptionStatus: 'active',
                billingCycle: 'monthly',
              },
            });
          }

          return { user, membership: { role: member.role, organization } };
        }),
      emailTakenMessage,
    );

    return this.issueToken(user, membership);
  }

  async login(dto: LoginDto): Promise<AuthResponseDto> {
    const user = await this.prisma.user.findFirst({
      where: {
        email: { equals: dto.email, mode: 'insensitive' },
        isDeleted: false,
      },
      select: { ...userSelect, passwordHash: true, accountStatus: true },
    });

    // Same answer for an unknown email and a wrong password, so accounts cannot be discovered.
    if (!user || !(await argon2.verify(user.passwordHash, dto.password))) {
      throw new UnauthorizedException(invalidLoginMessage);
    }

    if (user.accountStatus !== 'active') {
      throw new ForbiddenException('This account is not active');
    }

    const memberships = await this.activeMemberships(toNumber(user.id));
    const membership = dto.organizationId
      ? memberships.find(
          (m) => toNumber(m.organization.id) === dto.organizationId,
        )
      : memberships[0];

    if (!membership) {
      throw new ForbiddenException(
        'This account does not belong to an active organization',
      );
    }

    await this.prisma.runAs(toNumber(user.id), (tx) =>
      tx.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date() },
        select: { id: true },
      }),
    );

    return this.issueToken(user, membership);
  }

  async me(userId: number, organizationId: number): Promise<MeResponseDto> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, isDeleted: false },
      select: userSelect,
    });
    const memberships = await this.activeMemberships(userId);
    const current = memberships.find(
      (m) => toNumber(m.organization.id) === organizationId,
    );

    if (!user || !current) {
      throw new UnauthorizedException();
    }

    return {
      user: toUserDto(user),
      organization: toOrganizationDto(current),
      organizations: memberships.map(toOrganizationDto),
    };
  }

  /** Issues a token for another organization the user belongs to. */
  async switchOrganization(
    userId: number,
    organizationId: number,
  ): Promise<AuthResponseDto> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, isDeleted: false },
      select: userSelect,
    });
    const membership = (await this.activeMemberships(userId)).find(
      (m) => toNumber(m.organization.id) === organizationId,
    );

    if (!user || !membership) {
      throw new ForbiddenException('You are not a member of that organization');
    }

    return this.issueToken(user, membership);
  }

  /**
   * Changes the password and answers with a fresh token: every token issued before this moment is
   * rejected from now on (see JwtAuthGuard).
   */
  async changePassword(
    userId: number,
    organizationId: number,
    dto: ChangePasswordDto,
  ): Promise<AuthResponseDto> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, isDeleted: false },
      select: { ...userSelect, passwordHash: true },
    });

    if (
      !user ||
      !(await argon2.verify(user.passwordHash, dto.currentPassword))
    ) {
      throw new UnauthorizedException('The current password is incorrect');
    }

    const passwordHash = await argon2.hash(dto.newPassword);
    const changedAt = new Date();

    await this.prisma.runAs(userId, (tx) =>
      tx.user.update({
        where: { id: userId },
        data: { passwordHash, passwordChangedAt: changedAt },
        select: { id: true },
      }),
    );

    const membership = (await this.activeMemberships(userId)).find(
      (m) => toNumber(m.organization.id) === organizationId,
    );

    if (!membership) {
      throw new UnauthorizedException();
    }

    return this.issueToken(
      { ...user, passwordChangedAt: changedAt },
      membership,
    );
  }

  private activeMemberships(userId: number): Promise<MembershipRow[]> {
    return this.prisma.organizationMember.findMany({
      where: {
        userId,
        status: 'active',
        isDeleted: false,
        organization: { status: 'active', isDeleted: false },
      },
      select: membershipSelect,
      orderBy: [{ joinedAt: 'asc' }, { id: 'asc' }],
    });
  }

  /** A slug nobody uses: the name's slug, or with a short random suffix if it is taken. */
  private async freeSlug(tx: Tx, name: string): Promise<string> {
    const base = slugify(name);

    for (let attempt = 0; attempt < 5; attempt++) {
      const slug =
        attempt === 0
          ? base
          : `${base.slice(0, 55)}-${randomBytes(2).toString('hex')}`;
      const taken = await tx.organization.findFirst({
        where: { slug, isDeleted: false },
        select: { id: true },
      });

      if (!taken) {
        return slug;
      }
    }

    throw new ConflictException(
      'Could not find a free address for this organization',
    );
  }

  private async issueToken(
    user: UserRow,
    membership: MembershipRow,
  ): Promise<AuthResponseDto> {
    const payload: AccessTokenPayload = {
      sub: String(user.id),
      org: String(membership.organization.id),
      pwd: user.passwordChangedAt?.getTime() ?? 0,
    };

    return {
      accessToken: await this.jwtService.signAsync(payload),
      user: toUserDto(user),
      organization: toOrganizationDto(membership),
    };
  }
}
