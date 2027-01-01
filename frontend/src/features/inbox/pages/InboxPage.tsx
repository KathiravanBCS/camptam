import { useMemo, useState } from 'react';
import { Alert, Badge, Button, Group, SegmentedControl, Select, Switch, Text } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import {
  IconAlertCircle,
  IconInbox,
  IconMailOff,
  IconPaperclip,
  IconPencil,
} from '@tabler/icons-react';
import type { ColumnDef } from '@tanstack/react-table';
import dayjs from 'dayjs';
import { Link } from 'react-router';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { AppDataGrid } from '@/components/data-grid/AppDataGrid';
import { ComposeModal } from '@/features/inbox/components/ComposeModal';
import { MessageDrawer } from '@/features/inbox/components/MessageDrawer';
import { needsReconnect, useMessages } from '@/features/inbox/api/useMessages';
import { useConnectMicrosoft, useMailboxes } from '@/features/mailboxes/api/useMailboxes';
import { mailFolderLabels, type MailFolder, type MessageSummary } from '@/features/mailboxes/types';

const folders = Object.keys(mailFolderLabels) as MailFolder[];

const sender = (row: MessageSummary, folder: MailFolder) => {
  const person = folder === 'inbox' ? row.from : row.to[0];

  return person?.name || person?.email || '';
};

const whenLabel = (value: string | null) => {
  if (!value) return '';
  const date = dayjs(value);

  return date.isSame(dayjs(), 'day') ? date.format('h:mm A') : date.format('D MMM YYYY');
};

export function InboxPage() {
  const mailboxes = useMailboxes();
  const connect = useConnectMicrosoft();
  const [chosenId, setChosenId] = useState<number | null>(null);
  const [folder, setFolder] = useState<MailFolder>('inbox');
  const [search, setSearch] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const [debouncedSearch] = useDebouncedValue(search.trim(), 400);

  const usable = useMemo(
    () =>
      (mailboxes.data ?? []).filter(
        (mailbox) => mailbox.isOwner && mailbox.status !== 'disconnected',
      ),
    [mailboxes.data],
  );
  const mailbox = usable.find((item) => item.id === chosenId) ?? usable[0] ?? null;
  const mailboxId = mailbox && mailbox.status !== 'needs_reauth' ? mailbox.id : null;

  const messages = useMessages(mailboxId, {
    folder,
    q: debouncedSearch || undefined,
    unread: unreadOnly || undefined,
  });
  const rows = useMemo(
    () => messages.data?.pages.flatMap((page) => page.items) ?? [],
    [messages.data],
  );
  const reconnectNeeded = mailbox?.status === 'needs_reauth' || needsReconnect(messages.error);

  const columns = useMemo<ColumnDef<MessageSummary>[]>(
    () => [
      {
        id: 'party',
        header: folder === 'inbox' ? 'From' : 'To',
        size: 220,
        enableSorting: false,
        cell: ({ row }) => (
          <Text fz="sm" fw={row.original.isRead ? 400 : 700} truncate>
            {sender(row.original, folder)}
          </Text>
        ),
      },
      {
        id: 'subject',
        header: 'Subject',
        size: 480,
        enableSorting: false,
        cell: ({ row }) => (
          <Group gap={6} wrap="nowrap">
            <Text fz="sm" fw={row.original.isRead ? 400 : 700} truncate>
              {row.original.subject || '(no subject)'}
            </Text>
            <Text fz="sm" c="dimmed" truncate>
              {row.original.preview}
            </Text>
            {row.original.hasAttachments && <IconPaperclip size={14} />}
            {row.original.importance === 'high' && (
              <Badge size="xs" color="red">
                High
              </Badge>
            )}
          </Group>
        ),
      },
      {
        id: 'when',
        header: 'Date',
        size: 130,
        enableSorting: false,
        accessorFn: (row) => whenLabel(row.receivedAt ?? row.sentAt),
      },
    ],
    [folder],
  );

  if (mailboxes.isSuccess && usable.length === 0) {
    return (
      <>
        <PageHeader title="Inbox" />
        <EmptyState
          icon={<IconInbox size={36} />}
          title="No mailbox connected"
          description="Connect a Microsoft work, school or personal mailbox to read your mail here."
          action={
            <Button component={Link} to="/settings?tab=mailboxes">
              Connect a mailbox
            </Button>
          }
        />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Inbox"
        description="Your Microsoft mail. Messages are read live; only their headers are kept if you turn on synchronization."
        actions={
          <Button
            leftSection={<IconPencil size={16} />}
            disabled={!mailboxId}
            onClick={() => setComposing(true)}
          >
            New message
          </Button>
        }
      />

      {reconnectNeeded && mailbox && (
        <Alert color="yellow" icon={<IconAlertCircle size={18} />} title="Reconnect needed" mb="md">
          <Text fz="sm" mb="sm">
            Microsoft needs {mailbox.emailAddress} to sign in again before mail can load.
          </Text>
          <Button size="sm" loading={connect.isPending} onClick={() => connect.mutate(mailbox.id)}>
            Reconnect mailbox
          </Button>
        </Alert>
      )}

      <Group mb="sm" gap="md" align="flex-end">
        <Select
          label="Mailbox"
          size="sm"
          allowDeselect={false}
          data={usable.map((item) => ({ value: String(item.id), label: item.emailAddress }))}
          value={mailbox ? String(mailbox.id) : null}
          onChange={(value) => {
            setChosenId(value ? Number(value) : null);
            setOpenId(null);
          }}
        />
        <SegmentedControl
          size="sm"
          value={folder}
          onChange={(value) => setFolder(value as MailFolder)}
          data={folders.map((item) => ({ value: item, label: mailFolderLabels[item] }))}
        />
        <Switch
          size="sm"
          label="Unread only"
          checked={unreadOnly}
          onChange={(event) => setUnreadOnly(event.currentTarget.checked)}
        />
      </Group>

      <AppDataGrid<MessageSummary>
        data={rows}
        rowCount={rows.length}
        columns={columns}
        getRowId={(row) => row.id}
        height="calc(100dvh - 300px)"
        loading={messages.isPending && mailboxId !== null}
        error={messages.isError && !reconnectNeeded ? (messages.error as Error) : null}
        onRetry={() => void messages.refetch()}
        enablePagination={false}
        enableSorting={false}
        enableGlobalFilter
        manualFiltering
        globalFilter={search}
        onGlobalFilterChange={setSearch}
        onRowClick={(row) => setOpenId(row.original.id)}
        renderEmpty={() => (
          <EmptyState
            icon={<IconMailOff size={36} />}
            title="No messages"
            description={
              debouncedSearch ? 'Nothing matched your search.' : 'This folder has no messages.'
            }
          />
        )}
      />

      {messages.hasNextPage && (
        <Group justify="center" mt="sm">
          <Button
            variant="default"
            size="sm"
            loading={messages.isFetchingNextPage}
            onClick={() => void messages.fetchNextPage()}
          >
            Load more
          </Button>
        </Group>
      )}

      {composing && mailbox && (
        <ComposeModal
          mailboxId={mailbox.id}
          fromAddress={mailbox.emailAddress}
          onClose={() => setComposing(false)}
        />
      )}

      <MessageDrawer
        mailboxId={mailboxId}
        messageId={openId}
        onClose={() => setOpenId(null)}
        onReconnect={() => mailbox && connect.mutate(mailbox.id)}
      />
    </>
  );
}
