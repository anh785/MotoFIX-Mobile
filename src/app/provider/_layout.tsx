import { Stack } from 'expo-router';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { AuthGuard, RoleGuard } from '@/components/guards';
import { useActiveBooking, useActiveBookingSync } from '@/features/bookings/hooks/useActiveBooking';
import { useRealtimeNotifications } from '@/features/notifications/hooks/useRealtimeNotifications';
import {
  useProviderProfile,
  useProviderRealtimeSync,
} from '@/features/provider/hooks/useProviderData';
import {
  startBackgroundLocationTask,
  stopBackgroundLocationTask,
} from '@/features/provider/services/providerBackgroundLocation';
import { resolveProviderGpsMode } from '@/features/provider/services/providerBackgroundLocationPure';
import { providerLocationService } from '@/features/provider/services/providerLocationService';
import { useAuthStore } from '@/stores/authStore';
import { MotoFixThemeProvider } from '@/theme';
import { resolveActiveRole } from '@/utils/roles';

function ProviderRuntimeBridge() {
  const user = useAuthStore((s) => s.user);
  const activeRole = resolveActiveRole(user);
  const profileQuery = useProviderProfile();
  const activeBookingQuery = useActiveBooking();
  const profile = profileQuery.data;
  const activeBooking = activeBookingQuery.data;

  useProviderRealtimeSync(profile?.id);
  useActiveBookingSync(activeBooking?.id);
  useRealtimeNotifications({ booking: activeBooking });

  const gpsMode = resolveProviderGpsMode({
    role: activeRole,
    approvalStatus: profile?.approvalStatus,
    isActive: profile?.isActive,
    bookingStatus: activeBooking?.status,
  });

  useEffect(() => {
    if (gpsMode === 'OFF') {
      providerLocationService.stopTracking();
      void stopBackgroundLocationTask();
      return;
    }
    providerLocationService.startTracking();
    if (AppState.currentState === 'active') void startBackgroundLocationTask(gpsMode);
    const restore = AppState.addEventListener('change', (state) => {
      if (state === 'active') void startBackgroundLocationTask(gpsMode);
    });
    return () => restore.remove();
  }, [gpsMode]);

  useEffect(() => {
    return () => {
      providerLocationService.stopTracking();
      void stopBackgroundLocationTask();
    };
  }, []);

  return null;
}

export default function ProviderGroupLayout() {
  return (
    <MotoFixThemeProvider forcedTheme="provider">
      <AuthGuard>
        <RoleGuard allowedRoles={['PROVIDER']}>
          <ProviderRuntimeBridge />
          <Stack screenOptions={{ headerShown: false }} />
        </RoleGuard>
      </AuthGuard>
    </MotoFixThemeProvider>
  );
}
