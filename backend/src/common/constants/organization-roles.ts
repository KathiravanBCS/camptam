/** A member's role inside one organization (organization_members.role). */
export const OrganizationRole = {
  /** Owns the organization: billing, deleting it, naming other owners. */
  Owner: 'owner',
  /** Runs the organization day to day: members, provider connections, everything below. */
  Admin: 'admin',
  /** Creates and sends campaigns, manages contacts and templates. */
  Manager: 'manager',
  /** Views data and works on drafts. */
  Member: 'member',
} as const;

export type OrganizationRole =
  (typeof OrganizationRole)[keyof typeof OrganizationRole];

export const organizationRoles = Object.values(OrganizationRole);

/** Anyone who may change contacts, templates and campaigns. */
export const canManageContent = [
  OrganizationRole.Owner,
  OrganizationRole.Admin,
  OrganizationRole.Manager,
] as const;

/** Anyone who may manage members and the organization settings. */
export const canAdminister = [
  OrganizationRole.Owner,
  OrganizationRole.Admin,
] as const;
