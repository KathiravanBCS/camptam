import type { FastifyRequest } from 'fastify';

/** Claims of an access token. JWT subjects are strings: `sub` is the user id as decimal digits ("1"). */
export interface AccessTokenPayload {
  sub: string;
  role: string;
  iat?: number;
  exp?: number;
}

/** The signed-in user, set by JwtAuthGuard from the database (never taken from the token). */
export interface AuthenticatedUser {
  id: number;
  role: string;
}

export interface AuthenticatedRequest extends FastifyRequest {
  user?: AuthenticatedUser;
}
