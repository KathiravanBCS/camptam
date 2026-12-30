import { notifications } from '@mantine/notifications';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CampaignInput,
  CampaignsQuery,
  RecipientsQuery,
  SendInput,
} from '@/features/campaigns/types';
import { api } from '@/shared/api/api';
import { getErrorMessage } from '@/shared/api/api-client';

export const campaignKeys = {
  all: ['campaigns'] as const,
  lists: () => [...campaignKeys.all, 'list'] as const,
  list: (query: CampaignsQuery) => [...campaignKeys.lists(), query] as const,
  detail: (id: number) => [...campaignKeys.all, 'detail', id] as const,
  recipients: (id: number, query: RecipientsQuery) =>
    [...campaignKeys.all, 'recipients', id, query] as const,
  contactLists: ['contact-lists'] as const,
};

/** Campaigns that are still moving: the page refreshes them every few seconds. */
const liveStatuses = ['queued', 'processing', 'scheduled'];

export const useGetCampaigns = (query: CampaignsQuery) =>
  useQuery({
    queryKey: campaignKeys.list(query),
    queryFn: ({ signal }) => api.campaigns.list(query, { signal }),
    placeholderData: keepPreviousData,
    refetchInterval: (q) =>
      q.state.data?.items.some((c) => liveStatuses.includes(c.campaignStatus)) ? 5000 : false,
  });

export const useGetCampaign = (id: number | null) =>
  useQuery({
    queryKey: campaignKeys.detail(id ?? 0),
    queryFn: ({ signal }) => api.campaigns.get(id as number, { signal }),
    enabled: id !== null,
    refetchInterval: (q) =>
      q.state.data && liveStatuses.includes(q.state.data.campaignStatus) ? 5000 : false,
  });

export const useGetRecipients = (id: number | null, query: RecipientsQuery) =>
  useQuery({
    queryKey: campaignKeys.recipients(id ?? 0, query),
    queryFn: ({ signal }) => api.campaigns.recipients(id as number, query, { signal }),
    enabled: id !== null,
    placeholderData: keepPreviousData,
  });

export const useGetContactLists = () =>
  useQuery({
    queryKey: campaignKeys.contactLists,
    queryFn: ({ signal }) => api.contactLists.list({ signal }),
  });

const fail = (title: string) => (error: unknown) =>
  notifications.show({ color: 'red', title, message: getErrorMessage(error) });

function useRefreshing() {
  const queryClient = useQueryClient();

  return () => void queryClient.invalidateQueries({ queryKey: campaignKeys.all });
}

export const useCreateCampaign = () => {
  const refresh = useRefreshing();

  return useMutation({
    mutationFn: (input: CampaignInput) => api.campaigns.create(input),
    onSuccess: (campaign) => {
      refresh();
      notifications.show({
        color: 'teal',
        title: 'Draft created, nothing sent yet',
        message: `"${campaign.campaignName}" is a draft. Open its menu and choose Send to email it.`,
      });
    },
    onError: fail('Could not create the campaign'),
  });
};

export const useUpdateCampaign = () => {
  const refresh = useRefreshing();

  return useMutation({
    mutationFn: ({ id, input }: { id: number; input: Partial<CampaignInput> }) =>
      api.campaigns.update(id, input),
    onSuccess: (campaign) => {
      refresh();
      notifications.show({
        color: 'teal',
        title: 'Draft saved, nothing sent yet',
        message: `"${campaign.campaignName}" is still a draft. Open its menu and choose Send to email it.`,
      });
    },
    onError: fail('Could not save the campaign'),
  });
};

export const useDeleteCampaign = () => {
  const refresh = useRefreshing();

  return useMutation({
    mutationFn: (id: number) => api.campaigns.remove(id),
    onSuccess: () => {
      refresh();
      notifications.show({ color: 'teal', title: 'Campaign deleted', message: '' });
    },
    onError: fail('Could not delete the campaign'),
  });
};

export const useSendCampaign = () => {
  const refresh = useRefreshing();

  return useMutation({
    mutationFn: ({ id, input }: { id: number; input: SendInput }) => api.campaigns.send(id, input),
    onSuccess: (result) => {
      refresh();
      notifications.show({
        color: 'teal',
        title:
          result.campaign.campaignStatus === 'scheduled' ? 'Campaign scheduled' : 'Sending started',
        message: `${result.eligible} recipients${
          result.suppressed ? `, ${result.suppressed} left out (suppressed)` : ''
        }.`,
      });
    },
    onError: fail('Could not send the campaign'),
  });
};

export const useCampaignAction = (action: 'pause' | 'resume' | 'cancel') => {
  const refresh = useRefreshing();

  return useMutation({
    mutationFn: (id: number) => api.campaigns[action](id),
    onSuccess: refresh,
    onError: fail(`Could not ${action} the campaign`),
  });
};
