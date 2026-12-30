import { Button } from '@mantine/core';
import { IconArrowLeft, IconMapOff } from '@tabler/icons-react';
import { Link } from 'react-router';
import { EmptyState } from '@/components/EmptyState';

/** The one "page not found" screen for the whole app. */
export function NotFoundPage() {
  return (
    <EmptyState
      icon={<IconMapOff size={36} />}
      title="Page not found"
      description="The page you are looking for doesn't exist or has moved."
      action={
        <Button component={Link} to="/" leftSection={<IconArrowLeft size={16} />}>
          Back to the dashboard
        </Button>
      }
    />
  );
}
