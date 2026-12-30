import { useMemo, useState } from 'react';
import { Badge, Button, Group, Select, Text } from '@mantine/core';
import { IconPencil, IconPlus, IconTemplate, IconTrash } from '@tabler/icons-react';
import type { ColumnDef, SortingState } from '@tanstack/react-table';
import { useNavigate, useSearchParams } from 'react-router';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { AppDataGrid } from '@/components/data-grid/AppDataGrid';
import { useSession } from '@/features/auth/api/useSession';
import { canManageContent } from '@/features/auth/types';
import { useDeleteTemplate, useGetTemplates } from '@/features/templates/api/useTemplates';
import { readTemplatesQuery, writeTemplatesQuery } from '@/features/templates/templatesQuery';
import {
  templateCategories,
  templateCategoryLabels,
  templateSortFields,
  templateStatusColors,
  templateStatusLabels,
  templateStatuses,
  type TemplateCategory,
  type TemplateSortField,
  type TemplateStatus,
  type TemplateSummary,
  type TemplatesQuery,
} from '@/features/templates/types';
import { formatDate } from '@/shared/lib/formatDate';

const columns: ColumnDef<TemplateSummary>[] = [
  { id: 'templateName', accessorKey: 'templateName', header: 'Name', size: 260 },
  {
    id: 'subject',
    accessorKey: 'subject',
    header: 'Subject',
    size: 300,
    enableSorting: false,
    cell: ({ getValue }) =>
      getValue<string | null>() ?? (
        <Text span c="dimmed">
          —
        </Text>
      ),
  },
  {
    id: 'category',
    accessorKey: 'category',
    header: 'Category',
    size: 150,
    cell: ({ row }) => templateCategoryLabels[row.original.category],
  },
  {
    id: 'status',
    accessorKey: 'status',
    header: 'Status',
    size: 130,
    cell: ({ row }) => (
      <Badge color={templateStatusColors[row.original.status]}>
        {templateStatusLabels[row.original.status]}
      </Badge>
    ),
  },
  {
    id: 'modifiedDate',
    header: 'Updated',
    size: 130,
    accessorFn: (row) => row.updatedAt ?? row.createdAt,
    cell: ({ getValue }) => formatDate(getValue<string>()),
  },
];

export function TemplatesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const query = readTemplatesQuery(searchParams);
  const templates = useGetTemplates(query);
  const deleteTemplate = useDeleteTemplate();
  const canEdit = canManageContent(useSession().data?.organization.role);
  const [toDelete, setToDelete] = useState<TemplateSummary | null>(null);

  const updateQuery = (changes: Partial<TemplatesQuery>) =>
    setSearchParams(writeTemplatesQuery({ ...query, ...changes }), { replace: true });

  const sorting = useMemo<SortingState>(
    () => [{ id: query.sort, desc: query.order === 'desc' }],
    [query.sort, query.order],
  );

  const hasFilters = Boolean(query.q || query.status || query.category);
  const open = (id: number) => void navigate(`/templates/${id}`);

  return (
    <>
      <PageHeader
        title="Templates"
        description="Reusable email designs for festivals, offers and newsletters."
        actions={
          canEdit && (
            <Button
              leftSection={<IconPlus size={16} />}
              onClick={() => void navigate('/templates/new')}
            >
              New template
            </Button>
          )
        }
      />

      <AppDataGrid<TemplateSummary>
        data={templates.data?.items ?? []}
        rowCount={templates.data?.total ?? 0}
        columns={columns}
        getRowId={(row) => String(row.id)}
        height="calc(100dvh - 250px)"
        loading={templates.isPending || templates.isPlaceholderData}
        error={templates.isError ? templates.error : null}
        onRetry={() => void templates.refetch()}
        manualPagination
        manualSorting
        manualFiltering
        enableGlobalFilter
        enableMultiSort={false}
        pagination={{ pageIndex: query.page - 1, pageSize: query.pageSize }}
        onPaginationChange={({ pageIndex, pageSize }) =>
          updateQuery({ page: pageSize === query.pageSize ? pageIndex + 1 : 1, pageSize })
        }
        sorting={sorting}
        onSortingChange={(next) => {
          const [first] = next;
          const sort = templateSortFields.includes(first?.id as TemplateSortField)
            ? (first.id as TemplateSortField)
            : 'modifiedDate';
          updateQuery({ sort, order: first && !first.desc ? 'asc' : 'desc', page: 1 });
        }}
        globalFilter={query.q ?? ''}
        onGlobalFilterChange={(value) => updateQuery({ q: value.trim() || undefined, page: 1 })}
        toolbarActions={
          <Group gap="xs" wrap="nowrap">
            <Select
              size="xs"
              w={150}
              aria-label="Filter by category"
              allowDeselect={false}
              value={query.category ?? 'ALL'}
              onChange={(value) =>
                updateQuery({
                  category: !value || value === 'ALL' ? undefined : (value as TemplateCategory),
                  page: 1,
                })
              }
              data={[
                { value: 'ALL', label: 'All categories' },
                ...templateCategories.map((value) => ({
                  value,
                  label: templateCategoryLabels[value],
                })),
              ]}
            />
            <Select
              size="xs"
              w={140}
              aria-label="Filter by status"
              allowDeselect={false}
              value={query.status ?? 'ALL'}
              onChange={(value) =>
                updateQuery({
                  status: !value || value === 'ALL' ? undefined : (value as TemplateStatus),
                  page: 1,
                })
              }
              data={[
                { value: 'ALL', label: 'All statuses' },
                ...templateStatuses.map((value) => ({ value, label: templateStatusLabels[value] })),
              ]}
            />
          </Group>
        }
        onRowClick={(row) => open(row.original.id)}
        rowActions={[
          {
            label: canEdit ? 'Edit' : 'View',
            icon: <IconPencil size={14} />,
            onClick: (t) => open(t.id),
          },
          ...(canEdit
            ? [
                {
                  label: 'Delete',
                  icon: <IconTrash size={14} />,
                  color: 'red',
                  onClick: (template: TemplateSummary) => setToDelete(template),
                },
              ]
            : []),
        ]}
        exportOptions={{ filename: 'templates' }}
        renderEmpty={() =>
          hasFilters ? (
            <EmptyState
              icon={<IconTemplate size={36} />}
              title="No matching templates"
              description="No template matches this search or filter."
              action={
                <Button variant="light" onClick={() => setSearchParams({}, { replace: true })}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={<IconTemplate size={36} />}
              title="No templates yet"
              description="Design an email once and reuse it in every campaign."
              action={
                canEdit ? (
                  <Button
                    leftSection={<IconPlus size={16} />}
                    onClick={() => void navigate('/templates/new')}
                  >
                    New template
                  </Button>
                ) : undefined
              }
            />
          )
        }
      />

      {toDelete !== null && (
        <ConfirmDialog
          title="Delete template"
          message={`Delete "${toDelete.templateName}"? Campaigns that already used it keep their copy.`}
          confirmLabel="Delete"
          loading={deleteTemplate.isPending}
          onConfirm={() =>
            deleteTemplate.mutate(toDelete.id, { onSuccess: () => setToDelete(null) })
          }
          onClose={() => setToDelete(null)}
        />
      )}
    </>
  );
}
