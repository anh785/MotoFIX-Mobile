import { Redirect } from 'expo-router';
import { LoadingScreen } from '@/components/ui';
import { useAuthStore } from '@/stores/authStore';
import { getDefaultRouteForUser } from '@/utils/roles';

/**
 * Pure RootRedirect matching MotoFIX-Frontend/src/app/guards/RootRedirect.tsx.
 * Bootstraps session and routes directly to the active role workspace or /login.
 */
export default function RootRedirectScreen() {
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);

  if (status === 'bootstrapping') {
    return <LoadingScreen message="Đang kiểm tra phiên đăng nhập..." />;
  }

  if (status === 'authenticated' && user) {
    return <Redirect href={getDefaultRouteForUser(user)} />;
  }

  return <Redirect href="/login" />;
}
