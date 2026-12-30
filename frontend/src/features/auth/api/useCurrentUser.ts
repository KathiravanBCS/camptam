import { useQuery } from '@tanstack/react-query';
import { currentUserQueryKey } from '@/features/auth/api/queryKeys';
import { api } from '@/shared/api/api';
import { useAuthStore } from '@/shared/api/authStore';

export const useCurrentUser = () => {
  const accessToken = useAuthStore((state) => state.accessToken);

  return useQuery({
    queryKey: currentUserQueryKey,
    queryFn: ({ signal }) => api.auth.me({ signal }),
    enabled: accessToken !== null,
    staleTime: 5 * 60 * 1000,
  });
};
