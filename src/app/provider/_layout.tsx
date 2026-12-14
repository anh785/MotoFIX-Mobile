import { Stack } from 'expo-router';
import { AuthGuard, RoleGuard } from '@/components/guards';
import { MotoFixThemeProvider } from '@/theme';

export default function ProviderGroupLayout() {
  return (
    <MotoFixThemeProvider forcedTheme="provider">
      <AuthGuard>
        <RoleGuard allowedRoles={['PROVIDER']}>
          <Stack screenOptions={{ headerShown: false }} />
        </RoleGuard>
      </AuthGuard>
    </MotoFixThemeProvider>
  );
}
