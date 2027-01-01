import { useEffect, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  Group,
  Modal,
  Stack,
  Switch,
  Text,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconBrandWindows, IconPlugConnectedX, IconRefresh } from '@tabler/icons-react';
import type { ColumnDef } from '@tanstack/react-table';
import { useSearchParams } from 'react-router';
import { useSetOrganizationAi } from '@/features/inbox/api/useMailActions';
import { AppDataGrid } from '@/components/data-grid/AppDataGrid';
import {
  useConnectMicrosoft,
  useDisconnectMailbox,
  useMailboxConfig,
  useMailboxes,
  useSetMailboxSync,
} from '@/features/mailboxes/api/useMailboxes';
import {
  mailboxErrorMessages,
  mailboxStatusColors,
  type Mailbox,
} from '@/features/mailboxes/types';

/** Connect, reconnect, pause and disconnect Microsoft mailboxes. Nothing is read until sync is switched on. */
export function MailboxesTab({
  canConnect,
  canAdminister = false,
}: {
  canConnect: boolean;
  canAdminister?: boolean;
}) {
  const mailboxes = useMailboxes();
  const config = useMailboxConfig();
  const connect = useConnectMicrosoft();
  const setSync = useSetMailboxSync();
  const disconnect = useDisconnectMailbox();
  const [dropping, setDropping] = useState<Mailbox | null>(null);
  const [deleteCopies, setDeleteCopies] = useState(true);
  const [aiReviewed, setAiReviewed] = useState(false);
  const setOrgAi = useSetOrganizationAi();
  const [searchParams, setSearchParams] = useSearchParams();
  const returned = searchParams.get('mailbox');
  const errorCode = searchParams.get('mailbox_error');

  // Microsoft sends the browser back with ?mailbox=connected or ?mailbox_error=<code>; show it once.
  useEffect(() => {
    if (!returned && !errorCode) return;

    if (returned === 'connected') {
      notifications.show({
        color: 'teal',
        title: 'Mailbox connected',
        message: 'Turn on synchronization when you are ready. Nothing is read until you do.',
      });
      void mailboxes.refetch();
    }

    const next = new URLSearchParams(searchParams);
    next.delete('mailbox');
    next.delete('mailbox_error');
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once for the returned address
  }, []);

  const columns: ColumnDef<Mailbox>[] = [
    {
      id: 'emailAddress',
      accessorKey: 'emailAddress',
      header: 'Mailbox',
      size: 260,
      enableSorting: false,
    },
    {
      id: 'accountKind',
      header: 'Account',
      size: 110,
      enableSorting: false,
      accessorFn: (row) => (row.accountKind === 'work' ? 'Work or school' : 'Personal'),
    },
    {
      id: 'status',
      header: 'Status',
      size: 140,
      enableSorting: false,
      cell: ({ row }) => (
        <Badge color={mailboxStatusColors[row.original.status]}>
          {row.original.status.replace('_', ' ')}
        </Badge>
      ),
    },
    {
      id: 'sync',
      header: 'Synchronization',
      size: 170,
      enableSorting: false,
      cell: ({ row }) => (
        <Switch
          checked={row.original.syncEnabled}
          disabled={
            !row.original.isOwner || row.original.status !== 'connected' || setSync.isPending
          }
          onChange={(event) =>
            setSync.mutate({ id: row.original.id, enabled: event.currentTarget.checked })
          }
          label={row.original.syncEnabled ? 'On' : 'Off'}
        />
      ),
    },
    {
      id: 'owner',
      header: 'Owner',
      size: 90,
      enableSorting: false,
      accessorFn: (row) => (row.isOwner ? 'You' : 'Colleague'),
    },
  ];

  const list = mailboxes.data ?? [];
  const enabled = config.data?.microsoftEnabled ?? false;

  return (
    <Stack>
      {errorCode && (
        <Alert color="red" title="The mailbox was not connected">
          {mailboxErrorMessages[errorCode] ?? mailboxErrorMessages.sign_in_failed}
        </Alert>
      )}
      <Group justify="space-between">
        <div>
          <Title order={4}>Microsoft mailboxes</Title>
          <Text size="sm" c="dimmed">
            Connect your own Outlook or Microsoft 365 mailbox. CampTam asks Microsoft for permission
            to read and send mail as you; you can disconnect at any time.
          </Text>
        </div>
        {canConnect && (
          <Button
            leftSection={<IconBrandWindows size={16} />}
            loading={connect.isPending}
            disabled={!enabled}
            onClick={() => connect.mutate(undefined)}
          >
            Connect Microsoft
          </Button>
        )}
      </Group>
      {config.data && !enabled && (
        <Alert color="yellow">Microsoft mailboxes are not set up on this server yet.</Alert>
      )}
      <AppDataGrid<Mailbox>
        data={list}
        columns={columns}
        getRowId={(row) => String(row.id)}
        height={260}
        loading={mailboxes.isPending}
        error={mailboxes.isError ? mailboxes.error : null}
        onRetry={() => void mailboxes.refetch()}
        enableGlobalFilter={false}
        enablePagination={false}
        enableExport={false}
        rowActions={[
          {
            label: 'Sign in again',
            icon: <IconRefresh size={14} />,
            onClick: (m) => connect.mutate(m.id),
            isHidden: (m) => !m.isOwner,
          },
          {
            label: 'Disconnect',
            icon: <IconPlugConnectedX size={14} />,
            color: 'red',
            onClick: (m) => setDropping(m),
            isHidden: (m) => !m.isOwner,
          },
        ]}
      />
      {canAdminister && (
        <Stack gap="xs" mt="md">
          <Title order={5}>AI help for mail</Title>
          <Text size="sm" c="dimmed" maw={640}>
            Lets people who agree for their own mailbox get summaries, priorities and reply drafts.
            The text of the messages they choose is sent to the AI provider (Groq). Only turn it on
            after you have read the provider’s terms on data storage and model training.
          </Text>
          <Checkbox
            label="I have reviewed the AI provider’s data terms"
            checked={aiReviewed}
            onChange={(event) => setAiReviewed(event.currentTarget.checked)}
          />
          <Group>
            <Button
              size="sm"
              disabled={!aiReviewed}
              loading={setOrgAi.isPending}
              onClick={() => setOrgAi.mutate({ enabled: true, reviewed: aiReviewed })}
            >
              Turn on for the organization
            </Button>
            <Button
              size="sm"
              variant="default"
              loading={setOrgAi.isPending}
              onClick={() => setOrgAi.mutate({ enabled: false, reviewed: false })}
            >
              Turn off
            </Button>
          </Group>
        </Stack>
      )}
      {dropping && (
        <Modal opened onClose={() => setDropping(null)} title="Disconnect mailbox" centered>
          <Stack>
            <Text size="sm">
              Disconnect {dropping.emailAddress}? CampTam forgets the Microsoft access, stops
              synchronizing and switches off its automations. You can also remove CampTam in your
              Microsoft account’s app permissions.
            </Text>
            <Checkbox
              label="Also delete the copies CampTam made (message headers and AI results)"
              checked={deleteCopies}
              onChange={(event) => setDeleteCopies(event.currentTarget.checked)}
            />
            <Group justify="flex-end">
              <Button
                variant="default"
                onClick={() => setDropping(null)}
                disabled={disconnect.isPending}
              >
                Cancel
              </Button>
              <Button
                color="red"
                loading={disconnect.isPending}
                onClick={() =>
                  disconnect.mutate(
                    { id: dropping.id, deleteData: deleteCopies },
                    { onSuccess: () => setDropping(null) },
                  )
                }
              >
                Disconnect
              </Button>
            </Group>
          </Stack>
        </Modal>
      )}
    </Stack>
  );
}
