export type OrganizationRole = 'owner' | 'admin' | 'manager' | 'member';

export const organizationRoles: OrganizationRole[] = ['owner', 'admin', 'manager', 'member'];

export interface AuthUser {
  id: number;
  uniqueCode: string;
  firstName: string;
  lastName: string | null;
  email: string;
  emailVerified: boolean;
  profileImage: string | null;
}

/** An organization the user belongs to, with the user's role in it. */
export interface AuthOrganization {
  id: number;
  uniqueCode: string;
  name: string;
  slug: string;
  role: OrganizationRole;
}

/** The answer to register, login, switch-organization and change-password. */
export interface AuthResponse {
  accessToken: string;
  user: AuthUser;
  /** The organization the new token acts in. */
  organization: AuthOrganization;
}

/** GET /auth/me */
export interface Session {
  user: AuthUser;
  organization: AuthOrganization;
  organizations: AuthOrganization[];
}

export interface LoginRequest {
  email: string;
  password: string;
  organizationId?: number;
}

export interface RegisterRequest {
  firstName: string;
  lastName?: string;
  email: string;
  password: string;
  organizationName: string;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

export interface UpdateProfileRequest {
  firstName?: string;
  lastName?: string;
  profileImage?: string | null;
}

export function fullName(user: Pick<AuthUser, 'firstName' | 'lastName'>) {
  return [user.firstName, user.lastName].filter(Boolean).join(' ');
}

/** Roles that may add, change and delete contacts, templates and campaigns. */
export function canManageContent(role: OrganizationRole | undefined) {
  return role === 'owner' || role === 'admin' || role === 'manager';
}

/** Roles that may change the organization and its members. */
export function canAdminister(role: OrganizationRole | undefined) {
  return role === 'owner' || role === 'admin';
}
