import { useMemo, useState } from 'react';
import { Badge, Button, Group, Select, Text } from '@mantine/core';
import { IconAddressBook, IconPencil, IconPlus, IconTrash } from '@tabler/icons-react';
import type { ColumnDef, SortingState } from '@tanstack/react-table';
import { useSearchParams } from 'react-router';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { AppDataGrid } from '@/components/data-grid/AppDataGrid';
import { useDeleteContact } from '@/features/contacts/api/useDeleteContact';
import { useGetContacts } from '@/features/contacts/api/useGetContacts';
import { ContactFormModal } from '@/features/contacts/components/ContactFormModal';
import { readContactsQuery, writeContactsQuery } from '@/features/contacts/contactsQuery';
import {
  contactSortFields,
  contactStatusColors,
  contactName,
  contactStatusLabels,
  contactStatuses,
  type Contact,
  type ContactSortField,
  type ContactStatus,
  type ContactsQuery,
} from '@/features/contacts/types';
import { canManageContent } from '@/features/auth/types';
import { useSession } from '@/features/auth/api/useSession';
import { formatDate } from '@/shared/lib/formatDate';

type FormState = { mode: 'create' } | { mode: 'edit'; contact: Contact } | null;

const dash = (
  <Text span c="dimmed">
    —
  </Text>
);

const columns: ColumnDef<Contact>[] = [
  {
    id: 'firstName',
    header: 'Name',
    size: 200,
    accessorFn: (row) => contactName(row),
    cell: ({ getValue }) => getValue<string>() || dash,
  },
  { id: 'email', accessorKey: 'email', header: 'Email', size: 260 },
  {
    id: 'phoneNumber',
    accessorKey: 'phoneNumber',
    header: 'Phone',
    size: 150,
    enableSorting: false,
  },
  {
    id: 'companyName',
    accessorKey: 'companyName',
    header: 'Company',
    size: 180,
    enableSorting: false,
  },
  { id: 'country', accessorKey: 'country', header: 'Country', size: 140 },
  {
    id: 'contactStatus',
    accessorKey: 'contactStatus',
    header: 'Status',
    size: 140,
    cell: ({ row }) => (
      <Badge color={contactStatusColors[row.original.contactStatus]}>
        {contactStatusLabels[row.original.contactStatus]}
      </Badge>
    ),
  },
  {
    id: 'tags',
    accessorKey: 'tags',
    header: 'Tags',
    size: 220,
    enableSorting: false,
    cell: ({ row }) => (
      <Group gap={4} wrap="nowrap">
        {row.original.tags.map((tag) => (
          <Badge key={tag} variant="outline" size="sm">
            {tag}
          </Badge>
        ))}
      </Group>
    ),
  },
  {
    id: 'createdDate',
    accessorKey: 'createdAt',
    header: 'Added',
    size: 130,
    cell: ({ row }) => formatDate(row.original.createdAt),
  },
];

export function ContactsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const query = readContactsQuery(searchParams);
  const contacts = useGetContacts(query);
  const deleteContact = useDeleteContact();
  const canEdit = canManageContent(useSession().data?.organization.role);
  const [form, setForm] = useState<FormState>(null);
  const [toDelete, setToDelete] = useState<Contact | null>(null);

  // Filters, sorting and paging live in the URL, so refresh, back/forward and shared links work.
  const updateQuery = (changes: Partial<ContactsQuery>) =>
    setSearchParams(writeContactsQuery({ ...query, ...changes }), { replace: true });

  const sorting = useMemo<SortingState>(
    () => [{ id: query.sort, desc: query.order === 'desc' }],
    [query.sort, query.order],
  );

  const hasFilters = Boolean(query.q || query.contactStatus);

  return (
    <>
      <PageHeader
        title="Contacts"
        description="The people your campaigns go to."
        actions={
          canEdit && (
            <Button
              leftSection={<IconPlus size={16} />}
              onClick={() => setForm({ mode: 'create' })}
            >
              Add contact
            </Button>
          )
        }
      />

      <AppDataGrid<Contact>
        data={contacts.data?.items ?? []}
        rowCount={contacts.data?.total ?? 0}
        columns={columns}
        getRowId={(row) => String(row.id)}
        height="calc(100dvh - 250px)"
        loading={contacts.isPending || contacts.isPlaceholderData}
        error={contacts.isError ? contacts.error : null}
        onRetry={() => void contacts.refetch()}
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
          const sort = contactSortFields.includes(first?.id as ContactSortField)
            ? (first.id as ContactSortField)
            : 'createdDate';
          updateQuery({ sort, order: first && !first.desc ? 'asc' : 'desc', page: 1 });
        }}
        globalFilter={query.q ?? ''}
        onGlobalFilterChange={(value) => updateQuery({ q: value.trim() || undefined, page: 1 })}
        toolbarActions={
          <Select
            size="sm"
            w={160}
            aria-label="Filter by status"
            allowDeselect={false}
            value={query.contactStatus ?? 'ALL'}
            onChange={(value) =>
              updateQuery({
                contactStatus: !value || value === 'ALL' ? undefined : (value as ContactStatus),
                page: 1,
              })
            }
            data={[
              { value: 'ALL', label: 'All statuses' },
              ...contactStatuses.map((value) => ({ value, label: contactStatusLabels[value] })),
            ]}
          />
        }
        onRowClick={canEdit ? (row) => setForm({ mode: 'edit', contact: row.original }) : undefined}
        rowActions={
          canEdit
            ? [
                {
                  label: 'Edit',
                  icon: <IconPencil size={14} />,
                  onClick: (contact) => setForm({ mode: 'edit', contact }),
                },
                {
                  label: 'Delete',
                  icon: <IconTrash size={14} />,
                  color: 'red',
                  onClick: (contact) => setToDelete(contact),
                },
              ]
            : undefined
        }
        exportOptions={{ filename: 'contacts' }}
        renderEmpty={() =>
          hasFilters ? (
            <EmptyState
              icon={<IconAddressBook size={36} />}
              title="No matching contacts"
              description="No contact matches this search or status."
              action={
                <Button variant="light" onClick={() => setSearchParams({}, { replace: true })}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={<IconAddressBook size={36} />}
              title="No contacts yet"
              description="Add the people you want to send campaigns to."
              action={
                canEdit ? (
                  <Button
                    leftSection={<IconPlus size={16} />}
                    onClick={() => setForm({ mode: 'create' })}
                  >
                    Add contact
                  </Button>
                ) : undefined
              }
            />
          )
        }
      />

      {form !== null && (
        <ContactFormModal
          key={form.mode === 'edit' ? form.contact.id : 'new'}
          contact={form.mode === 'edit' ? form.contact : undefined}
          onClose={() => setForm(null)}
        />
      )}

      {toDelete !== null && (
        <ConfirmDialog
          title="Delete contact"
          message={`Delete ${toDelete.email}? This cannot be undone.`}
          confirmLabel="Delete"
          loading={deleteContact.isPending}
          onConfirm={() =>
            deleteContact.mutate(toDelete.id, { onSuccess: () => setToDelete(null) })
          }
          onClose={() => setToDelete(null)}
        />
      )}
    </>
  );
}
