import { Redirect } from 'expo-router';
import type { ReactNode } from 'react';
import { LoadingScreen } from '@/components/ui';
import { useAuthStore } from '@/stores/authStore';

export interface AuthGuardProps {
  children: ReactNode;
}

/**
 * Ported from MotoFIX-Frontend/src/app/guards/ProtectedRoute.tsx.
 * Strictly blocks unauthenticated access to protected route groups without any bypass.
 */
export function AuthGuard({ children }: AuthGuardProps) {
  const status = useAuthStore((state) => state.status);
  const accessToken = useAuthStore((state) => state.accessToken);

  if (status === 'bootstrapping') {
    return <LoadingScreen message="Đang xác minh phiên đăng nhập..." />;
  }

  if (status !== 'authenticated' || !accessToken) {
    return <Redirect href="/(auth)/login" />;
  }

  return <>{children}</>;
}
