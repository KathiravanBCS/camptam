import { useState } from 'react';
import { Badge, Button, Group, Modal, Select, Stack, TextInput } from '@mantine/core';
import { isEmail, useForm } from '@mantine/form';
import { IconPlayerPause, IconPlus, IconTrash, IconUsers } from '@tabler/icons-react';
import type { ColumnDef } from '@tanstack/react-table';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState';
import { AppDataGrid } from '@/components/data-grid/AppDataGrid';
import { organizationRoles, type OrganizationRole } from '@/features/auth/types';
import {
  useAddMember,
  useMembers,
  useRemoveMember,
  useUpdateMember,
} from '@/features/settings/api/useMembers';
import { roleLabels, type Member } from '@/features/settings/types';
import { formatDate } from '@/shared/lib/formatDate';

const roleOptions = organizationRoles.map((value) => ({ value, label: roleLabels[value] }));

function AddMemberModal({ onClose }: { onClose: () => void }) {
  const add = useAddMember();
  const form = useForm({
    mode: 'uncontrolled',
    initialValues: { email: '', role: 'member' as OrganizationRole },
    validate: { email: isEmail('Enter a valid email address') },
  });

  return (
    <Modal opened onClose={onClose} title="Add a member" centered>
      <form
        noValidate
        onSubmit={form.onSubmit((values) =>
          add.mutate({ email: values.email.trim(), role: values.role }, { onSuccess: onClose }),
        )}
      >
        <Stack gap="sm">
          <TextInput
            label="Email"
            description="The person must already have a CampTam account."
            required
            key={form.key('email')}
            {...form.getInputProps('email')}
          />
          <Select
            label="Role"
            data={roleOptions}
            allowDeselect={false}
            key={form.key('role')}
            {...form.getInputProps('role')}
          />
          <Group justify="flex-end" mt="sm">
            <Button variant="default" onClick={onClose} disabled={add.isPending}>
              Cancel
            </Button>
            <Button type="submit" loading={add.isPending}>
              Add member
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}

export function MembersTab({
  canEdit,
  currentUserId,
}: {
  canEdit: boolean;
  currentUserId: number;
}) {
  const members = useMembers();
  const updateMember = useUpdateMember();
  const removeMember = useRemoveMember();
  const [adding, setAdding] = useState(false);
  const [toRemove, setToRemove] = useState<Member | null>(null);

  const columns: ColumnDef<Member>[] = [
    {
      id: 'name',
      header: 'Name',
      size: 200,
      accessorFn: (row) => [row.firstName, row.lastName].filter(Boolean).join(' '),
    },
    { id: 'email', accessorKey: 'email', header: 'Email', size: 260 },
    {
      id: 'role',
      accessorKey: 'role',
      header: 'Role',
      size: 160,
      cell: ({ row }) =>
        canEdit && row.original.userId !== currentUserId ? (
          <Select
            size="xs"
            aria-label={`Role of ${row.original.email}`}
            data={roleOptions}
            allowDeselect={false}
            value={row.original.role}
            onChange={(role) =>
              role &&
              updateMember.mutate({
                id: row.original.id,
                input: { role: role as OrganizationRole },
              })
            }
          />
        ) : (
          roleLabels[row.original.role]
        ),
    },
    {
      id: 'status',
      accessorKey: 'status',
      header: 'Status',
      size: 120,
      cell: ({ row }) => (
        <Badge color={row.original.status === 'active' ? 'teal' : 'gray'}>
          {row.original.status}
        </Badge>
      ),
    },
    {
      id: 'joinedAt',
      accessorKey: 'joinedAt',
      header: 'Joined',
      size: 130,
      cell: ({ row }) => formatDate(row.original.joinedAt),
    },
  ];

  return (
    <Stack gap="md">
      {canEdit && (
        <Group justify="flex-end">
          <Button leftSection={<IconPlus size={16} />} onClick={() => setAdding(true)}>
            Add member
          </Button>
        </Group>
      )}

      <AppDataGrid<Member>
        data={members.data ?? []}
        columns={columns}
        getRowId={(row) => String(row.id)}
        height="calc(100dvh - 330px)"
        loading={members.isPending}
        error={members.isError ? members.error : null}
        onRetry={() => void members.refetch()}
        enableGlobalFilter
        rowActions={
          canEdit
            ? [
                {
                  label: 'Suspend or activate',
                  icon: <IconPlayerPause size={14} />,
                  onClick: (member) =>
                    updateMember.mutate({
                      id: member.id,
                      input: { status: member.status === 'active' ? 'suspended' : 'active' },
                    }),
                  isHidden: (member) => member.userId === currentUserId,
                },
                {
                  label: 'Remove',
                  icon: <IconTrash size={14} />,
                  color: 'red',
                  onClick: (member) => setToRemove(member),
                  isHidden: (member) => member.userId === currentUserId,
                },
              ]
            : undefined
        }
        renderEmpty={() => (
          <EmptyState
            icon={<IconUsers size={36} />}
            title="No members"
            description="Add the people who work with you."
          />
        )}
      />

      {adding && <AddMemberModal onClose={() => setAdding(false)} />}
      {toRemove !== null && (
        <ConfirmDialog
          title="Remove member"
          message={`Remove ${toRemove.email} from this organization?`}
          confirmLabel="Remove"
          loading={removeMember.isPending}
          onConfirm={() => removeMember.mutate(toRemove.id, { onSuccess: () => setToRemove(null) })}
          onClose={() => setToRemove(null)}
        />
      )}
    </Stack>
  );
}
