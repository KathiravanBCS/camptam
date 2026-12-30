import { notifications } from '@mantine/notifications';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { sessionQueryKey } from '@/features/auth/api/queryKeys';
import { startSession } from '@/features/auth/api/startSession';
import type { Session } from '@/features/auth/types';
import { api } from '@/shared/api/api';
import { getErrorMessage } from '@/shared/api/api-client';

/** Gets a token for another organization; every cached list belongs to the old one, so it is dropped. */
export const useSwitchOrganization = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (organizationId: number) => api.auth.switchOrganization(organizationId),
    onSuccess: (response) => {
      const organizations = queryClient.getQueryData<Session>(sessionQueryKey)?.organizations;

      queryClient.removeQueries({
        predicate: (query) => query.queryKey[0] !== sessionQueryKey[0],
      });
      startSession(queryClient, response, true);
      if (organizations) {
        queryClient.setQueryData<Session>(sessionQueryKey, (session) =>
          session ? { ...session, organizations } : session,
        );
      }
      notifications.show({
        color: 'teal',
        title: 'Organization changed',
        message: response.organization.name,
      });
    },
    onError: (error) => {
      notifications.show({
        color: 'red',
        title: 'Could not switch organization',
        message: getErrorMessage(error),
      });
    },
  });
};
