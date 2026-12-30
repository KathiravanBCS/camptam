import type { ReactNode } from 'react';
import { Box, Group, Text, Title } from '@mantine/core';

interface PageHeaderProps {
  title: string;
  description?: string;
  /** Buttons on the right (for example "Add contact"). */
  actions?: ReactNode;
}

export function PageHeader({ title, description, actions }: PageHeaderProps) {
  return (
    <Group justify="space-between" align="flex-start" gap="md" mb="lg" data-component="page-header">
      <Box>
        <Title order={1} fz={24}>
          {title}
        </Title>
        {description && (
          <Text c="dimmed" fz="sm" mt={4}>
            {description}
          </Text>
        )}
      </Box>
      {actions && <Group gap="xs">{actions}</Group>}
    </Group>
  );
}
