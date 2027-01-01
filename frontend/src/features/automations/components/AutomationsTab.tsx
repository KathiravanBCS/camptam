import { useState } from 'react';
import { Badge, Button, Group, Modal, Stack, Switch, Text } from '@mantine/core';
import { IconPlayerPlay, IconPlus, IconTrash } from '@tabler/icons-react';
import type { ColumnDef } from '@tanstack/react-table';
import dayjs from 'dayjs';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { AppDataGrid } from '@/components/data-grid/AppDataGrid';
import {
  useAutomationRuns,
  useAutomations,
  useDecideRun,
  useRemoveAutomation,
  useRunAutomation,
  useSetAutomationEnabled,
} from '@/features/automations/api/useAutomations';
import { AutomationFormModal } from '@/features/automations/components/AutomationFormModal';
import {
  runStatusLabels,
  weekdayLabels,
  type Automation,
  type AutomationRun,
} from '@/features/automations/types';
import { useMailboxes } from '@/features/mailboxes/api/useMailboxes';

const describeSchedule = (a: Automation) =>
  a.triggerType === 'manual' || !a.schedule
    ? 'When you start it'
    : a.schedule.type === 'daily'
      ? `Every day at ${a.schedule.time}`
      : `Every ${weekdayLabels[a.schedule.weekday ?? 0]} at ${a.schedule.time}`;

function RunsModal({ automation, onClose }: { automation: Automation; onClose: () => void }) {
  const runs = useAutomationRuns(automation.id);
  const decide = useDecideRun();
  const columns: ColumnDef<AutomationRun>[] = [
    {
      id: 'scheduledFor',
      header: 'When',
      size: 170,
      accessorFn: (r) => dayjs(r.scheduledFor).format('D MMM YYYY, h:mm A'),
    },
    {
      id: 'status',
      header: 'Status',
      size: 230,
      cell: ({ row }) => <Badge variant="light">{runStatusLabels[row.original.status]}</Badge>,
    },
    { id: 'recipientCount', accessorKey: 'recipientCount', header: 'Emails', size: 80 },
    { id: 'skippedCount', accessorKey: 'skippedCount', header: 'Skipped', size: 80 },
    {
      id: 'actions',
      header: '',
      size: 190,
      cell: ({ row }) =>
        row.original.status === 'awaiting_approval' ? (
          <Group gap={4} wrap="nowrap">
            <Button
              size="compact-sm"
              loading={decide.isPending}
              onClick={() =>
                decide.mutate({ id: automation.id, runId: row.original.id, approve: true })
              }
            >
              Approve and send
            </Button>
            <Button
              size="compact-sm"
              variant="default"
              onClick={() =>
                decide.mutate({ id: automation.id, runId: row.original.id, approve: false })
              }
            >
              Reject
            </Button>
          </Group>
        ) : null,
    },
  ];

  return (
    <Modal opened onClose={onClose} title={`Runs of ${automation.name}`} size="xl">
      <AppDataGrid<AutomationRun>
        data={runs.data ?? []}
        columns={columns}
        getRowId={(row) => String(row.id)}
        loading={runs.isPending}
        enablePagination={false}
        enableExport={false}
        height={360}
      />
    </Modal>
  );
}

/** Business automations: a few named recipients, one email each, from your own mailbox. */
export function AutomationsTab() {
  const automations = useAutomations();
  const mailboxes = useMailboxes();
  const setEnabled = useSetAutomationEnabled();
  const remove = useRemoveAutomation();
  const runNow = useRunAutomation();
  const [creating, setCreating] = useState(false);
  const [viewing, setViewing] = useState<Automation | null>(null);
  const [dropping, setDropping] = useState<Automation | null>(null);
  const mine = (mailboxes.data ?? []).filter((m) => m.isOwner && m.status === 'connected');

  const columns: ColumnDef<Automation>[] = [
    { id: 'name', accessorKey: 'name', header: 'Name', size: 220 },
    { id: 'when', header: 'When', size: 220, accessorFn: describeSchedule },
    {
      id: 'recipients',
      header: 'Recipients',
      size: 100,
      accessorFn: (a) => a.recipients.length,
    },
    {
      id: 'approval',
      header: 'Approval',
      size: 110,
      accessorFn: (a) => (a.requiresApproval ? 'Required' : 'Not needed'),
    },
    {
      id: 'next',
      header: 'Next run',
      size: 170,
      accessorFn: (a) => (a.nextRunAt ? dayjs(a.nextRunAt).format('D MMM YYYY, h:mm A') : ''),
    },
    {
      id: 'enabled',
      header: 'On',
      size: 80,
      cell: ({ row }) => (
        <Switch
          size="sm"
          aria-label={`Turn ${row.original.name} on or off`}
          checked={row.original.enabled}
          onChange={(event) =>
            setEnabled.mutate({ id: row.original.id, enabled: event.currentTarget.checked })
          }
        />
      ),
    },
  ];

  return (
    <Stack gap="md">
      <Group justify="space-between" align="flex-start">
        <Text size="sm" c="dimmed" maw={640}>
          Send business emails from your own mailbox on a schedule or on demand: a few named
          recipients, one email each. Each run waits for your approval unless you turn that off. For
          big lists use campaigns.
        </Text>
        <Button
          leftSection={<IconPlus size={16} />}
          disabled={mine.length === 0}
          onClick={() => setCreating(true)}
        >
          New automation
        </Button>
      </Group>
      <AppDataGrid<Automation>
        data={automations.data ?? []}
        columns={columns}
        getRowId={(row) => String(row.id)}
        loading={automations.isPending}
        error={automations.isError ? (automations.error as Error) : null}
        onRetry={() => void automations.refetch()}
        enablePagination={false}
        enableExport={false}
        height={360}
        onRowClick={(row) => setViewing(row.original)}
        rowActions={[
          {
            label: 'Run now',
            icon: <IconPlayerPlay size={14} />,
            onClick: (a) => runNow.mutate(a.id, { onSuccess: () => setViewing(a) }),
          },
          {
            label: 'Delete',
            icon: <IconTrash size={14} />,
            color: 'red',
            onClick: (a) => setDropping(a),
          },
        ]}
      />
      {creating && <AutomationFormModal mailboxes={mine} onClose={() => setCreating(false)} />}
      {viewing && <RunsModal automation={viewing} onClose={() => setViewing(null)} />}
      {dropping && (
        <ConfirmDialog
          title="Delete automation"
          message={`Delete “${dropping.name}”? Nothing more will be sent by it.`}
          confirmLabel="Delete"
          loading={remove.isPending}
          onConfirm={() => remove.mutate(dropping.id, { onSuccess: () => setDropping(null) })}
          onClose={() => setDropping(null)}
        />
      )}
    </Stack>
  );
}
