import { notifications } from '@mantine/notifications';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { contactKeys } from '@/features/contacts/api/queryKeys';
import type { ContactInput } from '@/features/contacts/types';
import { api } from '@/shared/api/api';
import { getErrorMessage } from '@/shared/api/api-client';

export const useCreateContact = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: ContactInput) => api.contacts.create(input),
    onSuccess: (contact) => {
      void queryClient.invalidateQueries({ queryKey: contactKeys.lists() });
      notifications.show({ color: 'teal', title: 'Contact added', message: contact.email });
    },
    onError: (error) => {
      notifications.show({
        color: 'red',
        title: 'Could not add the contact',
        message: getErrorMessage(error),
      });
    },
  });
};
