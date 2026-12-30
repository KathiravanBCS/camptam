import { useQuery } from '@tanstack/react-query';
import { sessionQueryKey } from '@/features/auth/api/queryKeys';
import { api } from '@/shared/api/api';
import { useAuthStore } from '@/shared/api/authStore';

/** The signed-in user, the organization the token acts in and every organization they belong to. */
export const useSession = () => {
  const accessToken = useAuthStore((state) => state.accessToken);

  return useQuery({
    queryKey: sessionQueryKey,
    queryFn: ({ signal }) => api.auth.me({ signal }),
    enabled: accessToken !== null,
    staleTime: 5 * 60 * 1000,
  });
};
