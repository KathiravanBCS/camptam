import { SetMetadata } from '@nestjs/common';
import type { OrganizationRole } from '../constants/organization-roles';

export const ROLES_KEY = 'roles';

/** Restricts a route to members with one of these roles in the current organization. */
export const Roles = (...roles: readonly OrganizationRole[]) =>
  SetMetadata(ROLES_KEY, roles);
