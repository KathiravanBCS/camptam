import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { PageLoader } from '@/components/PageLoader';
import { QueryErrorAlert } from '@/components/QueryErrorAlert';
import { Center } from '@mantine/core';
import { useCurrentUser } from '@/features/auth/api/useCurrentUser';
import { useAuthStore } from '@/shared/api/authStore';

/**
 * Presentation-only gate: signed-out visitors go to the sign-in page and come back afterwards.
 * The backend checks the token on every request.
 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const location = useLocation();
  const accessToken = useAuthStore((state) => state.accessToken);
  const currentUser = useCurrentUser();

  if (!accessToken) {
    const redirect = new URLSearchParams({ redirect: location.pathname + location.search });
    return <Navigate to={`/login?${redirect}`} replace />;
  }

  if (currentUser.isPending) {
    return <PageLoader />;
  }

  if (currentUser.isError) {
    // A 401 has already cleared the session, which re-renders this component into the redirect.
    return (
      <Center mih="100dvh" p="md">
        <QueryErrorAlert error={currentUser.error} onRetry={() => void currentUser.refetch()} />
      </Center>
    );
  }

  return children;
}
