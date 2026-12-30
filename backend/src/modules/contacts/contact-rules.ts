export const contactStatuses = [
  'pending',
  'subscribed',
  'unsubscribed',
  'bounced',
  'complained',
  'blocked',
] as const;
export type ContactStatus = (typeof contactStatuses)[number];

/** Columns a contact list can be sorted by (the data grid's column ids). */
export const contactSortFields = [
  'firstName',
  'email',
  'country',
  'contactStatus',
  'createdDate',
] as const;
export type ContactSortField = (typeof contactSortFields)[number];

export const maxTagsPerContact = 20;
