import { Box, Center, Group, List, SimpleGrid, Stack, Text, ThemeIcon, Title } from '@mantine/core';
import { IconCheck } from '@tabler/icons-react';
import dayjs from 'dayjs';
import { Outlet, ScrollRestoration } from 'react-router';
import { ColorSchemeToggle } from '@/components/ColorSchemeToggle';
import { Logo } from '@/components/Logo';

const highlights = [
  'Campaigns in Tamil and English',
  'Delivery that switches provider when one fails',
  'Gmail and Outlook replies in one inbox',
  'Replies sorted by AI: leads, support, unsubscribe',
];

/** Sign-in and registration: the form on the left, what CampTam does on the right. */
export function AuthLayout() {
  return (
    <SimpleGrid cols={{ base: 1, md: 2 }} spacing={0} mih="100dvh" data-component="auth-layout">
      <Stack gap={0} p={{ base: 'lg', sm: 40 }} bg="var(--mantine-color-body)">
        <Group justify="space-between" wrap="nowrap">
          <Logo />
          <ColorSchemeToggle />
        </Group>

        <Center flex={1} py={{ base: 40, md: 'xl' }}>
          <Box w="100%" maw={420}>
            <Outlet />
          </Box>
        </Center>

        <Text fz="sm" c="dimmed" ta="center">
          &copy; {dayjs().year()} CampTam
        </Text>
      </Stack>

      <Stack
        visibleFrom="md"
        justify="center"
        p={64}
        gap={0}
        bg="linear-gradient(160deg, var(--mantine-color-brand-8) 0%, var(--mantine-color-brand-9) 100%)"
      >
        <Title order={2} c="white" fz="2.5rem" fw={800} lh={1} mb="xl" maw={480}>
          Email marketing for Tamil Nadu businesses
        </Title>
        <List
          spacing="md"
          size="lg"
          c="brand.0"
          icon={
            <ThemeIcon size={26} radius="xl" color="marigold.5" c="dark.9">
              <IconCheck size={16} />
            </ThemeIcon>
          }
        >
          {highlights.map((highlight) => (
            <List.Item key={highlight}>{highlight}</List.Item>
          ))}
        </List>
      </Stack>

      <ScrollRestoration />
    </SimpleGrid>
  );
}
