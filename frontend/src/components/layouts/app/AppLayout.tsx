import {
  Avatar,
  AppShell,
  Burger,
  Group,
  Menu,
  NavLink,
  ScrollArea,
  Stack,
  Text,
  UnstyledButton,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import {
  IconBuilding,
  IconCheck,
  IconChevronDown,
  IconLogout,
  IconSelector,
  IconSettings,
} from '@tabler/icons-react';
import { useEffect } from 'react';
import { Link, Outlet, ScrollRestoration, useLocation, useNavigate } from 'react-router';
import { ColorSchemeToggle } from '@/components/ColorSchemeToggle';
import { Logo } from '@/components/Logo';
import { navigation } from '@/components/layouts/app/navigation';
import { useSession } from '@/features/auth/api/useSession';
import { useSwitchOrganization } from '@/features/auth/api/useSwitchOrganization';
import { fullName } from '@/features/auth/types';
import { RequireAuth } from '@/features/auth/components/RequireAuth';
import { useSignOut } from '@/features/auth/api/useSignOut';

function isActive(pathname: string, to: string) {
  return to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(`${to}/`);
}

const sections = ['Workspace', 'Mail', 'Account'] as const;

/** The signed-in frame: a sidebar (logo, organization, menu, account) and the page beside it; phones get a top bar. */
export function AppLayout() {
  const [opened, { toggle, close }] = useDisclosure(false);
  const { pathname } = useLocation();
  const session = useSession();
  const switchOrganization = useSwitchOrganization();
  const navigate = useNavigate();
  const signOut = useSignOut();

  // The phone drawer closes whenever the page changes.
  useEffect(() => close(), [pathname, close]);

  const user = session.data?.user;
  const initials = user
    ? `${user.firstName?.[0] ?? ''}${user.lastName?.[0] ?? ''}`.toUpperCase()
    : '';

  return (
    <RequireAuth>
      <AppShell
        header={{ height: { base: 60, sm: 0 } }}
        navbar={{ width: 272, breakpoint: 'sm', collapsed: { mobile: !opened } }}
        padding={{ base: 'md', sm: 'lg', lg: 'xl' }}
        data-component="app-layout"
      >
        <AppShell.Header hiddenFrom="sm">
          <Group h="100%" px="md" justify="space-between">
            <Group gap="sm">
              <Burger
                opened={opened}
                onClick={toggle}
                size="sm"
                aria-label={opened ? 'Close menu' : 'Open menu'}
              />
              <UnstyledButton component={Link} to="/" aria-label="Go to the dashboard">
                <Logo />
              </UnstyledButton>
            </Group>
            <ColorSchemeToggle />
          </Group>
        </AppShell.Header>

        <AppShell.Navbar p="md">
          <AppShell.Section visibleFrom="sm" mb="lg">
            <UnstyledButton component={Link} to="/" aria-label="Go to the dashboard">
              <Logo />
            </UnstyledButton>
          </AppShell.Section>

          {session.data && session.data.organizations.length > 0 && (
            <AppShell.Section mb="lg">
              <Menu position="bottom-start" width={248} withinPortal>
                <Menu.Target>
                  <UnstyledButton
                    w="100%"
                    p="sm"
                    aria-label="Switch organization"
                    data-component="org-switcher"
                    style={{
                      border: '1px solid var(--app-color-border)',
                      borderRadius: 'var(--mantine-radius-md)',
                    }}
                  >
                    <Group gap="sm" wrap="nowrap">
                      <IconBuilding size={20} stroke={1.6} />
                      <Text fw={600} truncate flex={1}>
                        {session.data.organization.name}
                      </Text>
                      <IconSelector size={16} />
                    </Group>
                  </UnstyledButton>
                </Menu.Target>
                <Menu.Dropdown>
                  <Menu.Label>Organizations</Menu.Label>
                  {session.data.organizations.map((organization) => {
                    const current = organization.id === session.data.organization.id;

                    return (
                      <Menu.Item
                        key={organization.id}
                        disabled={switchOrganization.isPending}
                        rightSection={current ? <IconCheck size={16} /> : undefined}
                        onClick={() => {
                          if (!current) {
                            switchOrganization.mutate(organization.id, {
                              onSuccess: () => void navigate('/'),
                            });
                          }
                        }}
                      >
                        {organization.name}
                        <Text span display="block" fz="sm" c="dimmed">
                          {organization.role}
                        </Text>
                      </Menu.Item>
                    );
                  })}
                </Menu.Dropdown>
              </Menu>
            </AppShell.Section>
          )}

          <AppShell.Section grow component={ScrollArea}>
            <Stack gap="lg" component="nav" aria-label="Main">
              {sections.map((section) => {
                const items = navigation.filter((item) => item.section === section);

                return (
                  <Stack key={section} gap={4}>
                    <Text fz="xs" fw={700} tt="uppercase" c="dimmed" px="sm" mb={4} lts="0.06em">
                      {section}
                    </Text>
                    {items.map((item) => (
                      <NavLink
                        key={item.to}
                        component={Link}
                        to={item.to}
                        label={item.label}
                        leftSection={<item.icon size={20} stroke={1.6} />}
                        active={isActive(pathname, item.to)}
                        aria-current={isActive(pathname, item.to) ? 'page' : undefined}
                      />
                    ))}
                  </Stack>
                );
              })}
            </Stack>
          </AppShell.Section>

          <AppShell.Section pt="md" style={{ borderTop: '1px solid var(--app-color-border)' }}>
            <Menu position="top-start" width={248} withinPortal>
              <Menu.Target>
                <UnstyledButton
                  w="100%"
                  p="xs"
                  aria-label="Account menu"
                  data-component="user-menu"
                >
                  <Group gap="sm" wrap="nowrap">
                    <Avatar color="brand" radius="xl" size={40}>
                      {initials}
                    </Avatar>
                    <Stack gap={0} flex={1} miw={0}>
                      <Text fw={600} truncate>
                        {user ? fullName(user) : ''}
                      </Text>
                      <Text fz="sm" c="dimmed" truncate>
                        {user?.email}
                      </Text>
                    </Stack>
                    <IconChevronDown size={16} />
                  </Group>
                </UnstyledButton>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Item component={Link} to="/settings" leftSection={<IconSettings size={16} />}>
                  Settings
                </Menu.Item>
                <Menu.Divider />
                <Menu.Item color="red" leftSection={<IconLogout size={16} />} onClick={signOut}>
                  Sign out
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          </AppShell.Section>
        </AppShell.Navbar>

        <AppShell.Main bg="var(--app-color-surface)">
          <div className="page-frame">
            <Outlet />
          </div>
        </AppShell.Main>
        <ScrollRestoration />
      </AppShell>
    </RequireAuth>
  );
}
