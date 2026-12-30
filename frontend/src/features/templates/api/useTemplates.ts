import { notifications } from '@mantine/notifications';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { templateKeys } from '@/features/templates/api/queryKeys';
import type { TemplateInput, TemplatesQuery } from '@/features/templates/types';
import { api } from '@/shared/api/api';
import { getErrorMessage } from '@/shared/api/api-client';

export const useGetTemplates = (query: TemplatesQuery) =>
  useQuery({
    queryKey: templateKeys.list(query),
    queryFn: ({ signal }) => api.templates.list(query, { signal }),
    placeholderData: keepPreviousData,
  });

export const useGetTemplate = (id: number | null) =>
  useQuery({
    queryKey: templateKeys.detail(id ?? 0),
    queryFn: ({ signal }) => api.templates.get(id as number, { signal }),
    enabled: id !== null,
  });

const fail = (title: string) => (error: unknown) =>
  notifications.show({ color: 'red', title, message: getErrorMessage(error) });

export const useCreateTemplate = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: TemplateInput) => api.templates.create(input),
    onSuccess: (template) => {
      queryClient.setQueryData(templateKeys.detail(template.id), template);
      void queryClient.invalidateQueries({ queryKey: templateKeys.lists() });
      notifications.show({
        color: 'teal',
        title: 'Template created',
        message: template.templateName,
      });
    },
    onError: fail('Could not create the template'),
  });
};

export const useUpdateTemplate = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, input }: { id: number; input: Partial<TemplateInput> }) =>
      api.templates.update(id, input),
    onSuccess: (template) => {
      queryClient.setQueryData(templateKeys.detail(template.id), template);
      void queryClient.invalidateQueries({ queryKey: templateKeys.lists() });
      notifications.show({
        color: 'teal',
        title: 'Template saved',
        message: template.templateName,
      });
    },
    onError: fail('Could not save the template'),
  });
};

export const useDeleteTemplate = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: number) => api.templates.remove(id),
    onSuccess: (_result, id) => {
      queryClient.removeQueries({ queryKey: templateKeys.detail(id) });
      void queryClient.invalidateQueries({ queryKey: templateKeys.lists() });
      notifications.show({
        color: 'teal',
        title: 'Template deleted',
        message: 'The template was removed.',
      });
    },
    onError: fail('Could not delete the template'),
  });
};
