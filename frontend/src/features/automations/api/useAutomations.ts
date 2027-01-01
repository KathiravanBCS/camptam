import { notifications } from '@mantine/notifications';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateAutomationInput } from '@/features/automations/types';
import { api } from '@/shared/api/api';
import { getErrorMessage } from '@/shared/api/api-client';

export const automationKeys = {
  list: ['automations'] as const,
  runs: (id: number | null) => ['automations', id, 'runs'] as const,
};

const fail = (title: string) => (error: unknown) =>
  notifications.show({ color: 'red', title, message: getErrorMessage(error) });

export const useAutomations = () =>
  useQuery({
    queryKey: automationKeys.list,
    queryFn: ({ signal }) => api.automations.list({ signal }),
  });

export const useAutomationRuns = (id: number | null) =>
  useQuery({
    queryKey: automationKeys.runs(id),
    enabled: id !== null,
    queryFn: ({ signal }) => api.automations.runs(id as number, { signal }),
  });

export const useCreateAutomation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: CreateAutomationInput) => api.automations.create(input),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: automationKeys.list }),
    onError: fail('Could not create the automation'),
  });
};

export const useSetAutomationEnabled = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, enabled }: { id: number; enabled: boolean }) =>
      api.automations.setEnabled(id, enabled),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: automationKeys.list }),
    onError: fail('Could not change the automation'),
  });
};

export const useRemoveAutomation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: number) => api.automations.remove(id),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: automationKeys.list }),
    onError: fail('Could not delete the automation'),
  });
};

export const useRunAutomation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: number) => api.automations.runNow(id),
    onSuccess: (_run, id) =>
      void queryClient.invalidateQueries({ queryKey: automationKeys.runs(id) }),
    onError: fail('Could not start the run'),
  });
};

export const useDecideRun = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, runId, approve }: { id: number; runId: number; approve: boolean }) =>
      approve ? api.automations.approve(id, runId) : api.automations.reject(id, runId),
    onSuccess: (_run, { id }) =>
      void queryClient.invalidateQueries({ queryKey: automationKeys.runs(id) }),
    onError: fail('Could not save your decision'),
  });
};
