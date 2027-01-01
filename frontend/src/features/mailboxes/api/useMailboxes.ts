import { notifications } from '@mantine/notifications';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/shared/api/api';
import { getErrorMessage } from '@/shared/api/api-client';

export const mailboxKeys = {
  list: ['mailboxes'] as const,
  config: ['mailboxes', 'config'] as const,
};

const fail = (title: string) => (error: unknown) =>
  notifications.show({ color: 'red', title, message: getErrorMessage(error) });

export const useMailboxes = () =>
  useQuery({
    queryKey: mailboxKeys.list,
    queryFn: ({ signal }) => api.mailboxes.list({ signal }),
  });

export const useMailboxConfig = () =>
  useQuery({
    queryKey: mailboxKeys.config,
    queryFn: ({ signal }) => api.mailboxes.config({ signal }),
  });

/** Asks the server for the Microsoft sign-in address and sends the browser there. */
export const useConnectMicrosoft = () =>
  useMutation({
    mutationFn: (reconnectId?: number) =>
      reconnectId === undefined
        ? api.mailboxes.connectMicrosoft()
        : api.mailboxes.reconnect(reconnectId),
    onSuccess: ({ authorizationUrl }) => {
      window.location.assign(authorizationUrl);
    },
    onError: fail('Could not start the Microsoft sign-in'),
  });

export const useSetMailboxSync = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, enabled }: { id: number; enabled: boolean }) =>
      api.mailboxes.setSync(id, enabled),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: mailboxKeys.list }),
    onError: fail('Could not change synchronization'),
  });
};

export const useDisconnectMailbox = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, deleteData }: { id: number; deleteData: boolean }) =>
      api.mailboxes.disconnect(id, deleteData),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: mailboxKeys.list });
      notifications.show({
        color: 'teal',
        title: 'Mailbox disconnected',
        message: 'The stored Microsoft access was deleted.',
      });
    },
    onError: fail('Could not disconnect'),
  });
};
