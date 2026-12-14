import { Redirect } from 'expo-router';
import type { ReactNode } from 'react';
import { LoadingScreen } from '@/components/ui';
import { useAuthStore } from '@/stores/authStore';
import { getDefaultRouteForUser } from '@/utils/roles';

export interface GuestGuardProps {
  children: ReactNode;
}

/**
 * Ported from MotoFIX-Frontend/src/app/guards/GuestRoute.tsx.
 */
export function GuestGuard({ children }: GuestGuardProps) {
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);

  if (status === 'bootstrapping') {
    return <LoadingScreen message="Đang kiểm tra phiên đăng nhập..." />;
  }

  if (status === 'authenticated' && user) {
    return <Redirect href={getDefaultRouteForUser(user)} />;
  }

  return <>{children}</>;
}
