import { Injectable, NotFoundException } from '@nestjs/common';
import { toNumber } from '../../common/utils/ids';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthUserDto } from '../auth/dto/auth-response.dto';
import type { UpdateProfileDto } from './dto/update-profile.dto';

const profileSelect = {
  id: true,
  uniqueCode: true,
  firstName: true,
  lastName: true,
  email: true,
  emailVerified: true,
  profileImage: true,
} as const;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async updateProfile(
    userId: number,
    dto: UpdateProfileDto,
  ): Promise<AuthUserDto> {
    const existing = await this.prisma.user.findFirst({
      where: { id: userId, isDeleted: false },
      select: { id: true },
    });

    if (!existing) {
      throw new NotFoundException('User not found');
    }

    const user = await this.prisma.runAs(userId, (tx) =>
      tx.user.update({
        where: { id: userId },
        data: {
          firstName: dto.firstName,
          lastName: dto.lastName,
          profileImage: dto.profileImage,
        },
        select: profileSelect,
      }),
    );

    return { ...user, id: toNumber(user.id) };
  }
}
