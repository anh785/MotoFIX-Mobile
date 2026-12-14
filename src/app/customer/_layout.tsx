import { Stack } from 'expo-router';
import { AuthGuard, RoleGuard } from '@/components/guards';
import { MotoFixThemeProvider } from '@/theme';

export default function CustomerGroupLayout() {
  return (
    <MotoFixThemeProvider forcedTheme="customer">
      <AuthGuard>
        <RoleGuard allowedRoles={['CUSTOMER']}>
          <Stack screenOptions={{ headerShown: false }} />
        </RoleGuard>
      </AuthGuard>
    </MotoFixThemeProvider>
  );
}
