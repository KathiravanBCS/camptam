import { notifications } from '@mantine/notifications';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { organizationKeys } from '@/features/settings/api/queryKeys';
import type { AddMemberInput, UpdateMemberInput } from '@/features/settings/types';
import { api } from '@/shared/api/api';
import { getErrorMessage } from '@/shared/api/api-client';

export const useMembers = () =>
  useQuery({
    queryKey: organizationKeys.members,
    queryFn: ({ signal }) => api.organizations.members({ signal }),
  });

function useMemberMutation<TVariables>(
  mutationFn: (variables: TVariables) => Promise<unknown>,
  success: string,
  failure: string,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: organizationKeys.members });
      notifications.show({ color: 'teal', title: success, message: '' });
    },
    onError: (error) => {
      notifications.show({ color: 'red', title: failure, message: getErrorMessage(error) });
    },
  });
}

export const useAddMember = () =>
  useMemberMutation(
    (input: AddMemberInput) => api.organizations.addMember(input),
    'Member added',
    'Could not add the member',
  );

export const useUpdateMember = () =>
  useMemberMutation(
    ({ id, input }: { id: number; input: UpdateMemberInput }) =>
      api.organizations.updateMember(id, input),
    'Member saved',
    'Could not save the member',
  );

export const useRemoveMember = () =>
  useMemberMutation(
    (id: number) => api.organizations.removeMember(id),
    'Member removed',
    'Could not remove the member',
  );
