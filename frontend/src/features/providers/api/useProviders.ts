import { notifications } from '@mantine/notifications';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ConnectionInput, SenderInput } from '@/features/providers/types';
import { api } from '@/shared/api/api';
import { getErrorMessage } from '@/shared/api/api-client';

export const providerKeys = {
  connections: ['provider-connections'] as const,
  senders: ['sender-identities'] as const,
};

const fail = (title: string) => (error: unknown) =>
  notifications.show({ color: 'red', title, message: getErrorMessage(error) });

const ok = (title: string, message?: string) =>
  notifications.show({ color: 'teal', title, message: message ?? '' });

export const useConnections = () =>
  useQuery({
    queryKey: providerKeys.connections,
    queryFn: ({ signal }) => api.providers.connections({ signal }),
  });

export const useSenders = () =>
  useQuery({
    queryKey: providerKeys.senders,
    queryFn: ({ signal }) => api.providers.senders({ signal }),
  });

function useRefreshing() {
  const queryClient = useQueryClient();

  return () => {
    void queryClient.invalidateQueries({ queryKey: providerKeys.connections });
    void queryClient.invalidateQueries({ queryKey: providerKeys.senders });
  };
}

export const useCreateConnection = () => {
  const refresh = useRefreshing();

  return useMutation({
    mutationFn: (input: ConnectionInput) => api.providers.createConnection(input),
    onSuccess: (connection) => {
      refresh();
      ok('Brevo connected', connection.accountName ?? connection.connectionName);
    },
    onError: fail('Could not connect Brevo'),
  });
};

export const useUpdateConnection = () => {
  const refresh = useRefreshing();

  return useMutation({
    mutationFn: ({ id, input }: { id: number; input: Partial<ConnectionInput> }) =>
      api.providers.updateConnection(id, input),
    onSuccess: () => {
      refresh();
      ok('Connection saved');
    },
    onError: fail('Could not save the connection'),
  });
};

export const useRemoveConnection = () => {
  const refresh = useRefreshing();

  return useMutation({
    mutationFn: (id: number) => api.providers.removeConnection(id),
    onSuccess: () => {
      refresh();
      ok('Connection removed');
    },
    onError: fail('Could not remove the connection'),
  });
};

export const useVerifyConnection = () => {
  const refresh = useRefreshing();

  return useMutation({
    mutationFn: (id: number) => api.providers.verifyConnection(id),
    onSuccess: (connection) => {
      refresh();

      if (connection.connectionStatus === 'verified') ok('The API key works');
      else
        notifications.show({
          color: 'red',
          title: 'Brevo rejected the API key',
          message: 'Replace the key in the connection.',
        });
    },
    onError: fail('Could not check the connection'),
  });
};

export const useRegisterWebhook = () => {
  const refresh = useRefreshing();

  return useMutation({
    mutationFn: (id: number) => api.providers.registerWebhook(id),
    onSuccess: () => {
      refresh();
      ok('Delivery tracking is on', 'Brevo will report deliveries, bounces and opens.');
    },
    onError: fail('Could not set up delivery tracking'),
  });
};

export const useRotateWebhookSecret = () => {
  const refresh = useRefreshing();

  return useMutation({
    mutationFn: (id: number) => api.providers.rotateWebhookSecret(id),
    onSuccess: refresh,
    onError: fail('Could not make a new secret'),
  });
};

export const useCreateSender = () => {
  const refresh = useRefreshing();

  return useMutation({
    mutationFn: (input: SenderInput) => api.providers.createSender(input),
    onSuccess: (sender) => {
      refresh();
      ok('Check your inbox', `Brevo emailed a code to ${sender.senderEmail}.`);
    },
    onError: fail('Could not add the sender'),
  });
};

export const useValidateSender = () => {
  const refresh = useRefreshing();

  return useMutation({
    mutationFn: ({ id, otp }: { id: number; otp: string }) => api.providers.validateSender(id, otp),
    onSuccess: (sender) => {
      refresh();
      ok(sender.verificationStatus === 'verified' ? 'Sender verified' : 'Code accepted');
    },
    onError: fail('Could not verify the sender'),
  });
};

export const useRefreshSender = () => {
  const refresh = useRefreshing();

  return useMutation({
    mutationFn: (id: number) => api.providers.refreshSender(id),
    onSuccess: refresh,
    onError: fail('Could not check the sender'),
  });
};

export const useRemoveSender = () => {
  const refresh = useRefreshing();

  return useMutation({
    mutationFn: (id: number) => api.providers.removeSender(id),
    onSuccess: () => {
      refresh();
      ok('Sender removed');
    },
    onError: fail('Could not remove the sender'),
  });
};
