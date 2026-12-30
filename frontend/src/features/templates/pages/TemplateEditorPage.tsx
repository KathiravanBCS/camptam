import { useState } from 'react';
import { Alert, Button, Card, Group, Select, Stack, Text, TextInput } from '@mantine/core';
import { useForm } from '@mantine/form';
import { IconArrowLeft } from '@tabler/icons-react';
import { Link, useNavigate, useParams } from 'react-router';
import { NotFoundPage } from '@/components/NotFoundPage';
import { PageHeader } from '@/components/PageHeader';
import { PageLoader } from '@/components/PageLoader';
import { QueryErrorAlert } from '@/components/QueryErrorAlert';
import { useSession } from '@/features/auth/api/useSession';
import { canManageContent } from '@/features/auth/types';
import {
  useCreateTemplate,
  useGetTemplate,
  useUpdateTemplate,
} from '@/features/templates/api/useTemplates';
import { TemplateEditor } from '@/features/templates/components/TemplateEditor';
import {
  templateCategories,
  templateCategoryLabels,
  templateStatuses,
  templateStatusLabels,
  type Template,
  type TemplateCategory,
  type TemplateStatus,
} from '@/features/templates/types';
import { ApiError } from '@/shared/api/api-client';
import { parseRouteId } from '@/shared/lib/parseRouteId';

function TemplateForm({ template, canEdit }: { template?: Template; canEdit: boolean }) {
  const navigate = useNavigate();
  const create = useCreateTemplate();
  const update = useUpdateTemplate();
  const [html, setHtml] = useState(template?.htmlContent ?? '');
  const saving = create.isPending || update.isPending;

  // Limits mirror the backend's CreateTemplateDto.
  const form = useForm({
    mode: 'uncontrolled',
    initialValues: {
      templateName: template?.templateName ?? '',
      subject: template?.subject ?? '',
      category: (template?.category ?? 'marketing') as TemplateCategory,
      status: (template?.status ?? 'draft') as TemplateStatus,
    },
    validate: {
      templateName: (value) =>
        !value.trim()
          ? 'Enter a name for the template'
          : value.trim().length > 200
            ? 'Use at most 200 characters'
            : null,
      subject: (value) => (value.trim().length > 998 ? 'Use at most 998 characters' : null),
    },
  });

  const handleSubmit = form.onSubmit((values) => {
    const subject = values.subject.trim();

    if (!template) {
      create.mutate(
        {
          templateName: values.templateName.trim(),
          subject: subject || undefined,
          htmlContent: html,
          category: values.category,
          status: values.status,
        },
        { onSuccess: (created) => void navigate(`/templates/${created.id}`, { replace: true }) },
      );
      return;
    }

    update.mutate({
      id: template.id,
      input: {
        templateName: values.templateName.trim(),
        subject: subject || undefined,
        htmlContent: html,
        category: values.category,
        status: values.status,
      },
    });
  });

  return (
    <form noValidate onSubmit={handleSubmit}>
      <Stack gap="md">
        <Card withBorder padding="lg">
          <Stack gap="sm">
            <Group grow align="flex-start">
              <TextInput
                label="Template name"
                required
                disabled={!canEdit}
                key={form.key('templateName')}
                {...form.getInputProps('templateName')}
              />
              <Select
                label="Category"
                allowDeselect={false}
                disabled={!canEdit}
                data={templateCategories.map((value) => ({
                  value,
                  label: templateCategoryLabels[value],
                }))}
                key={form.key('category')}
                {...form.getInputProps('category')}
              />
              <Select
                label="Status"
                allowDeselect={false}
                disabled={!canEdit}
                data={templateStatuses.map((value) => ({
                  value,
                  label: templateStatusLabels[value],
                }))}
                key={form.key('status')}
                {...form.getInputProps('status')}
              />
            </Group>
            <TextInput
              label="Email subject"
              disabled={!canEdit}
              key={form.key('subject')}
              {...form.getInputProps('subject')}
            />
          </Stack>
        </Card>

        <TemplateEditor value={html} onChange={setHtml} readOnly={!canEdit} />

        {template && (
          <Text fz="xs" c="dimmed">
            {template.uniqueCode} · {template.versionCount}{' '}
            {template.versionCount === 1 ? 'version' : 'versions'} saved. A new version is kept each
            time the subject or the body changes.
          </Text>
        )}

        {canEdit && (
          <Group justify="flex-end">
            <Button variant="default" component={Link} to="/templates" disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              {template ? 'Save template' : 'Create template'}
            </Button>
          </Group>
        )}
      </Stack>
    </form>
  );
}

/** One page for /templates/new and /templates/:id. */
export function TemplateEditorPage() {
  const { id: idParam } = useParams();
  const isNew = idParam === undefined;
  const id = isNew ? null : parseRouteId(idParam);
  const canEdit = canManageContent(useSession().data?.organization.role);
  const template = useGetTemplate(id);

  const back = (
    <Button
      variant="subtle"
      component={Link}
      to="/templates"
      leftSection={<IconArrowLeft size={16} />}
    >
      All templates
    </Button>
  );

  if (!isNew && id === null) return <NotFoundPage />;

  if (!isNew) {
    if (template.isPending) return <PageLoader />;
    if (template.isError) {
      return template.error instanceof ApiError && template.error.status === 404 ? (
        <NotFoundPage />
      ) : (
        <QueryErrorAlert error={template.error} onRetry={() => void template.refetch()} />
      );
    }
  }

  return (
    <>
      <PageHeader
        title={isNew ? 'New template' : (template.data?.templateName ?? 'Template')}
        description={isNew ? 'Design an email you can reuse in campaigns.' : undefined}
        actions={back}
      />
      {!isNew && !canEdit && (
        <Alert color="gray" variant="light" mb="md">
          You can view this template. Owners, admins and managers can change it.
        </Alert>
      )}
      <TemplateForm key={template.data?.id ?? 'new'} template={template.data} canEdit={canEdit} />
    </>
  );
}
