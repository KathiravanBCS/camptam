export const contactStatuses = [
  'SUBSCRIBED',
  'UNSUBSCRIBED',
  'BOUNCED',
] as const;
export type ContactStatus = (typeof contactStatuses)[number];

/** Campaign languages: Tamil first, since most recipients read Tamil. */
export const contactLanguages = ['ta', 'en'] as const;
export type ContactLanguage = (typeof contactLanguages)[number];

/** Columns a contact list can be sorted by (the data grid's column ids). */
export const contactSortFields = [
  'name',
  'email',
  'city',
  'status',
  'createdAt',
] as const;
export type ContactSortField = (typeof contactSortFields)[number];

export const maxTagsPerContact = 20;
