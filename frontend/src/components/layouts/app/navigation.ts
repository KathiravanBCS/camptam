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
}

/** The sidebar menu. One entry per module; modules without screens show "Coming soon". */
export const navigation: NavigationItem[] = [
  { label: 'Dashboard', to: '/', icon: IconLayoutDashboard },
  { label: 'Campaigns', to: '/campaigns', icon: IconSend },
  { label: 'Contacts', to: '/contacts', icon: IconAddressBook },
  { label: 'Templates', to: '/templates', icon: IconTemplate },
  { label: 'Inbox', to: '/inbox', icon: IconInbox },
  { label: 'Settings', to: '/settings', icon: IconSettings },
];
