import { Stack } from 'expo-router';
import { GuestGuard } from '@/components/guards';
import { MotoFixThemeProvider } from '@/theme';

export default function AuthGroupLayout() {
  return (
    <MotoFixThemeProvider forcedTheme="customer">
      <GuestGuard>
        <Stack screenOptions={{ headerShown: false }} />
      </GuestGuard>
    </MotoFixThemeProvider>
  );
}
