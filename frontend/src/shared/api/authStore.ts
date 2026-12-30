import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface AuthState {
  accessToken: string | null;
  setAccessToken: (accessToken: string) => void;
  clearSession: () => void;
}

type PersistedAuthState = Pick<AuthState, 'accessToken'>;

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      accessToken: null,
      setAccessToken: (accessToken) => set({ accessToken }),
      clearSession: () => set({ accessToken: null }),
    }),
    {
      name: 'camptam-auth-session',
      partialize: (state): PersistedAuthState => ({ accessToken: state.accessToken }),
    },
  ),
);
