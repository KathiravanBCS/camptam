import { notifications } from '@mantine/notifications';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { startSession } from '@/features/auth/api/startSession';
import type { RegisterRequest } from '@/features/auth/types';
import { api } from '@/shared/api/api';

/** A failed registration is shown by the page next to the form, not as a toast. */
export const useRegister = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (request: RegisterRequest) => api.auth.register(request),
    onSuccess: (response) => {
      startSession(queryClient, response);
      notifications.show({
        color: 'brand',
        title: 'Account created',
        message: `Welcome, ${response.user.firstName}`,
      });
    },
  });
};
