import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../prisma/prisma.service';
import type {
  AccessTokenPayload,
  AuthenticatedRequest,
  AuthenticatedUser,
} from '../interfaces/authenticated-request';
import { parseEntityId } from '../utils/entity-id';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const [scheme, token] = request.headers.authorization?.split(' ') ?? [];

    if (scheme !== 'Bearer' || !token) {
      throw new UnauthorizedException();
    }

    request.user = await this.authenticate(token);

    return true;
  }

  /** Checks an access token and returns the account and membership it belongs to, or throws 401. */
  async authenticate(token: string): Promise<AuthenticatedUser> {
    let payload: AccessTokenPayload;

    try {
      payload = await this.jwtService.verifyAsync<AccessTokenPayload>(token);
    } catch {
      throw new UnauthorizedException();
    }

    // Prisma ignores undefined filters, so an unparsed id must never reach the query.
    const userId = parseEntityId(payload.sub);
    const organizationId = parseEntityId(payload.org);

    if (userId === null || organizationId === null) {
      throw new UnauthorizedException();
    }

    // A valid token is not enough: the account must still be active, and the role comes from the
    // database so role changes and removals apply immediately.
    const member = await this.prisma.organizationMember.findFirst({
      where: {
        organizationId,
        userId,
        status: 'active',
        isDeleted: false,
        user: { accountStatus: 'active', isDeleted: false },
        organization: { status: 'active', isDeleted: false },
      },
      select: {
        role: true,
        user: { select: { passwordChangedAt: true } },
      },
    });

    if (!member) {
      throw new UnauthorizedException();
    }

    // Tokens issued before the last password change are revoked (exact to the millisecond: the token
    // carries the change time it was issued under).
    const changedAt = member.user.passwordChangedAt?.getTime() ?? 0;

    if ((typeof payload.pwd === 'number' ? payload.pwd : 0) < changedAt) {
      throw new UnauthorizedException();
    }

    return { id: userId, organizationId, role: member.role };
  }
}
