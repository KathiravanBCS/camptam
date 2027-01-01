import type {
  AuthResponse,
  AuthUser,
  ChangePasswordRequest,
  LoginRequest,
  RegisterRequest,
  Session,
  UpdateProfileRequest,
} from '@/features/auth/types';
import type {
  Campaign,
  CampaignInput,
  CampaignRecipient,
  CampaignsQuery,
  ContactList,
  RecipientsQuery,
  SendInput,
  SendResult,
} from '@/features/campaigns/types';
import type {
  ConnectionInput,
  ProviderConnection,
  SenderIdentity,
  SenderInput,
  WebhookSecret,
} from '@/features/providers/types';
import type {
  Mailbox,
  MailboxConfig,
  MessageDetail,
  MessagePage,
  MessagesQuery,
} from '@/features/mailboxes/types';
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
  campaigns: {
    list: (query: CampaignsQuery, options?: CallOptions) =>
      apiClient.get<Paginated<Campaign>>(withQuery(apiEndpoints.campaigns.list, query), options),
    get: (id: number, options?: CallOptions) =>
      apiClient.get<Campaign>(apiEndpoints.campaigns.campaign(id), options),
    create: (input: CampaignInput) => apiClient.post<Campaign>(apiEndpoints.campaigns.list, input),
    update: (id: number, input: Partial<CampaignInput>) =>
      apiClient.patch<Campaign>(apiEndpoints.campaigns.campaign(id), input),
    remove: (id: number) => apiClient.delete<void>(apiEndpoints.campaigns.campaign(id)),
    send: (id: number, input: SendInput) =>
      apiClient.post<SendResult>(apiEndpoints.campaigns.action(id, 'send'), input),
    pause: (id: number) => apiClient.post<Campaign>(apiEndpoints.campaigns.action(id, 'pause'), {}),
    resume: (id: number) =>
      apiClient.post<Campaign>(apiEndpoints.campaigns.action(id, 'resume'), {}),
    cancel: (id: number) =>
      apiClient.post<Campaign>(apiEndpoints.campaigns.action(id, 'cancel'), {}),
    recipients: (id: number, query: RecipientsQuery, options?: CallOptions) =>
      apiClient.get<Paginated<CampaignRecipient>>(
        withQuery(apiEndpoints.campaigns.recipients(id), query),
        options,
      ),
  },
  contactLists: {
    list: (options?: CallOptions) =>
      apiClient.get<ContactList[]>(apiEndpoints.contactLists.list, options),
  },
  providers: {
    connections: (options?: CallOptions) =>
      apiClient.get<ProviderConnection[]>(apiEndpoints.providers.connections, options),
    createConnection: (input: ConnectionInput) =>
      apiClient.post<ProviderConnection>(apiEndpoints.providers.connections, input),
    updateConnection: (id: number, input: Partial<ConnectionInput>) =>
      apiClient.patch<ProviderConnection>(apiEndpoints.providers.connection(id), input),
    removeConnection: (id: number) => apiClient.delete<void>(apiEndpoints.providers.connection(id)),
    verifyConnection: (id: number) =>
      apiClient.post<ProviderConnection>(apiEndpoints.providers.verify(id), {}),
    registerWebhook: (id: number) =>
      apiClient.post<ProviderConnection>(apiEndpoints.providers.registerWebhook(id), {}),
    rotateWebhookSecret: (id: number) =>
      apiClient.post<WebhookSecret>(apiEndpoints.providers.rotateSecret(id), {}),
    senders: (options?: CallOptions) =>
      apiClient.get<SenderIdentity[]>(apiEndpoints.providers.senders, options),
    createSender: (input: SenderInput) =>
      apiClient.post<SenderIdentity>(apiEndpoints.providers.senders, input),
    validateSender: (id: number, otp: string) =>
      apiClient.post<SenderIdentity>(apiEndpoints.providers.validateSender(id), { otp }),
    refreshSender: (id: number) =>
      apiClient.post<SenderIdentity>(apiEndpoints.providers.refreshSender(id), {}),
    removeSender: (id: number) => apiClient.delete<void>(apiEndpoints.providers.sender(id)),
  },
  mailboxes: {
    list: (options?: CallOptions) => apiClient.get<Mailbox[]>(apiEndpoints.mailboxes.list, options),
    config: (options?: CallOptions) =>
      apiClient.get<MailboxConfig>(apiEndpoints.mailboxes.config, options),
    connectMicrosoft: () =>
      apiClient.post<{ authorizationUrl: string }>(apiEndpoints.mailboxes.connectMicrosoft, {}),
    reconnect: (id: number) =>
      apiClient.post<{ authorizationUrl: string }>(apiEndpoints.mailboxes.reconnect(id), {}),
    setSync: (id: number, enabled: boolean) =>
      apiClient.patch<Mailbox>(apiEndpoints.mailboxes.sync(id), { enabled }),
    disconnect: (id: number) => apiClient.delete<void>(apiEndpoints.mailboxes.mailbox(id)),
    messages: (id: number, query: MessagesQuery, options?: CallOptions) =>
      apiClient.get<MessagePage>(withQuery(apiEndpoints.mailboxes.messages(id), query), options),
    message: (id: number, messageId: string, options?: CallOptions) =>
      apiClient.get<MessageDetail>(apiEndpoints.mailboxes.message(id, messageId), options),
  },
};
