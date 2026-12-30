import type { SortOrder } from '@/shared/api/types';

export const contactStatuses = ['SUBSCRIBED', 'UNSUBSCRIBED', 'BOUNCED'] as const;
export type ContactStatus = (typeof contactStatuses)[number];

export const contactLanguages = ['ta', 'en'] as const;
export type ContactLanguage = (typeof contactLanguages)[number];

/** Sort fields the backend accepts (ListContactsQueryDto); they are also the grid's column ids. */
export const contactSortFields = ['name', 'email', 'city', 'status', 'createdAt'] as const;
export type ContactSortField = (typeof contactSortFields)[number];

export interface Contact {
  id: number;
  email: string;
  name: string | null;
  phone: string | null;
  city: string | null;
  language: ContactLanguage;
  status: ContactStatus;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ContactInput {
  email: string;
  name?: string | null;
  phone?: string | null;
  city?: string | null;
  language?: ContactLanguage;
  status?: ContactStatus;
  tags?: string[];
}

export interface ContactsQuery {
  page: number;
  pageSize: number;
  q?: string;
  status?: ContactStatus;
  sort: ContactSortField;
  order: SortOrder;
}

export const contactStatusLabels: Record<ContactStatus, string> = {
  SUBSCRIBED: 'Subscribed',
  UNSUBSCRIBED: 'Unsubscribed',
  BOUNCED: 'Bounced',
};

export const contactStatusColors: Record<ContactStatus, string> = {
  SUBSCRIBED: 'teal',
  UNSUBSCRIBED: 'gray',
  BOUNCED: 'red',
};

export const contactLanguageLabels: Record<ContactLanguage, string> = {
  ta: 'Tamil',
  en: 'English',
};
