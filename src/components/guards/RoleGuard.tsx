import { Redirect } from 'expo-router';
import type { ReactNode } from 'react';
import { useAuthStore } from '@/stores/authStore';
import type { UserRole } from '@/types/auth';
import { getDefaultRouteForRole, hasRoleAccess } from '@/utils/roles';

export interface RoleGuardProps {
  allowedRoles: UserRole[];
  children: ReactNode;
}

/**
 * Ported from MotoFIX-Frontend/src/app/guards/RoleRoute.tsx.
 */
export function RoleGuard({ allowedRoles, children }: RoleGuardProps) {
  const user = useAuthStore((state) => state.user);
  const pendingRoleRedirect = useAuthStore((state) => state.pendingRoleRedirect);

  if (!hasRoleAccess(user, allowedRoles)) {
    if (pendingRoleRedirect) {
      return <Redirect href={getDefaultRouteForRole(pendingRoleRedirect)} />;
    }
    return <Redirect href="/forbidden" />;
  }

  return <>{children}</>;
}
