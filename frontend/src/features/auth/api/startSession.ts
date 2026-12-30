import type { QueryClient } from '@tanstack/react-query';
import { sessionQueryKey } from '@/features/auth/api/queryKeys';
import type { AuthResponse, Session } from '@/features/auth/types';
import { useAuthStore } from '@/shared/api/authStore';

/**
 * Stores the token from an auth response and primes the session query, so the app does not need an
 * extra /auth/me round trip. The organization list is filled in by the next /auth/me.
 */
export function startSession(
  queryClient: QueryClient,
  response: AuthResponse,
  keepOrganizations = false,
) {
  const previous = queryClient.getQueryData<Session>(sessionQueryKey);
  const known = keepOrganizations ? (previous?.organizations ?? []) : [];

  queryClient.setQueryData<Session>(sessionQueryKey, {
    user: response.user,
    organization: response.organization,
    organizations: known.some((o) => o.id === response.organization.id)
      ? known
      : [...known, response.organization],
  });
  useAuthStore.getState().setAccessToken(response.accessToken);
}
