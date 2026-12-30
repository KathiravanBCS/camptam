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
} as const;
