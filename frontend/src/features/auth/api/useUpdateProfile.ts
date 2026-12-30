import { notifications } from '@mantine/notifications';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { sessionQueryKey } from '@/features/auth/api/queryKeys';
import type { Session, UpdateProfileRequest } from '@/features/auth/types';
import { api } from '@/shared/api/api';
import { getErrorMessage } from '@/shared/api/api-client';

export const useUpdateProfile = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (request: UpdateProfileRequest) => api.users.updateMe(request),
    onSuccess: (user) => {
      queryClient.setQueryData<Session>(sessionQueryKey, (session) =>
        session ? { ...session, user } : session,
      );
      notifications.show({ color: 'teal', title: 'Profile saved', message: user.email });
    },
    onError: (error) => {
      notifications.show({
        color: 'red',
        title: 'Could not save the profile',
        message: getErrorMessage(error),
      });
    },
  });
};
