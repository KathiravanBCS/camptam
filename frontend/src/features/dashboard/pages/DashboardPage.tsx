import { Button, Card, Group, SimpleGrid, Skeleton, Text, ThemeIcon, Title } from '@mantine/core';
import { IconAddressBook, IconArrowRight, IconInbox, IconSend } from '@tabler/icons-react';
import { Link } from 'react-router';
import { PageHeader } from '@/components/PageHeader';
import { QueryErrorAlert } from '@/components/QueryErrorAlert';
import { useSession } from '@/features/auth/api/useSession';
import { useGetContacts } from '@/features/contacts/api/useGetContacts';
import { defaultContactsQuery } from '@/features/contacts/contactsQuery';

export function DashboardPage() {
  const currentUser = useSession();
  const contacts = useGetContacts({ ...defaultContactsQuery, pageSize: 20 });
  const subscribed = useGetContacts({ ...defaultContactsQuery, contactStatus: 'subscribed' });

  return (
    <>
      <PageHeader
        title={`Vanakkam${currentUser.data ? `, ${currentUser.data.user.firstName}` : ''}`}
        description="Your campaigns, contacts and inbox at a glance."
      />

      {contacts.isError && (
        <QueryErrorAlert error={contacts.error} onRetry={() => void contacts.refetch()} />
      )}

      <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="md">
        <StatCard
          icon={<IconAddressBook size={20} />}
          label="Contacts"
          value={contacts.data?.total}
          loading={contacts.isPending}
          to="/contacts"
        />
        <StatCard
          icon={<IconSend size={20} />}
          label="Subscribed"
          value={subscribed.data?.total}
          loading={subscribed.isPending}
          to="/contacts?status=subscribed"
        />
        <StatCard icon={<IconInbox size={20} />} label="Unread replies" value={0} to="/inbox" />
      </SimpleGrid>
    </>
  );
}

interface StatCardProps {
  icon: React.ReactNode;
  label: string;
  value: number | undefined;
  loading?: boolean;
  to: string;
}

function StatCard({ icon, label, value, loading = false, to }: StatCardProps) {
  return (
    <Card withBorder padding="lg">
      <Group justify="space-between">
        <Text fz="sm" c="dimmed" fw={500}>
          {label}
        </Text>
        <ThemeIcon variant="light" size="lg">
          {icon}
        </ThemeIcon>
      </Group>
      {loading ? (
        <Skeleton h={36} w={80} mt="sm" />
      ) : (
        <Title order={2} fz={32} mt="sm">
          {(value ?? 0).toLocaleString('en-IN')}
        </Title>
      )}
      <Button
        component={Link}
        to={to}
        variant="subtle"
        size="compact-sm"
        rightSection={<IconArrowRight size={14} />}
        mt="sm"
        px={0}
      >
        Open
      </Button>
    </Card>
  );
}
