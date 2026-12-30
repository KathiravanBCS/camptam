import { notifications } from '@mantine/notifications';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { contactKeys } from '@/features/contacts/api/queryKeys';
import { api } from '@/shared/api/api';
import { getErrorMessage } from '@/shared/api/api-client';

export const useDeleteContact = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: number) => api.contacts.remove(id),
    onSuccess: (_result, id) => {
      queryClient.removeQueries({ queryKey: contactKeys.detail(id) });
      void queryClient.invalidateQueries({ queryKey: contactKeys.lists() });
      notifications.show({
        color: 'teal',
        title: 'Contact deleted',
        message: 'The contact was removed.',
      });
    },
    onError: (error) => {
      notifications.show({
        color: 'red',
        title: 'Could not delete the contact',
        message: getErrorMessage(error),
      });
    },
  });
};
