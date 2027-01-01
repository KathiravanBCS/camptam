import { Tabs } from '@mantine/core';
import {
  IconBuilding,
  IconInbox,
  IconMail,
  IconRobot,
  IconUser,
  IconUsers,
} from '@tabler/icons-react';
import { useSearchParams } from 'react-router';
import { AutomationsTab } from '@/features/automations/components/AutomationsTab';
import { MailboxesTab } from '@/features/mailboxes/components/MailboxesTab';
import { PageHeader } from '@/components/PageHeader';
import { useSession } from '@/features/auth/api/useSession';
import { canAdminister } from '@/features/auth/types';
import { EmailTab } from '@/features/settings/components/EmailTab';
import { MembersTab } from '@/features/settings/components/MembersTab';
import { OrganizationTab } from '@/features/settings/components/OrganizationTab';
import { ProfileTab } from '@/features/settings/components/ProfileTab';

const tabs = ['profile', 'organization', 'members', 'email', 'mailboxes', 'automations'] as const;

export function SettingsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const session = useSession();
  const requested = searchParams.get('tab');
  const tab = tabs.find((value) => value === requested) ?? 'profile';

  // RequireAuth only renders this page once the session is loaded.
  if (!session.data) return null;
  const { user, organization } = session.data;
  const canEdit = canAdminister(organization.role);

  return (
    <>
      <PageHeader title="Settings" description={`Your profile and ${organization.name}.`} />
      <Tabs
        value={tab}
        onChange={(value) => setSearchParams(value ? { tab: value } : {}, { replace: true })}
        keepMounted={false}
      >
        <Tabs.List mb="lg">
          <Tabs.Tab value="profile" leftSection={<IconUser size={16} />}>
            Profile
          </Tabs.Tab>
          <Tabs.Tab value="organization" leftSection={<IconBuilding size={16} />}>
            Organization
          </Tabs.Tab>
          <Tabs.Tab value="members" leftSection={<IconUsers size={16} />}>
            Members
          </Tabs.Tab>
          <Tabs.Tab value="email" leftSection={<IconMail size={16} />}>
            Email
          </Tabs.Tab>
          <Tabs.Tab value="mailboxes" leftSection={<IconInbox size={16} />}>
            Mailboxes
          </Tabs.Tab>
          <Tabs.Tab value="automations" leftSection={<IconRobot size={16} />}>
            Automations
          </Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="profile">
          <ProfileTab user={user} />
        </Tabs.Panel>
        <Tabs.Panel value="organization">
          <OrganizationTab canEdit={canEdit} />
        </Tabs.Panel>
        <Tabs.Panel value="members">
          <MembersTab canEdit={canEdit} currentUserId={user.id} />
        </Tabs.Panel>
        <Tabs.Panel value="email">
          <EmailTab canEdit={canEdit} />
        </Tabs.Panel>
        <Tabs.Panel value="mailboxes">
          <MailboxesTab canConnect={organization.role !== 'member'} canAdminister={canEdit} />
        </Tabs.Panel>
        <Tabs.Panel value="automations">
          <AutomationsTab />
        </Tabs.Panel>
      </Tabs>
    </>
  );
}
