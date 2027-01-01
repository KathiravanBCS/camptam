import type { ReactNode } from 'react';
import { Box, Stack, Text, ThemeIcon, Title } from '@mantine/core';

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <Stack align="center" ta="center" gap={0} py={64} px="md" data-component="empty-state">
      <ThemeIcon size={72} radius="xl" variant="light" mb="lg">
        {icon}
      </ThemeIcon>
      <Title order={2} fz="1.75rem" lh={1} mb="xs">
        {title}
      </Title>
      <Text c="dimmed" maw={440} mb="lg">
        {description}
      </Text>
      {action && <Box>{action}</Box>}
    </Stack>
  );
}
