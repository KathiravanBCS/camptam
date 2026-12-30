import {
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
import { IconBuilding, IconCheck, IconChevronDown, IconLogout } from '@tabler/icons-react';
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

/** The signed-in frame: a sidebar menu, a top bar on phones, and the page beside them. */
export function AppLayout() {
  const [opened, { toggle, close }] = useDisclosure(false);
  const { pathname } = useLocation();
  const session = useSession();
  const switchOrganization = useSwitchOrganization();
  const navigate = useNavigate();
  const signOut = useSignOut();

  // The phone drawer closes whenever the page changes.
  useEffect(() => close(), [pathname, close]);

  return (
    <RequireAuth>
      <AppShell
        header={{ height: 56, collapsed: false }}
        navbar={{ width: 240, breakpoint: 'sm', collapsed: { mobile: !opened } }}
        padding="lg"
        data-component="app-layout"
      >
        <AppShell.Header>
          <Group h="100%" px="md" justify="space-between">
            <Group gap="sm">
              <Burger
                opened={opened}
                onClick={toggle}
                hiddenFrom="sm"
                size="sm"
                aria-label="Menu"
              />
              <UnstyledButton component={Link} to="/" aria-label="Go to the dashboard">
                <Logo />
              </UnstyledButton>
            </Group>
            <Group gap="xs">
              {session.data && session.data.organizations.length > 0 && (
                <Menu position="bottom-end" width={260} withinPortal>
                  <Menu.Target>
                    <UnstyledButton aria-label="Switch organization" data-component="org-switcher">
                      <Group gap={6} wrap="nowrap">
                        <IconBuilding size={18} stroke={1.6} />
                        <Text fz="sm" fw={600} maw={180} truncate visibleFrom="xs">
                          {session.data.organization.name}
                        </Text>
                        <IconChevronDown size={14} />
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
                          rightSection={current ? <IconCheck size={14} /> : undefined}
                          onClick={() => {
                            if (!current) {
                              switchOrganization.mutate(organization.id, {
                                onSuccess: () => void navigate('/'),
                              });
                            }
                          }}
                        >
                          {organization.name}
                          <Text span display="block" fz="xs" c="dimmed">
                            {organization.role}
                          </Text>
                        </Menu.Item>
                      );
                    })}
                  </Menu.Dropdown>
                </Menu>
              )}
              <ColorSchemeToggle />
            </Group>
          </Group>
        </AppShell.Header>

        <AppShell.Navbar p="sm">
          <AppShell.Section grow component={ScrollArea}>
            <Stack gap={2}>
              {navigation.map((item) => (
                <NavLink
                  key={item.to}
                  component={Link}
                  to={item.to}
                  label={item.label}
                  leftSection={<item.icon size={18} stroke={1.6} />}
                  active={isActive(pathname, item.to)}
                />
              ))}
            </Stack>
          </AppShell.Section>
          <AppShell.Section
            pt="sm"
            style={{ borderTop: '1px solid var(--mantine-color-default-border)' }}
          >
            {session.data && (
              <Text fz="sm" fw={600} px="sm" truncate>
                {fullName(session.data.user)}
                <Text span display="block" fz="xs" c="dimmed" fw={400} truncate>
                  {session.data.user.email}
                </Text>
              </Text>
            )}
            <NavLink
              component="button"
              label="Sign out"
              leftSection={<IconLogout size={18} stroke={1.6} />}
              onClick={signOut}
              mt={4}
            />
          </AppShell.Section>
        </AppShell.Navbar>

        <AppShell.Main bg="var(--app-color-surface)">
          <Outlet />
        </AppShell.Main>
        <ScrollRestoration />
      </AppShell>
    </RequireAuth>
  );
}
