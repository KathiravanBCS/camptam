import { QueryClient } from '@tanstack/react-query';
import { ApiError } from '@/shared/api/api-client';
import { useAuthStore } from '@/shared/api/authStore';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60 * 1000,
      // 4xx answers (signed out, forbidden, not found, invalid input) won't change on a retry.
      retry: (failureCount, error) =>
        !(error instanceof ApiError && error.status < 500) && failureCount < 1,
    },
  },
});

// When the session ends (sign-out or an expired token), drop every cached response so the next
// person to sign in on this browser never sees the previous user's data.
useAuthStore.subscribe((state, previousState) => {
  if (previousState.accessToken && !state.accessToken) {
    queryClient.clear();
  }
});
