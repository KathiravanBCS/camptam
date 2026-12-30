import { useNavigate } from 'react-router';
import { useAuthStore } from '@/shared/api/authStore';

/** Ends the session (the query cache is cleared in app/queryClient.ts) and opens the sign-in page. */
export const useSignOut = () => {
  const clearSession = useAuthStore((state) => state.clearSession);
  const navigate = useNavigate();

  return () => {
    clearSession();
    void navigate('/login', { replace: true });
  };
};
