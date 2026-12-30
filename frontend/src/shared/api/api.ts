import type {
  AuthResponse,
  AuthUser,
  ChangePasswordRequest,
  LoginRequest,
  RegisterRequest,
  Session,
  UpdateProfileRequest,
} from '@/features/auth/types';
import type { Contact, ContactInput, ContactsQuery } from '@/features/contacts/types';
import type {
  AddMemberInput,
  Member,
  Organization,
  UpdateMemberInput,
  UpdateOrganizationInput,
} from '@/features/settings/types';
import type {
  Template,
  TemplateInput,
  TemplateSummary,
  TemplatesQuery,
} from '@/features/templates/types';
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
    me: (options?: CallOptions) => apiClient.get<Session>(apiEndpoints.auth.me, options),
    switchOrganization: (organizationId: number) =>
      apiClient.post<AuthResponse>(apiEndpoints.auth.switchOrganization, { organizationId }),
    changePassword: (request: ChangePasswordRequest) =>
      apiClient.post<AuthResponse>(apiEndpoints.auth.changePassword, request),
  },
  users: {
    updateMe: (request: UpdateProfileRequest) =>
      apiClient.patch<AuthUser>(apiEndpoints.users.me, request),
  },
  organizations: {
    getCurrent: (options?: CallOptions) =>
      apiClient.get<Organization>(apiEndpoints.organizations.current, options),
    updateCurrent: (input: UpdateOrganizationInput) =>
      apiClient.patch<Organization>(apiEndpoints.organizations.current, input),
    members: (options?: CallOptions) =>
      apiClient.get<Member[]>(apiEndpoints.organizations.members, options),
    addMember: (input: AddMemberInput) =>
      apiClient.post<Member>(apiEndpoints.organizations.members, input),
    updateMember: (id: number, input: UpdateMemberInput) =>
      apiClient.patch<Member>(apiEndpoints.organizations.member(id), input),
    removeMember: (id: number) => apiClient.delete<void>(apiEndpoints.organizations.member(id)),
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
  templates: {
    list: (query: TemplatesQuery, options?: CallOptions) =>
      apiClient.get<Paginated<TemplateSummary>>(
        withQuery(apiEndpoints.templates.list, query),
        options,
      ),
    get: (id: number, options?: CallOptions) =>
      apiClient.get<Template>(apiEndpoints.templates.template(id), options),
    create: (input: TemplateInput) => apiClient.post<Template>(apiEndpoints.templates.list, input),
    update: (id: number, input: Partial<TemplateInput>) =>
      apiClient.patch<Template>(apiEndpoints.templates.template(id), input),
    remove: (id: number) => apiClient.delete<void>(apiEndpoints.templates.template(id)),
  },
};
