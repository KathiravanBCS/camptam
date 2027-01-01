/** Every backend path, in one place. Only shared/api may import this file. */
export const apiEndpoints = {
  auth: {
    register: '/auth/register',
    login: '/auth/login',
    me: '/auth/me',
    switchOrganization: '/auth/switch-organization',
    changePassword: '/auth/change-password',
  },
  users: {
    me: '/users/me',
  },
  organizations: {
    current: '/organizations/current',
    members: '/organizations/current/members',
    member: (id: number) => `/organizations/current/members/${id}`,
  },
  contacts: {
    list: '/contacts',
    contact: (id: number) => `/contacts/${id}`,
  },
  templates: {
    list: '/templates',
    template: (id: number) => `/templates/${id}`,
  },
  campaigns: {
    list: '/campaigns',
    campaign: (id: number) => `/campaigns/${id}`,
    recipients: (id: number) => `/campaigns/${id}/recipients`,
    action: (id: number, action: 'send' | 'pause' | 'resume' | 'cancel') =>
      `/campaigns/${id}/${action}`,
  },
  contactLists: {
    list: '/contact-lists',
  },
  providers: {
    connections: '/provider-connections',
    connection: (id: number) => `/provider-connections/${id}`,
    verify: (id: number) => `/provider-connections/${id}/verify`,
    registerWebhook: (id: number) => `/provider-connections/${id}/webhook/register`,
    rotateSecret: (id: number) => `/provider-connections/${id}/webhook/rotate-secret`,
    senders: '/sender-identities',
    sender: (id: number) => `/sender-identities/${id}`,
    validateSender: (id: number) => `/sender-identities/${id}/validate`,
    refreshSender: (id: number) => `/sender-identities/${id}/refresh`,
  },
  mailSettings: {
    ai: '/mail-settings/ai',
  },
  automations: {
    list: '/mail-automations',
    automation: (id: number) => `/mail-automations/${id}`,
    enabled: (id: number) => `/mail-automations/${id}/enabled`,
    runs: (id: number) => `/mail-automations/${id}/runs`,
    approve: (id: number, runId: number) => `/mail-automations/${id}/runs/${runId}/approve`,
    reject: (id: number, runId: number) => `/mail-automations/${id}/runs/${runId}/reject`,
  },
  mailboxes: {
    list: '/mailboxes',
    config: '/mailboxes/config',
    connectMicrosoft: '/mailboxes/microsoft/connect',
    reconnect: (id: number) => `/mailboxes/${id}/reconnect`,
    sync: (id: number) => `/mailboxes/${id}/sync`,
    mailbox: (id: number) => `/mailboxes/${id}`,
    messages: (id: number) => `/mailboxes/${id}/messages`,
    outbound: (id: number) => `/mailboxes/${id}/outbound`,
    cancelOutbound: (id: number, outboundId: number) =>
      `/mailboxes/${id}/outbound/${outboundId}/cancel`,
    aiConsent: (id: number) => `/mailboxes/${id}/ai/consent`,
    aiWithdraw: (id: number) => `/mailboxes/${id}/ai/consent/withdraw`,
    analyze: (id: number, messageId: string) =>
      `/mailboxes/${id}/messages/${encodeURIComponent(messageId)}/ai/analyze`,
    replyDraft: (id: number, messageId: string) =>
      `/mailboxes/${id}/messages/${encodeURIComponent(messageId)}/ai/reply-draft`,
    message: (id: number, messageId: string) =>
      `/mailboxes/${id}/messages/${encodeURIComponent(messageId)}`,
    conversation: (id: number, conversationId: string) =>
      `/mailboxes/${id}/conversations/${encodeURIComponent(conversationId)}`,
  },
} as const;
