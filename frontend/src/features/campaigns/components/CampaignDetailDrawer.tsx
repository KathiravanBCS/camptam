import { useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Drawer,
  Group,
  Paper,
  Select,
  SimpleGrid,
  Stack,
  Text,
} from '@mantine/core';
import type { ColumnDef } from '@tanstack/react-table';
import { AppDataGrid } from '@/components/data-grid/AppDataGrid';
import { useGetCampaign, useGetRecipients } from '@/features/campaigns/api/useCampaigns';
import {
  campaignStatusColors,
  campaignStatusLabels,
  recipientStatuses,
  type Campaign,
  type CampaignRecipient,
} from '@/features/campaigns/types';
import { formatDateTime } from '@/shared/lib/formatDateTime';

const dash = (
  <Text span c="dimmed">
    —
  </Text>
);

const when = ({ getValue }: { getValue: () => unknown }) => {
  const value = getValue() as string | null;

  return value ? formatDateTime(value) : dash;
};

const reasonCell = ({ getValue }: { getValue: () => unknown }) => {
  const value = getValue() as string | null;

  return value ? <Text fz="xs">{value}</Text> : dash;
};

const columns: ColumnDef<CampaignRecipient>[] = [
  { id: 'email', accessorKey: 'email', header: 'Email', size: 260, enableSorting: false },
  {
    id: 'status',
    accessorKey: 'status',
    header: 'Status',
    size: 130,
    enableSorting: false,
    cell: ({ row }) => <Badge variant="light">{row.original.status}</Badge>,
  },
  {
    id: 'failureReason',
    accessorKey: 'failureReason',
    header: 'Reason',
    size: 280,
    enableSorting: false,
    cell: reasonCell,
  },
  {
    id: 'sentAt',
    accessorKey: 'sentAt',
    header: 'Sent',
    size: 150,
    enableSorting: false,
    cell: when,
  },
  {
    id: 'deliveredAt',
    accessorKey: 'deliveredAt',
    header: 'Delivered',
    size: 150,
    enableSorting: false,
    cell: when,
  },
  {
    id: 'openedAt',
    accessorKey: 'openedAt',
    header: 'Opened',
    size: 150,
    enableSorting: false,
    cell: when,
  },
  {
    id: 'clickedAt',
    accessorKey: 'clickedAt',
    header: 'Clicked',
    size: 150,
    enableSorting: false,
    cell: when,
  },
  {
    id: 'bouncedAt',
    accessorKey: 'bouncedAt',
    header: 'Bounced',
    size: 150,
    enableSorting: false,
    cell: when,
  },
];

function Stat({ label, value, of }: { label: string; value: number; of?: number }) {
  const percent = of ? ` · ${Math.round((value / of) * 100)}%` : '';

  return (
    <Paper withBorder p="sm" radius="md">
      <Text fz="xs" c="dimmed" tt="uppercase">
        {label}
      </Text>
      <Text fz={22} fw={600}>
        {value.toLocaleString('en-IN')}
        <Text span fz="xs" c="dimmed">
          {percent}
        </Text>
      </Text>
    </Paper>
  );
}

/** Delivery numbers and the per-recipient outcome of one campaign. */
export function CampaignDetailDrawer({
  campaignId,
  onClose,
  onSend,
}: {
  campaignId: number;
  onClose: () => void;
  /** Opens the send dialog for a draft; leave out when the person cannot send. */
  onSend?: (campaign: Campaign) => void;
}) {
  const campaign = useGetCampaign(campaignId).data;
  const [status, setStatus] = useState<string | null>(null);
  const [paging, setPaging] = useState({ pageIndex: 0, pageSize: 20 });
  const recipients = useGetRecipients(campaignId, {
    page: paging.pageIndex + 1,
    pageSize: paging.pageSize,
    status: status ?? undefined,
  });
  const stats = campaign?.stats;
  const sent = stats?.sent ?? 0;

  return (
    <Drawer
      opened
      onClose={onClose}
      position="right"
      size="min(900px, 100%)"
      title={
        <Group gap="xs">
          <Text fw={600}>{campaign?.campaignName ?? 'Campaign'}</Text>
          {campaign && (
            <Badge color={campaignStatusColors[campaign.campaignStatus]}>
              {campaignStatusLabels[campaign.campaignStatus]}
            </Badge>
          )}
        </Group>
      }
    >
      <Stack gap="md">
        {campaign?.campaignStatus === 'draft' && (
          <Alert color="yellow" title="Not sent yet">
            This campaign is still a draft: no email has gone out.
            {onSend && (
              <Group mt="xs">
                <Button size="xs" onClick={() => onSend(campaign)}>
                  Send…
                </Button>
              </Group>
            )}
          </Alert>
        )}
        {campaign?.campaignStatus === 'failed' && (
          <Alert color="red" title="Sending failed">
            No email was accepted by the provider. The Reason column shows why for each address.
          </Alert>
        )}
        {campaign && campaign.stats.failed > 0 && campaign.campaignStatus !== 'failed' && (
          <Alert color="orange" title={`${campaign.stats.failed} email(s) were not accepted`}>
            Filter by "failed" below to see the provider's reason for each.
          </Alert>
        )}
        {campaign?.subject && <Text c="dimmed">Subject: {campaign.subject}</Text>}
        {stats && (
          <SimpleGrid cols={{ base: 2, sm: 4 }}>
            <Stat label="Recipients" value={stats.recipients - stats.suppressed} />
            <Stat label="Sent" value={stats.sent} />
            <Stat label="Delivered" value={stats.delivered} of={sent} />
            <Stat label="Opened" value={stats.opened} of={sent} />
            <Stat label="Clicked" value={stats.clicked} of={sent} />
            <Stat label="Bounced" value={stats.bounced} of={sent} />
            <Stat label="Unsubscribed" value={stats.unsubscribed} of={sent} />
            <Stat label="Complaints" value={stats.complained} of={sent} />
            {stats.failed > 0 && <Stat label="Failed to send" value={stats.failed} />}
            {stats.suppressed > 0 && (
              <Stat label="Left out (suppressed)" value={stats.suppressed} />
            )}
          </SimpleGrid>
        )}
        <AppDataGrid<CampaignRecipient>
          data={recipients.data?.items ?? []}
          rowCount={recipients.data?.total ?? 0}
          columns={columns}
          getRowId={(row) => String(row.id)}
          height={460}
          loading={recipients.isPending || recipients.isPlaceholderData}
          error={recipients.isError ? recipients.error : null}
          onRetry={() => void recipients.refetch()}
          enableSorting={false}
          manualPagination
          pagination={paging}
          onPaginationChange={(next) =>
            setPaging(
              next.pageSize === paging.pageSize ? next : { pageIndex: 0, pageSize: next.pageSize },
            )
          }
          toolbarActions={
            <Select
              size="xs"
              w={160}
              aria-label="Filter by status"
              placeholder="All statuses"
              clearable
              value={status}
              onChange={(value) => {
                setStatus(value);
                setPaging({ ...paging, pageIndex: 0 });
              }}
              data={recipientStatuses.map((value) => ({ value, label: value }))}
            />
          }
          exportOptions={{ filename: 'campaign-recipients' }}
        />
      </Stack>
    </Drawer>
  );
}
