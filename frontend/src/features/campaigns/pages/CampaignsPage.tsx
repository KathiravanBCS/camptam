import { useMemo, useState } from 'react';
import { Badge, Button, Select, Text } from '@mantine/core';
import {
  IconEye,
  IconMail,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlus,
  IconSend,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import type { ColumnDef, SortingState } from '@tanstack/react-table';
import { useSearchParams } from 'react-router';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { AppDataGrid } from '@/components/data-grid/AppDataGrid';
import { useSession } from '@/features/auth/api/useSession';
import { canManageContent } from '@/features/auth/types';
import {
  useCampaignAction,
  useDeleteCampaign,
  useGetCampaigns,
} from '@/features/campaigns/api/useCampaigns';
import { CampaignDetailDrawer } from '@/features/campaigns/components/CampaignDetailDrawer';
import { CampaignFormModal } from '@/features/campaigns/components/CampaignFormModal';
import { SendCampaignModal } from '@/features/campaigns/components/SendCampaignModal';
import { readCampaignsQuery, writeCampaignsQuery } from '@/features/campaigns/campaignsQuery';
import {
  campaignSortFields,
  campaignStatusColors,
  campaignStatusLabels,
  campaignStatuses,
  type Campaign,
  type CampaignSortField,
  type CampaignStatus,
  type CampaignsQuery,
} from '@/features/campaigns/types';
import { formatDateTime } from '@/shared/lib/formatDateTime';

const dash = (
  <Text span c="dimmed">
    —
  </Text>
);

const count = (pick: (c: Campaign) => number): Partial<ColumnDef<Campaign>> => ({
  accessorFn: pick,
  enableSorting: false,
  size: 100,
  meta: { align: 'right' },
  cell: ({ getValue }) => getValue<number>().toLocaleString('en-IN'),
});

const columns: ColumnDef<Campaign>[] = [
  { id: 'campaignName', accessorKey: 'campaignName', header: 'Name', size: 240 },
  {
    id: 'campaignStatus',
    accessorKey: 'campaignStatus',
    header: 'Status',
    size: 120,
    cell: ({ row }) => (
      <Badge color={campaignStatusColors[row.original.campaignStatus]}>
        {campaignStatusLabels[row.original.campaignStatus]}
      </Badge>
    ),
  },
  {
    id: 'subject',
    accessorKey: 'subject',
    header: 'Subject',
    size: 260,
    enableSorting: false,
    cell: ({ getValue }) => getValue<string | null>() ?? dash,
  },
  {
    id: 'recipients',
    header: 'Recipients',
    ...count((c) => c.stats.recipients - c.stats.suppressed),
  },
  { id: 'sent', header: 'Sent', ...count((c) => c.stats.sent) },
  { id: 'delivered', header: 'Delivered', ...count((c) => c.stats.delivered) },
  { id: 'opened', header: 'Opened', ...count((c) => c.stats.opened) },
  { id: 'clicked', header: 'Clicked', ...count((c) => c.stats.clicked) },
  { id: 'bounced', header: 'Bounced', ...count((c) => c.stats.bounced) },
  {
    id: 'scheduledAt',
    accessorKey: 'scheduledAt',
    header: 'Scheduled for',
    size: 170,
    cell: ({ getValue }) => {
      const value = getValue<string | null>();

      return value ? formatDateTime(value) : dash;
    },
  },
  {
    id: 'startedAt',
    accessorKey: 'startedAt',
    header: 'Started',
    size: 170,
    cell: ({ getValue }) => {
      const value = getValue<string | null>();

      return value ? formatDateTime(value) : dash;
    },
  },
];

const running: CampaignStatus[] = ['scheduled', 'queued', 'processing'];

export function CampaignsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const query = readCampaignsQuery(searchParams);
  const campaigns = useGetCampaigns(query);
  const canEdit = canManageContent(useSession().data?.organization.role);
  const pause = useCampaignAction('pause');
  const resume = useCampaignAction('resume');
  const cancel = useCampaignAction('cancel');
  const remove = useDeleteCampaign();
  const [form, setForm] = useState<{ campaign?: Campaign } | null>(null);
  const [sending, setSending] = useState<Campaign | null>(null);
  const [viewing, setViewing] = useState<number | null>(null);
  const [toCancel, setToCancel] = useState<Campaign | null>(null);
  const [toDelete, setToDelete] = useState<Campaign | null>(null);

  const updateQuery = (changes: Partial<CampaignsQuery>) =>
    setSearchParams(writeCampaignsQuery({ ...query, ...changes }), { replace: true });

  const sorting = useMemo<SortingState>(
    () => [{ id: query.sort, desc: query.order === 'desc' }],
    [query.sort, query.order],
  );
  const hasFilters = Boolean(query.q || query.status);
  const is =
    (...statuses: CampaignStatus[]) =>
    (c: Campaign) =>
      statuses.includes(c.campaignStatus);

  return (
    <>
      <PageHeader
        title="Campaigns"
        description="Send an email to your contacts and follow what happens to it."
        actions={
          canEdit && (
            <Button leftSection={<IconPlus size={16} />} onClick={() => setForm({})}>
              New campaign
            </Button>
          )
        }
      />

      <AppDataGrid<Campaign>
        data={campaigns.data?.items ?? []}
        rowCount={campaigns.data?.total ?? 0}
        columns={columns}
        getRowId={(row) => String(row.id)}
        height="calc(100dvh - 250px)"
        loading={campaigns.isPending || campaigns.isPlaceholderData}
        error={campaigns.isError ? campaigns.error : null}
        onRetry={() => void campaigns.refetch()}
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
          const sort = campaignSortFields.includes(first?.id as CampaignSortField)
            ? (first.id as CampaignSortField)
            : 'createdDate';
          updateQuery({ sort, order: first && !first.desc ? 'asc' : 'desc', page: 1 });
        }}
        globalFilter={query.q ?? ''}
        onGlobalFilterChange={(value) => updateQuery({ q: value.trim() || undefined, page: 1 })}
        toolbarActions={
          <Select
            size="xs"
            w={150}
            aria-label="Filter by status"
            allowDeselect={false}
            value={query.status ?? 'ALL'}
            onChange={(value) =>
              updateQuery({
                status: !value || value === 'ALL' ? undefined : (value as CampaignStatus),
                page: 1,
              })
            }
            data={[
              { value: 'ALL', label: 'All statuses' },
              ...campaignStatuses.map((value) => ({ value, label: campaignStatusLabels[value] })),
            ]}
          />
        }
        onRowClick={(row) => setViewing(row.original.id)}
        rowActions={[
          { label: 'View results', icon: <IconEye size={14} />, onClick: (c) => setViewing(c.id) },
          ...(canEdit
            ? [
                {
                  label: 'Send',
                  icon: <IconSend size={14} />,
                  onClick: (c: Campaign) => setSending(c),
                  isHidden: (c: Campaign) => c.campaignStatus !== 'draft',
                },
                {
                  label: 'Edit',
                  icon: <IconPencil size={14} />,
                  onClick: (c: Campaign) => setForm({ campaign: c }),
                  isHidden: (c: Campaign) => c.campaignStatus !== 'draft',
                },
                {
                  label: 'Pause',
                  icon: <IconPlayerPause size={14} />,
                  onClick: (c: Campaign) => pause.mutate(c.id),
                  isHidden: (c: Campaign) => !is(...running)(c),
                },
                {
                  label: 'Resume',
                  icon: <IconPlayerPlay size={14} />,
                  onClick: (c: Campaign) => resume.mutate(c.id),
                  isHidden: (c: Campaign) => c.campaignStatus !== 'paused',
                },
                {
                  label: 'Cancel',
                  icon: <IconX size={14} />,
                  color: 'red',
                  onClick: (c: Campaign) => setToCancel(c),
                  isHidden: (c: Campaign) => !is('scheduled', 'queued', 'processing', 'paused')(c),
                },
                {
                  label: 'Delete',
                  icon: <IconTrash size={14} />,
                  color: 'red',
                  onClick: (c: Campaign) => setToDelete(c),
                  isHidden: (c: Campaign) => is(...running)(c),
                },
              ]
            : []),
        ]}
        exportOptions={{ filename: 'campaigns' }}
        renderEmpty={() =>
          hasFilters ? (
            <EmptyState
              icon={<IconMail size={36} />}
              title="No matching campaigns"
              description="No campaign matches this search or filter."
              action={
                <Button variant="light" onClick={() => setSearchParams({}, { replace: true })}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={<IconMail size={36} />}
              title="No campaigns yet"
              description="Connect Brevo in Settings, then create a campaign from a template."
              action={
                canEdit ? (
                  <Button leftSection={<IconPlus size={16} />} onClick={() => setForm({})}>
                    New campaign
                  </Button>
                ) : undefined
              }
            />
          )
        }
      />

      {form && <CampaignFormModal campaign={form.campaign} onClose={() => setForm(null)} />}
      {sending && <SendCampaignModal campaign={sending} onClose={() => setSending(null)} />}
      {viewing !== null && (
        <CampaignDetailDrawer
          campaignId={viewing}
          onClose={() => setViewing(null)}
          onSend={
            canEdit
              ? (campaign) => {
                  setViewing(null);
                  setSending(campaign);
                }
              : undefined
          }
        />
      )}
      {toCancel && (
        <ConfirmDialog
          title="Cancel campaign"
          message={`Cancel "${toCancel.campaignName}"? Emails that were not sent yet will be skipped. This cannot be undone.`}
          confirmLabel="Cancel campaign"
          loading={cancel.isPending}
          onConfirm={() => cancel.mutate(toCancel.id, { onSuccess: () => setToCancel(null) })}
          onClose={() => setToCancel(null)}
        />
      )}
      {toDelete && (
        <ConfirmDialog
          title="Delete campaign"
          message={`Delete "${toDelete.campaignName}"?`}
          confirmLabel="Delete"
          loading={remove.isPending}
          onConfirm={() => remove.mutate(toDelete.id, { onSuccess: () => setToDelete(null) })}
          onClose={() => setToDelete(null)}
        />
      )}
    </>
  );
}
