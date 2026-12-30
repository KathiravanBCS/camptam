import type { SortOrder } from '@/shared/api/types';

/** contact_status values the backend accepts. */
export const contactStatuses = [
  'pending',
  'subscribed',
  'unsubscribed',
  'bounced',
  'complained',
  'blocked',
] as const;
export type ContactStatus = (typeof contactStatuses)[number];

/** Sort fields the backend accepts (ListContactsQueryDto); they are also the grid's column ids. */
export const contactSortFields = [
  'firstName',
  'email',
  'country',
  'contactStatus',
  'createdDate',
] as const;
export type ContactSortField = (typeof contactSortFields)[number];

export interface Contact {
  id: number;
  uniqueCode: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  phoneNumber: string | null;
  companyName: string | null;
  jobTitle: string | null;
  country: string | null;
  contactStatus: ContactStatus;
  customFields: Record<string, unknown>;
  tags: string[];
  createdAt: string;
  updatedAt: string | null;
}

export interface ContactInput {
  email: string;
  firstName?: string | null;
  lastName?: string | null;
  phoneNumber?: string | null;
  companyName?: string | null;
  jobTitle?: string | null;
  country?: string | null;
  contactStatus?: ContactStatus;
  tags?: string[];
}

export interface ContactsQuery {
  page: number;
  pageSize: number;
  q?: string;
  contactStatus?: ContactStatus;
  sort: ContactSortField;
  order: SortOrder;
}

export const contactStatusLabels: Record<ContactStatus, string> = {
  pending: 'Pending',
  subscribed: 'Subscribed',
  unsubscribed: 'Unsubscribed',
  bounced: 'Bounced',
  complained: 'Complained',
  blocked: 'Blocked',
};

export const contactStatusColors: Record<ContactStatus, string> = {
  pending: 'yellow',
  subscribed: 'teal',
  unsubscribed: 'gray',
  bounced: 'red',
  complained: 'orange',
  blocked: 'dark',
};

export function contactName(contact: Pick<Contact, 'firstName' | 'lastName'>) {
  return [contact.firstName, contact.lastName].filter(Boolean).join(' ');
}
