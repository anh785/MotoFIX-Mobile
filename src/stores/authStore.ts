import { create } from 'zustand';
import type { AuthUser, SwitchableRole, UserRole } from '@/types/auth';

export type AuthStatus = 'bootstrapping' | 'authenticated' | 'unauthenticated';

interface AuthState {
  status: AuthStatus;
  accessToken: string | null;
  user: AuthUser | null;
  sessionEpoch: number;
  pendingRoleRedirect: UserRole | null;
  setSession: (accessToken: string, user: AuthUser, pendingRoleRedirect?: UserRole | null) => void;
  updateRoleSession: (accessToken: string, currentRole: SwitchableRole) => void;
  updateUser: (user: AuthUser) => void;
  clearPendingRoleRedirect: () => void;
  clearSession: () => void;
  setStatus: (status: AuthStatus) => void;
}

/**
 * In-memory authentication session store inherited from MotoFIX-Frontend.
 *
 * Security invariant:
 * - Access Token is kept strictly in memory (NEVER persisted to AsyncStorage).
 * - Refresh Token is stored hardware-backed via expo-secure-store (tokenStorage.ts).
 * - Initializes status to 'bootstrapping' so RootRedirect & guards wait for bootstrapSession().
 */
export const useAuthStore = create<AuthState>((set) => ({
  status: 'bootstrapping',
  accessToken: null,
  user: null,
  sessionEpoch: 0,
  pendingRoleRedirect: null,

  setSession: (accessToken, user, pendingRoleRedirect = null) =>
    set((state) => ({
      status: 'authenticated',
      accessToken,
      user,
      sessionEpoch: state.sessionEpoch + 1,
      pendingRoleRedirect,
    })),

  updateRoleSession: (accessToken, currentRole) =>
    set((state) => {
      if (!state.user) return state;
      return {
        status: 'authenticated',
        accessToken,
        user: {
          ...state.user,
          currentRole,
        },
        sessionEpoch: state.sessionEpoch + 1,
        pendingRoleRedirect: currentRole,
      };
    }),

  updateUser: (user) =>
    set((state) => ({
      ...state,
      user,
    })),

  clearPendingRoleRedirect: () => set({ pendingRoleRedirect: null }),

  clearSession: () =>
    set((state) => ({
      status: 'unauthenticated',
      accessToken: null,
      user: null,
      sessionEpoch: state.sessionEpoch + 1,
      pendingRoleRedirect: null,
    })),

  setStatus: (status) => set({ status }),
}));
