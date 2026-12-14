import { Stack } from 'expo-router';
import { AuthGuard, RoleGuard } from '@/components/guards';
import { MotoFixThemeProvider } from '@/theme';

export default function AdminGroupLayout() {
  return (
    <MotoFixThemeProvider forcedTheme="admin">
      <AuthGuard>
        <RoleGuard allowedRoles={['ADMIN']}>
          <Stack screenOptions={{ headerShown: false }} />
        </RoleGuard>
      </AuthGuard>
    </MotoFixThemeProvider>
  );
}
