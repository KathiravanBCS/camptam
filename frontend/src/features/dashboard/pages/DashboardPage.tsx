import {
  Anchor,
  Box,
  Card,
  Group,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
  ThemeIcon,
  Title,
} from '@mantine/core';
import {
  IconAddressBook,
  IconArrowRight,
  IconInbox,
  IconSend,
  IconTemplate,
  IconUserCheck,
} from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { PageHeader } from '@/components/PageHeader';
import { QueryErrorAlert } from '@/components/QueryErrorAlert';
import { useSession } from '@/features/auth/api/useSession';
import { useGetContacts } from '@/features/contacts/api/useGetContacts';
import { defaultContactsQuery } from '@/features/contacts/contactsQuery';

const shortcuts = [
  {
    to: '/campaigns',
    icon: <IconSend size={22} stroke={1.6} />,
    title: 'Start a campaign',
    description: 'Write once, send in Tamil and English.',
  },
  {
    to: '/templates/new',
    icon: <IconTemplate size={22} stroke={1.6} />,
    title: 'Design a template',
    description: 'Reusable emails for festivals and offers.',
  },
  {
    to: '/contacts',
    icon: <IconAddressBook size={22} stroke={1.6} />,
    title: 'Add contacts',
    description: 'Keep your customer list in one place.',
  },
];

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
        <Box mb="lg">
          <QueryErrorAlert error={contacts.error} onRetry={() => void contacts.refetch()} />
        </Box>
      )}

      <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="md" mb="xl">
        <StatCard
          icon={<IconAddressBook size={22} stroke={1.6} />}
          label="Contacts"
          value={contacts.data?.total}
          loading={contacts.isPending}
          to="/contacts"
        />
        <StatCard
          icon={<IconUserCheck size={22} stroke={1.6} />}
          label="Subscribed"
          value={subscribed.data?.total}
          loading={subscribed.isPending}
          to="/contacts?status=subscribed"
        />
        <StatCard
          icon={<IconInbox size={22} stroke={1.6} />}
          label="Unread replies"
          value={0}
          to="/inbox"
        />
      </SimpleGrid>

      <Title order={2} fz="xl" mb="md">
        Quick start
      </Title>
      <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="md">
        {shortcuts.map((shortcut) => (
          <Shortcut key={shortcut.to} {...shortcut} />
        ))}
      </SimpleGrid>
    </>
  );
}

interface StatCardProps {
  icon: ReactNode;
  label: string;
  value: number | undefined;
  loading?: boolean;
  to: string;
}

function StatCard({ icon, label, value, loading = false, to }: StatCardProps) {
  return (
    <Card withBorder padding="lg">
      <Group justify="space-between" mb="md">
        <Text fw={500} c="dimmed">
          {label}
        </Text>
        <ThemeIcon variant="light" size={40} radius="md">
          {icon}
        </ThemeIcon>
      </Group>
      {loading ? (
        <Skeleton h={36} w={96} mb="md" />
      ) : (
        <Title order={2} fz="2.25rem" lh={1} mb="md" data-tabular>
          {(value ?? 0).toLocaleString('en-IN')}
        </Title>
      )}
      <Anchor component={Link} to={to} fw={600} aria-label={`Open ${label}`}>
        <Group gap={6} wrap="nowrap" display="inline-flex">
          Open
          <IconArrowRight size={16} />
        </Group>
      </Anchor>
    </Card>
  );
}

interface ShortcutProps {
  to: string;
  icon: ReactNode;
  title: string;
  description: string;
}

function Shortcut({ to, icon, title, description }: ShortcutProps) {
  return (
    <Card
      withBorder
      padding="lg"
      component={Link}
      to={to}
      td="none"
      style={{ transition: 'border-color 150ms ease' }}
    >
      <Group wrap="nowrap" align="flex-start" gap="md">
        <ThemeIcon variant="light" size={40} radius="md">
          {icon}
        </ThemeIcon>
        <Stack gap={4}>
          <Text fw={600} c="var(--app-color-heading)">
            {title}
          </Text>
          <Text c="dimmed">{description}</Text>
        </Stack>
      </Group>
    </Card>
  );
}
