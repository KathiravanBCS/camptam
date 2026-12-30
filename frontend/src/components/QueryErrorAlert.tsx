import { Alert, Button, Group, Text } from '@mantine/core';
import { IconAlertTriangle } from '@tabler/icons-react';
import { getErrorMessage } from '@/shared/api/api-client';

interface QueryErrorAlertProps {
  error: unknown;
  title?: string;
  onRetry?: () => void;
}

export function QueryErrorAlert({
  error,
  title = 'Could not load data',
  onRetry,
}: QueryErrorAlertProps) {
  return (
    <Alert
      color="red"
      variant="light"
      icon={<IconAlertTriangle size={18} />}
      title={title}
      data-component="query-error-alert"
    >
      <Group justify="space-between" gap="sm">
        <Text fz="sm">{getErrorMessage(error)}</Text>
        {onRetry && (
          <Button size="xs" variant="white" color="red" onClick={onRetry}>
            Try again
          </Button>
        )}
      </Group>
    </Alert>
  );
}
