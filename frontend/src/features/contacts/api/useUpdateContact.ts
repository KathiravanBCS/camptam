import { notifications } from '@mantine/notifications';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { contactKeys } from '@/features/contacts/api/queryKeys';
import type { ContactInput } from '@/features/contacts/types';
import { api } from '@/shared/api/api';
import { getErrorMessage } from '@/shared/api/api-client';

interface UpdateContactVariables {
  id: number;
  input: Partial<ContactInput>;
}

export const useUpdateContact = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, input }: UpdateContactVariables) => api.contacts.update(id, input),
    onSuccess: (contact) => {
      queryClient.setQueryData(contactKeys.detail(contact.id), contact);
      void queryClient.invalidateQueries({ queryKey: contactKeys.lists() });
      notifications.show({ color: 'teal', title: 'Contact saved', message: contact.email });
    },
    onError: (error) => {
      notifications.show({
        color: 'red',
        title: 'Could not save the contact',
        message: getErrorMessage(error),
      });
    },
  });
};
