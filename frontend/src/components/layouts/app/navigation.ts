import {
  IconAddressBook,
  IconInbox,
  IconLayoutDashboard,
  IconSend,
  IconSettings,
  IconTemplate,
  type Icon,
} from '@tabler/icons-react';

export interface NavigationItem {
  label: string;
  to: string;
  icon: Icon;
  section: 'Workspace' | 'Mail' | 'Account';
}

/** The sidebar menu. One entry per module; modules without screens show "Coming soon". */
export const navigation: NavigationItem[] = [
  { label: 'Dashboard', to: '/', icon: IconLayoutDashboard, section: 'Workspace' },
  { label: 'Campaigns', to: '/campaigns', icon: IconSend, section: 'Workspace' },
  { label: 'Contacts', to: '/contacts', icon: IconAddressBook, section: 'Workspace' },
  { label: 'Templates', to: '/templates', icon: IconTemplate, section: 'Workspace' },
  { label: 'Inbox', to: '/inbox', icon: IconInbox, section: 'Mail' },
  { label: 'Settings', to: '/settings', icon: IconSettings, section: 'Account' },
];
