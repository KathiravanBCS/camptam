import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { UserRole } from '../../common/constants/user-roles';
import type { AccessTokenPayload } from '../../common/interfaces/authenticated-request';
import { withConflictMapping } from '../../common/utils/prisma-errors';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthResponseDto, AuthUserDto } from './dto/auth-response.dto';
import type { LoginDto } from './dto/login.dto';
import type { RegisterDto } from './dto/register.dto';

const userSelect = { id: true, name: true, email: true, role: true } as const;

const emailTakenMessage = 'An account with this email address already exists';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async register(dto: RegisterDto): Promise<AuthResponseDto> {
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email },
      select: { id: true },
    });

    if (existing) {
      throw new ConflictException(emailTakenMessage);
    }

    const passwordHash = await argon2.hash(dto.password);
    // The role is never chosen by the client: a new account owns its own business.
    const user = await withConflictMapping(
      () =>
        this.prisma.user.create({
          data: {
            name: dto.name,
            email: dto.email,
            passwordHash,
            role: UserRole.Owner,
          },
          select: userSelect,
        }),
      emailTakenMessage,
    );

    return this.issueToken(user);
  }

  async login(dto: LoginDto): Promise<AuthResponseDto> {
    const user = await this.prisma.user.findFirst({
      where: { email: dto.email, isDeleted: false },
      select: { ...userSelect, passwordHash: true, isActive: true },
    });

    // Same answer for an unknown email and a wrong password, so accounts cannot be discovered.
    if (!user || !(await argon2.verify(user.passwordHash, dto.password))) {
      throw new UnauthorizedException('Invalid email or password');
    }

    if (!user.isActive) {
      throw new ForbiddenException('This account has been deactivated');
    }

    return this.issueToken({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    });
  }

  async me(userId: number): Promise<AuthUserDto> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, isDeleted: false },
      select: userSelect,
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return user;
  }

  private async issueToken(user: AuthUserDto): Promise<AuthResponseDto> {
    const payload: AccessTokenPayload = {
      sub: String(user.id),
      role: user.role,
    };

    return { accessToken: await this.jwtService.signAsync(payload), user };
  }
}
