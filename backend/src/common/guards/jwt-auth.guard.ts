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

  /** Checks an access token and returns the account it belongs to, or throws 401. */
  async authenticate(token: string): Promise<AuthenticatedUser> {
    let payload: AccessTokenPayload;

    try {
      payload = await this.jwtService.verifyAsync<AccessTokenPayload>(token);
    } catch {
      throw new UnauthorizedException();
    }

    // Prisma ignores undefined filters, so an unparsed subject must never reach the query.
    const userId = parseEntityId(payload.sub);

    if (userId === null) {
      throw new UnauthorizedException();
    }

    // A valid token is not enough: the account must still be active, and the role comes from the
    // database so role changes apply immediately.
    const user = await this.prisma.user.findFirst({
      where: { id: userId, isActive: true, isDeleted: false },
      select: { id: true, role: true, passwordChangedAt: true },
    });

    if (!user) {
      throw new UnauthorizedException();
    }

    // Tokens issued before the last password change are revoked (whole seconds, like `iat`).
    const issuedAt = typeof payload.iat === 'number' ? payload.iat : 0;

    if (
      user.passwordChangedAt &&
      issuedAt < Math.floor(user.passwordChangedAt.getTime() / 1000)
    ) {
      throw new UnauthorizedException();
    }

    return { id: user.id, role: user.role };
  }
}
