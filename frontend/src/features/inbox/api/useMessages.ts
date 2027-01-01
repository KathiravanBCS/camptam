import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type { MessagesQuery } from '@/features/mailboxes/types';
import { api } from '@/shared/api/api';
import { ApiError } from '@/shared/api/api-client';

export const inboxKeys = {
  messages: (mailboxId: number | null, query: Omit<MessagesQuery, 'cursor'>) =>
    ['inbox', mailboxId, 'messages', query] as const,
  message: (mailboxId: number | null, messageId: string | null) =>
    ['inbox', mailboxId, 'message', messageId] as const,
};

/** True when Microsoft no longer accepts the saved sign-in and the person must reconnect. */
export const needsReconnect = (error: unknown) =>
  error instanceof ApiError &&
  error.status === 409 &&
  typeof error.body === 'object' &&
  error.body !== null &&
  'code' in error.body &&
  error.body.code === 'mailbox_reauth_required';

const retryUnlessClientError = (count: number, error: unknown) =>
  !(error instanceof ApiError && error.status < 500) && count < 1;

export const useMessages = (mailboxId: number | null, query: Omit<MessagesQuery, 'cursor'>) =>
  useInfiniteQuery({
    queryKey: inboxKeys.messages(mailboxId, query),
    enabled: mailboxId !== null,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      api.mailboxes.messages(mailboxId as number, { ...query, cursor: pageParam }, { signal }),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    staleTime: 30_000,
    retry: retryUnlessClientError,
  });

export const useMessage = (mailboxId: number | null, messageId: string | null) =>
  useQuery({
    queryKey: inboxKeys.message(mailboxId, messageId),
    enabled: mailboxId !== null && messageId !== null,
    queryFn: ({ signal }) =>
      api.mailboxes.message(mailboxId as number, messageId as string, { signal }),
    staleTime: 60_000,
    retry: retryUnlessClientError,
  });
