import { notifications } from '@mantine/notifications';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { SendMailInput } from '@/features/mailboxes/types';
import { api } from '@/shared/api/api';
import { getErrorMessage } from '@/shared/api/api-client';

const fail = (title: string) => (error: unknown) =>
  notifications.show({ color: 'red', title, message: getErrorMessage(error) });

export const useSendMail = (mailboxId: number) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: SendMailInput) => api.mailboxes.send(mailboxId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['inbox', mailboxId, 'outbox'] });
      notifications.show({
        color: 'teal',
        title: 'Message queued',
        message: 'It is being sent from your mailbox.',
      });
    },
    onError: fail('Could not send the message'),
  });
};

export const useOutbox = (mailboxId: number | null) =>
  useQuery({
    queryKey: ['inbox', mailboxId, 'outbox'],
    enabled: mailboxId !== null,
    queryFn: ({ signal }) => api.mailboxes.outbox(mailboxId as number, { signal }),
    // Keeps checking while something is still on its way.
    refetchInterval: (query) =>
      query.state.data?.some(
        (m) => m.state === 'queued' || m.state === 'submitting' || m.state === 'unknown',
      )
        ? 5000
        : false,
  });

export const useAiConsent = (mailboxId: number | null) =>
  useQuery({
    queryKey: ['inbox', mailboxId, 'ai-consent'],
    enabled: mailboxId !== null,
    queryFn: ({ signal }) => api.mailboxes.aiConsent(mailboxId as number, { signal }),
  });

export const useGrantAi = (mailboxId: number) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (consent: { consentVersion: string; consentTextHash: string }) =>
      api.mailboxes.grantAi(mailboxId, consent),
    onSuccess: () =>
      void queryClient.invalidateQueries({ queryKey: ['inbox', mailboxId, 'ai-consent'] }),
    onError: fail('Could not save your choice'),
  });
};

export const useWithdrawAi = (mailboxId: number) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (deleteInsights: boolean) => api.mailboxes.withdrawAi(mailboxId, deleteInsights),
    onSuccess: () =>
      void queryClient.invalidateQueries({ queryKey: ['inbox', mailboxId, 'ai-consent'] }),
    onError: fail('Could not turn AI off'),
  });
};

export const useAnalyzeMessage = (mailboxId: number) =>
  useMutation({
    mutationFn: (messageId: string) => api.mailboxes.analyze(mailboxId, messageId),
    onError: fail('AI could not read this message'),
  });

export const useReplyDraft = (mailboxId: number) =>
  useMutation({
    mutationFn: ({ messageId, instruction }: { messageId: string; instruction?: string }) =>
      api.mailboxes.replyDraft(mailboxId, messageId, instruction),
    onError: fail('AI could not write a reply'),
  });

export const useSetOrganizationAi = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ enabled, reviewed }: { enabled: boolean; reviewed: boolean }) =>
      api.mailSettings.setAi(enabled, reviewed),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['inbox'] }),
    onError: fail('Could not change the AI setting'),
  });
};
