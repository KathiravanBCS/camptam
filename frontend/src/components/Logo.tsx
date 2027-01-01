import { Group, Text, ThemeIcon } from '@mantine/core';
import { IconMailFast } from '@tabler/icons-react';

/** The CampTam word mark. `compact` shows only the icon. */
export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <Group gap="xs" wrap="nowrap" data-component="logo">
      <ThemeIcon size={36} radius="md" variant="filled">
        <IconMailFast size={22} stroke={1.8} />
      </ThemeIcon>
      {!compact && (
        <Text fw={800} fz="xl" lh={1} ff="heading" c="var(--app-color-heading)">
          CampTam
        </Text>
      )}
    </Group>
  );
}
