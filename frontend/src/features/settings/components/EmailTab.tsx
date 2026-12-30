import { useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  CopyButton,
  Group,
  Modal,
  PasswordInput,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { isEmail, useForm } from '@mantine/form';
import {
  IconCheck,
  IconCopy,
  IconKey,
  IconPlus,
  IconRefresh,
  IconTrash,
} from '@tabler/icons-react';
import type { ColumnDef } from '@tanstack/react-table';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { AppDataGrid } from '@/components/data-grid/AppDataGrid';
import {
  useConnections,
  useCreateConnection,
  useCreateSender,
  useRefreshSender,
  useRegisterWebhook,
  useRemoveConnection,
  useRemoveSender,
  useRotateWebhookSecret,
  useSenders,
  useUpdateConnection,
  useValidateSender,
  useVerifyConnection,
} from '@/features/providers/api/useProviders';
import {
  connectionStatusColors,
  senderStatusColors,
  type ProviderConnection,
  type SenderIdentity,
  type WebhookSecret,
} from '@/features/providers/types';

function ConnectModal({
  connection,
  onClose,
}: {
  connection?: ProviderConnection;
  onClose: () => void;
}) {
  const create = useCreateConnection();
  const update = useUpdateConnection();
  const form = useForm({
    mode: 'uncontrolled',
    initialValues: { connectionName: connection?.connectionName ?? 'Brevo', apiKey: '' },
    validate: {
      connectionName: (v) => (v.trim() ? null : 'Give the connection a name'),
      apiKey: (v) => (connection && !v ? null : v.trim().length >= 10 ? null : 'Paste the API key'),
    },
  });
  const saving = create.isPending || update.isPending;

  return (
    <Modal
      opened
      onClose={onClose}
      title={connection ? 'Edit connection' : 'Connect Brevo'}
      centered
    >
      <form
        noValidate
        onSubmit={form.onSubmit((values) => {
          const input = {
            connectionName: values.connectionName.trim(),
            ...(values.apiKey.trim() && { apiKey: values.apiKey.trim() }),
          };

          if (connection) update.mutate({ id: connection.id, input }, { onSuccess: onClose });
          else create.mutate({ ...input, apiKey: values.apiKey.trim() }, { onSuccess: onClose });
        })}
      >
        <Stack gap="sm">
          <TextInput
            label="Name"
            key={form.key('connectionName')}
            {...form.getInputProps('connectionName')}
          />
          <PasswordInput
            label={connection ? 'New API key' : 'Brevo API key'}
            description={
              connection
                ? 'Leave empty to keep the current key.'
                : 'Brevo → your name → SMTP & API → API keys. It is checked, then stored encrypted and never shown again.'
            }
            autoComplete="off"
            key={form.key('apiKey')}
            {...form.getInputProps('apiKey')}
          />
          <Group justify="flex-end" mt="sm">
            <Button variant="default" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              {connection ? 'Save' : 'Connect'}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}

function SenderModal({
  connections,
  onClose,
}: {
  connections: ProviderConnection[];
  onClose: () => void;
}) {
  const create = useCreateSender();
  const form = useForm({
    mode: 'uncontrolled',
    initialValues: { senderName: '', senderEmail: '', replyToEmail: '' },
    validate: {
      senderName: (v) => (v.trim() ? null : 'Enter the name people see'),
      senderEmail: isEmail('Enter a valid email address'),
      replyToEmail: (v) =>
        v.trim() && isEmail('x')(v.trim()) ? 'Enter a valid email address' : null,
    },
  });

  return (
    <Modal opened onClose={onClose} title="Add a sender" centered>
      <form
        noValidate
        onSubmit={form.onSubmit((values) =>
          create.mutate(
            {
              connectionId: connections[0].id,
              senderName: values.senderName.trim(),
              senderEmail: values.senderEmail.trim(),
              replyToEmail: values.replyToEmail.trim() || undefined,
            },
            { onSuccess: onClose },
          ),
        )}
      >
        <Stack gap="sm">
          <Alert color="blue">
            Use an address on your own domain. Brevo emails a code to it: enter the code to finish.
          </Alert>
          <TextInput
            label="Sender name"
            key={form.key('senderName')}
            {...form.getInputProps('senderName')}
          />
          <TextInput
            label="Sender email"
            key={form.key('senderEmail')}
            {...form.getInputProps('senderEmail')}
          />
          <TextInput
            label="Reply-to (optional)"
            key={form.key('replyToEmail')}
            {...form.getInputProps('replyToEmail')}
          />
          <Group justify="flex-end" mt="sm">
            <Button variant="default" onClick={onClose} disabled={create.isPending}>
              Cancel
            </Button>
            <Button type="submit" loading={create.isPending}>
              Add sender
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}

function OtpModal({ sender, onClose }: { sender: SenderIdentity; onClose: () => void }) {
  const validate = useValidateSender();
  const form = useForm({
    mode: 'uncontrolled',
    initialValues: { otp: '' },
    validate: { otp: (v) => (/^\d{4,8}$/.test(v.trim()) ? null : 'Enter the numeric code') },
  });

  return (
    <Modal opened onClose={onClose} title={`Verify ${sender.senderEmail}`} centered>
      <form
        noValidate
        onSubmit={form.onSubmit((values) =>
          validate.mutate({ id: sender.id, otp: values.otp.trim() }, { onSuccess: onClose }),
        )}
      >
        <Stack gap="sm">
          <TextInput
            label="Code from the email"
            description={`Brevo sent it to ${sender.senderEmail}.`}
            inputMode="numeric"
            key={form.key('otp')}
            {...form.getInputProps('otp')}
          />
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose} disabled={validate.isPending}>
              Cancel
            </Button>
            <Button type="submit" loading={validate.isPending}>
              Verify
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}

function SecretModal({ secret, onClose }: { secret: WebhookSecret; onClose: () => void }) {
  return (
    <Modal opened onClose={onClose} title="Webhook secret" centered size="lg">
      <Stack gap="sm">
        <Alert color="yellow">
          This secret is shown once. In Brevo, add a transactional webhook for the address below and
          send the secret in the <b>{secret.headerName}</b> header (or as a Bearer token). The old
          secret no longer works.
        </Alert>
        {[
          ['Webhook address', secret.webhookUrl],
          ['Secret', secret.secret],
        ].map(([label, value]) => (
          <Group key={label} gap="xs" wrap="nowrap" align="flex-end">
            <TextInput label={label} value={value} readOnly style={{ flex: 1 }} />
            <CopyButton value={value}>
              {({ copied, copy }) => (
                <Button
                  variant="light"
                  onClick={copy}
                  leftSection={copied ? <IconCheck size={14} /> : <IconCopy size={14} />}
                >
                  {copied ? 'Copied' : 'Copy'}
                </Button>
              )}
            </CopyButton>
          </Group>
        ))}
        <Group justify="flex-end">
          <Button onClick={onClose}>Done</Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/** Brevo connection, verified senders and delivery tracking. */
export function EmailTab({ canEdit }: { canEdit: boolean }) {
  const connections = useConnections();
  const senders = useSenders();
  const verify = useVerifyConnection();
  const register = useRegisterWebhook();
  const rotate = useRotateWebhookSecret();
  const refreshSender = useRefreshSender();
  const removeConnection = useRemoveConnection();
  const removeSender = useRemoveSender();
  const [connecting, setConnecting] = useState<{ connection?: ProviderConnection } | null>(null);
  const [addingSender, setAddingSender] = useState(false);
  const [otpFor, setOtpFor] = useState<SenderIdentity | null>(null);
  const [secret, setSecret] = useState<WebhookSecret | null>(null);
  const [dropConnection, setDropConnection] = useState<ProviderConnection | null>(null);
  const [dropSender, setDropSender] = useState<SenderIdentity | null>(null);

  const list = connections.data ?? [];

  const connectionColumns: ColumnDef<ProviderConnection>[] = [
    {
      id: 'connectionName',
      accessorKey: 'connectionName',
      header: 'Connection',
      size: 220,
      enableSorting: false,
    },
    {
      id: 'account',
      header: 'Brevo account',
      accessorFn: (r) => r.accountName ?? '',
      size: 200,
      enableSorting: false,
    },
    {
      id: 'connectionStatus',
      header: 'Key',
      size: 110,
      enableSorting: false,
      cell: ({ row }) => (
        <Badge color={connectionStatusColors[row.original.connectionStatus]}>
          {row.original.connectionStatus}
        </Badge>
      ),
    },
    {
      id: 'tracking',
      header: 'Delivery tracking',
      size: 160,
      enableSorting: false,
      cell: ({ row }) => (
        <Badge color={row.original.webhookRegistered ? 'teal' : 'yellow'}>
          {row.original.webhookRegistered ? 'On' : 'Not set up'}
        </Badge>
      ),
    },
  ];

  const senderColumns: ColumnDef<SenderIdentity>[] = [
    {
      id: 'senderName',
      accessorKey: 'senderName',
      header: 'Name',
      size: 200,
      enableSorting: false,
    },
    {
      id: 'senderEmail',
      accessorKey: 'senderEmail',
      header: 'Email',
      size: 260,
      enableSorting: false,
    },
    {
      id: 'verificationStatus',
      header: 'Status',
      size: 130,
      enableSorting: false,
      cell: ({ row }) => (
        <Badge color={senderStatusColors[row.original.verificationStatus]}>
          {row.original.verificationStatus}
        </Badge>
      ),
    },
  ];

  return (
    <Stack gap="xl">
      <Stack gap="sm">
        <Group justify="space-between">
          <div>
            <Title order={3} fz={18}>
              Brevo connection
            </Title>
            <Text c="dimmed" fz="sm">
              Campaigns are delivered through your own Brevo account.
            </Text>
          </div>
          {canEdit && list.length === 0 && (
            <Button leftSection={<IconPlus size={16} />} onClick={() => setConnecting({})}>
              Connect Brevo
            </Button>
          )}
        </Group>
        <AppDataGrid<ProviderConnection>
          data={list}
          columns={connectionColumns}
          getRowId={(row) => String(row.id)}
          height={220}
          loading={connections.isPending}
          error={connections.isError ? connections.error : null}
          onRetry={() => void connections.refetch()}
          enableGlobalFilter={false}
          enablePagination={false}
          enableExport={false}
          rowActions={
            canEdit
              ? [
                  {
                    label: 'Check the key',
                    icon: <IconKey size={14} />,
                    onClick: (c) => verify.mutate(c.id),
                  },
                  {
                    label: 'Turn on delivery tracking',
                    icon: <IconRefresh size={14} />,
                    onClick: (c) => register.mutate(c.id),
                  },
                  {
                    label: 'Show webhook secret (manual setup)',
                    icon: <IconCopy size={14} />,
                    onClick: (c) => rotate.mutate(c.id, { onSuccess: setSecret }),
                  },
                  {
                    label: 'Edit',
                    icon: <IconKey size={14} />,
                    onClick: (c) => setConnecting({ connection: c }),
                  },
                  {
                    label: 'Remove',
                    icon: <IconTrash size={14} />,
                    color: 'red',
                    onClick: setDropConnection,
                  },
                ]
              : []
          }
        />
      </Stack>

      <Stack gap="sm">
        <Group justify="space-between">
          <div>
            <Title order={3} fz={18}>
              Senders
            </Title>
            <Text c="dimmed" fz="sm">
              Brevo only sends from addresses it has verified.
            </Text>
          </div>
          {canEdit && list.length > 0 && (
            <Button leftSection={<IconPlus size={16} />} onClick={() => setAddingSender(true)}>
              Add sender
            </Button>
          )}
        </Group>
        <AppDataGrid<SenderIdentity>
          data={senders.data ?? []}
          columns={senderColumns}
          getRowId={(row) => String(row.id)}
          height={260}
          loading={senders.isPending}
          error={senders.isError ? senders.error : null}
          onRetry={() => void senders.refetch()}
          enableGlobalFilter={false}
          enablePagination={false}
          enableExport={false}
          rowActions={
            canEdit
              ? [
                  {
                    label: 'Enter the code',
                    icon: <IconKey size={14} />,
                    onClick: setOtpFor,
                    isHidden: (s) => s.verificationStatus === 'verified',
                  },
                  {
                    label: 'Check status',
                    icon: <IconRefresh size={14} />,
                    onClick: (s) => refreshSender.mutate(s.id),
                  },
                  {
                    label: 'Remove',
                    icon: <IconTrash size={14} />,
                    color: 'red',
                    onClick: setDropSender,
                  },
                ]
              : []
          }
        />
      </Stack>

      {connecting && (
        <ConnectModal connection={connecting.connection} onClose={() => setConnecting(null)} />
      )}
      {addingSender && list.length > 0 && (
        <SenderModal connections={list} onClose={() => setAddingSender(false)} />
      )}
      {otpFor && <OtpModal sender={otpFor} onClose={() => setOtpFor(null)} />}
      {secret && <SecretModal secret={secret} onClose={() => setSecret(null)} />}
      {dropConnection && (
        <ConfirmDialog
          title="Remove connection"
          message={`Remove "${dropConnection.connectionName}" and its senders? Campaigns that are sending must finish first.`}
          confirmLabel="Remove"
          loading={removeConnection.isPending}
          onConfirm={() =>
            removeConnection.mutate(dropConnection.id, { onSuccess: () => setDropConnection(null) })
          }
          onClose={() => setDropConnection(null)}
        />
      )}
      {dropSender && (
        <ConfirmDialog
          title="Remove sender"
          message={`Remove ${dropSender.senderEmail}?`}
          confirmLabel="Remove"
          loading={removeSender.isPending}
          onConfirm={() =>
            removeSender.mutate(dropSender.id, { onSuccess: () => setDropSender(null) })
          }
          onClose={() => setDropSender(null)}
        />
      )}
    </Stack>
  );
}
