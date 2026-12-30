import { notifications } from '@mantine/notifications';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { currentUserQueryKey } from '@/features/auth/api/queryKeys';
import type { RegisterRequest } from '@/features/auth/types';
import { api } from '@/shared/api/api';
import { useAuthStore } from '@/shared/api/authStore';

/** A failed registration is shown by the page next to the form, not as a toast. */
export const useRegister = () => {
  const queryClient = useQueryClient();
  const setAccessToken = useAuthStore((state) => state.setAccessToken);

  return useMutation({
    mutationFn: (request: RegisterRequest) => api.auth.register(request),
    onSuccess: ({ accessToken, user }) => {
      queryClient.setQueryData(currentUserQueryKey, user);
      setAccessToken(accessToken);
      notifications.show({
        color: 'brand',
        title: 'Account created',
        message: `Welcome, ${user.name}`,
      });
    },
  });
};
