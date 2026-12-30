import type { ReactNode } from 'react';
import { Stack, Text, ThemeIcon, Title } from '@mantine/core';

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <Stack align="center" ta="center" gap="sm" py={64} data-component="empty-state">
      <ThemeIcon size={96} radius="xl" variant="light">
        {icon}
      </ThemeIcon>
      <Title order={2} fz={28} lh={1.15} mt="sm">
        {title}
      </Title>
      <Text c="dimmed" maw={420}>
        {description}
      </Text>
      {action}
    </Stack>
  );
}
