import { notifications } from '@mantine/notifications';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { sessionQueryKey } from '@/features/auth/api/queryKeys';
import { organizationKeys } from '@/features/settings/api/queryKeys';
import type { UpdateOrganizationInput } from '@/features/settings/types';
import { api } from '@/shared/api/api';
import { getErrorMessage } from '@/shared/api/api-client';

export const useOrganization = () =>
  useQuery({
    queryKey: organizationKeys.current,
    queryFn: ({ signal }) => api.organizations.getCurrent({ signal }),
  });

export const useUpdateOrganization = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: UpdateOrganizationInput) => api.organizations.updateCurrent(input),
    onSuccess: (organization) => {
      queryClient.setQueryData(organizationKeys.current, organization);
      // The name is also shown in the organization switcher.
      void queryClient.invalidateQueries({ queryKey: sessionQueryKey });
      notifications.show({
        color: 'teal',
        title: 'Organization saved',
        message: organization.name,
      });
    },
    onError: (error) => {
      notifications.show({
        color: 'red',
        title: 'Could not save the organization',
        message: getErrorMessage(error),
      });
    },
  });
};
