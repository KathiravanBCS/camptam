import { Group, Text, ThemeIcon } from '@mantine/core';
import { IconMailFast } from '@tabler/icons-react';

/** The CampTam word mark. `compact` shows only the icon (the collapsed sidebar). */
export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <Group gap={8} wrap="nowrap" data-component="logo">
      <ThemeIcon size={32} radius="md" variant="filled">
        <IconMailFast size={20} />
      </ThemeIcon>
      {!compact && (
        <Text fw={800} fz="lg" ff="heading" c="var(--app-color-heading)">
          CampTam
        </Text>
      )}
    </Group>
  );
}
