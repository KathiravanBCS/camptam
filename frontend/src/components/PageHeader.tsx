import type { ReactNode } from 'react';
import { Box, Group, Text, Title } from '@mantine/core';

interface PageHeaderProps {
  title: string;
  description?: string;
  /** Buttons on the right (for example "Add contact"). */
  actions?: ReactNode;
}

/** Page title block. The title and its one-line description stay a tight pair; 24px separates the block from the page. */
export function PageHeader({ title, description, actions }: PageHeaderProps) {
  return (
    <Group
      justify="space-between"
      align="flex-end"
      gap="md"
      mb="lg"
      pb="md"
      style={{ borderBottom: '1px solid var(--app-color-border)' }}
      data-component="page-header"
    >
      <Box maw={720}>
        <Title order={1}>{title}</Title>
        {description && (
          <Text c="dimmed" mt="xs" maw={640}>
            {description}
          </Text>
        )}
      </Box>
      {actions && <Group gap="sm">{actions}</Group>}
    </Group>
  );
}
