import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { contactKeys } from '@/features/contacts/api/queryKeys';
import type { ContactsQuery } from '@/features/contacts/types';
import { api } from '@/shared/api/api';

export const useGetContacts = (query: ContactsQuery) =>
  useQuery({
    queryKey: contactKeys.list(query),
    queryFn: ({ signal }) => api.contacts.list(query, { signal }),
    // Keep the current page on screen while the next one loads.
    placeholderData: keepPreviousData,
  });
