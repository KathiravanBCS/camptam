import { notifications } from '@mantine/notifications';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { sessionQueryKey } from '@/features/auth/api/queryKeys';
import { startSession } from '@/features/auth/api/startSession';
import type { LoginRequest } from '@/features/auth/types';
import { api } from '@/shared/api/api';

/** A failed sign-in is shown by the page next to the form, not as a toast. */
export const useLogin = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (request: LoginRequest) => api.auth.login(request),
    onSuccess: (response) => {
      startSession(queryClient, response);
      // Fetch the full organization list in the background for the switcher.
      void queryClient.invalidateQueries({ queryKey: sessionQueryKey });
      notifications.show({
        color: 'brand',
        title: 'Signed in',
        message: `Welcome back, ${response.user.firstName}`,
      });
    },
  });
};
