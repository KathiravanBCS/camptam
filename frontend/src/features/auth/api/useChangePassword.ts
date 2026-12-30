import { notifications } from '@mantine/notifications';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { startSession } from '@/features/auth/api/startSession';
import type { ChangePasswordRequest } from '@/features/auth/types';
import { api } from '@/shared/api/api';

/** Changing the password signs every other session out; this one continues with the fresh token. */
export const useChangePassword = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (request: ChangePasswordRequest) => api.auth.changePassword(request),
    onSuccess: (response) => {
      startSession(queryClient, response, true);
      notifications.show({
        color: 'teal',
        title: 'Password changed',
        message: 'Your other sessions were signed out.',
      });
    },
  });
};
