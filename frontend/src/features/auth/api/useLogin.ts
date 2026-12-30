import { notifications } from '@mantine/notifications';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { currentUserQueryKey } from '@/features/auth/api/queryKeys';
import type { LoginRequest } from '@/features/auth/types';
import { api } from '@/shared/api/api';
import { useAuthStore } from '@/shared/api/authStore';

/** A failed sign-in is shown by the page next to the form, not as a toast. */
export const useLogin = () => {
  const queryClient = useQueryClient();
  const setAccessToken = useAuthStore((state) => state.setAccessToken);

  return useMutation({
    mutationFn: (request: LoginRequest) => api.auth.login(request),
    onSuccess: ({ accessToken, user }) => {
      queryClient.setQueryData(currentUserQueryKey, user);
      setAccessToken(accessToken);
      notifications.show({
        color: 'brand',
        title: 'Signed in',
        message: `Welcome back, ${user.name}`,
      });
    },
  });
};
