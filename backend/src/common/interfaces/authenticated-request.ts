import type { FastifyRequest } from 'fastify';

/**
 * Claims of an access token. JWT subjects are strings: `sub` is the user id as decimal digits ("1").
 * `org` is the organization the token acts in (decimal digits too); membership is re-checked on every
 * request, so a token never grants more than the database says.
 */
export interface AccessTokenPayload {
  sub: string;
  org: string;
  /** When the password last changed (epoch ms, 0 = never). A token is rejected once the password changed after it was issued. */
  pwd: number;
  iat?: number;
  exp?: number;
}

/** The signed-in user and the organization they act in, set by JwtAuthGuard from the database. */
export interface AuthenticatedUser {
  id: number;
  organizationId: number;
  /** The user's role in `organizationId` (see OrganizationRole). */
  role: string;
}

export interface AuthenticatedRequest extends FastifyRequest {
  user?: AuthenticatedUser;
}
