import type { OrganizationRole } from '@/features/auth/types';

export interface Organization {
  id: number;
  uniqueCode: string;
  name: string;
  slug: string;
  industry: string | null;
  website: string | null;
  country: string | null;
  timezone: string;
  status: string;
}

export interface UpdateOrganizationInput {
  name?: string;
  industry?: string;
  website?: string;
  country?: string;
  timezone?: string;
}

export type MemberStatus = 'active' | 'suspended';

export interface Member {
  id: number;
  uniqueCode: string;
  userId: number;
  email: string;
  firstName: string;
  lastName: string | null;
  role: OrganizationRole;
  status: string;
  joinedAt: string | null;
}

export interface AddMemberInput {
  email: string;
  role: OrganizationRole;
}

export interface UpdateMemberInput {
  role?: OrganizationRole;
  status?: MemberStatus;
}

export const roleLabels: Record<OrganizationRole, string> = {
  owner: 'Owner',
  admin: 'Admin',
  manager: 'Manager',
  member: 'Member',
};
