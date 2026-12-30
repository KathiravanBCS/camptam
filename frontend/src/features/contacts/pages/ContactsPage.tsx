import { useMemo, useState } from 'react';
import { Badge, Button, Group, SegmentedControl, Text } from '@mantine/core';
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
  contactLanguageLabels,
  contactSortFields,
  contactStatusColors,
  contactStatusLabels,
  contactStatuses,
  type Contact,
  type ContactSortField,
  type ContactsQuery,
} from '@/features/contacts/types';
import { formatDate } from '@/shared/lib/formatDate';

type FormState = { mode: 'create' } | { mode: 'edit'; contact: Contact } | null;

const columns: ColumnDef<Contact>[] = [
  {
    id: 'name',
    accessorKey: 'name',
    header: 'Name',
    size: 200,
    cell: ({ getValue }) =>
      getValue<string | null>() ?? (
        <Text span c="dimmed">
          —
        </Text>
      ),
  },
  { id: 'email', accessorKey: 'email', header: 'Email', size: 260 },
  { id: 'phone', accessorKey: 'phone', header: 'Phone', size: 150, enableSorting: false },
  { id: 'city', accessorKey: 'city', header: 'City', size: 140 },
  {
    id: 'language',
    accessorKey: 'language',
    header: 'Language',
    size: 110,
    enableSorting: false,
    cell: ({ row }) => contactLanguageLabels[row.original.language],
  },
  {
    id: 'status',
    accessorKey: 'status',
    header: 'Status',
    size: 140,
    cell: ({ row }) => (
      <Badge color={contactStatusColors[row.original.status]}>
        {contactStatusLabels[row.original.status]}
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
    id: 'createdAt',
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
  const [form, setForm] = useState<FormState>(null);
  const [toDelete, setToDelete] = useState<Contact | null>(null);

  // Filters, sorting and paging live in the URL, so refresh, back/forward and shared links work.
  const updateQuery = (changes: Partial<ContactsQuery>) =>
    setSearchParams(writeContactsQuery({ ...query, ...changes }), { replace: true });

  const sorting = useMemo<SortingState>(
    () => [{ id: query.sort, desc: query.order === 'desc' }],
    [query.sort, query.order],
  );

  const hasFilters = Boolean(query.q || query.status);

  return (
    <>
      <PageHeader
        title="Contacts"
        description="The people your campaigns go to."
        actions={
          <Button leftSection={<IconPlus size={16} />} onClick={() => setForm({ mode: 'create' })}>
            Add contact
          </Button>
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
            : 'createdAt';
          updateQuery({ sort, order: first && !first.desc ? 'asc' : 'desc', page: 1 });
        }}
        globalFilter={query.q ?? ''}
        onGlobalFilterChange={(value) => updateQuery({ q: value.trim() || undefined, page: 1 })}
        toolbarActions={
          <SegmentedControl
            size="xs"
            value={query.status ?? 'ALL'}
            onChange={(value) =>
              updateQuery({
                status: value === 'ALL' ? undefined : (value as Contact['status']),
                page: 1,
              })
            }
            data={[
              { value: 'ALL', label: 'All' },
              ...contactStatuses.map((value) => ({ value, label: contactStatusLabels[value] })),
            ]}
          />
        }
        onRowClick={(row) => setForm({ mode: 'edit', contact: row.original })}
        rowActions={[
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
        ]}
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
                <Button
                  leftSection={<IconPlus size={16} />}
                  onClick={() => setForm({ mode: 'create' })}
                >
                  Add contact
                </Button>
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
