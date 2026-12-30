import type { AuthResponse, AuthUser, LoginRequest, RegisterRequest } from '@/features/auth/types';
import type { Contact, ContactInput, ContactsQuery } from '@/features/contacts/types';
import { apiClient } from '@/shared/api/api-client';
import { apiEndpoints } from '@/shared/api/api-endpoints';
import { withQuery } from '@/shared/api/queryString';
import type { Paginated } from '@/shared/api/types';

interface CallOptions {
  signal?: AbortSignal;
}

/** The services layer: one method per backend call. Hooks call these, never `apiClient`. */
export const api = {
  auth: {
    register: (request: RegisterRequest) =>
      apiClient.post<AuthResponse>(apiEndpoints.auth.register, request),
    login: (request: LoginRequest) =>
      apiClient.post<AuthResponse>(apiEndpoints.auth.login, request),
    me: (options?: CallOptions) => apiClient.get<AuthUser>(apiEndpoints.auth.me, options),
  },
  contacts: {
    list: (query: ContactsQuery, options?: CallOptions) =>
      apiClient.get<Paginated<Contact>>(withQuery(apiEndpoints.contacts.list, query), options),
    get: (id: number, options?: CallOptions) =>
      apiClient.get<Contact>(apiEndpoints.contacts.contact(id), options),
    create: (input: ContactInput) => apiClient.post<Contact>(apiEndpoints.contacts.list, input),
    update: (id: number, input: Partial<ContactInput>) =>
      apiClient.patch<Contact>(apiEndpoints.contacts.contact(id), input),
    remove: (id: number) => apiClient.delete<void>(apiEndpoints.contacts.contact(id)),
  },
};
