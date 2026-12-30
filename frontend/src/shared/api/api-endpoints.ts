/** Every backend path, in one place. Only shared/api may import this file. */
export const apiEndpoints = {
  auth: {
    register: '/auth/register',
    login: '/auth/login',
    me: '/auth/me',
  },
  contacts: {
    list: '/contacts',
    contact: (id: number) => `/contacts/${id}`,
  },
} as const;
