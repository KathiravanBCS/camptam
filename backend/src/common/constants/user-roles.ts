export const UserRole = {
  /** Runs the platform: every workspace, billing, provider settings. */
  SuperAdmin: 'SUPER_ADMIN',
  /** Owns a business account: campaigns, contacts, connected mailboxes. */
  Owner: 'OWNER',
  /** A team member of a business: works on campaigns and the inbox. */
  Member: 'MEMBER',
} as const;

export type UserRole = (typeof UserRole)[keyof typeof UserRole];

export const userRoles = Object.values(UserRole);
