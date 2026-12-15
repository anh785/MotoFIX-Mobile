import { Stack } from 'expo-router';
import { useEffect } from 'react';
import { AuthGuard, RoleGuard } from '@/components/guards';
import { useActiveBooking, useActiveBookingSync } from '@/features/bookings/hooks/useActiveBooking';
import { useRealtimeNotifications } from '@/features/notifications/hooks/useRealtimeNotifications';
import {
  isNonTerminalActiveBooking,
  useProviderProfile,
  useProviderRealtimeSync,
} from '@/features/provider/hooks/useProviderData';
import { providerLocationService } from '@/features/provider/services/providerLocationService';
import { MotoFixThemeProvider } from '@/theme';

function ProviderRuntimeBridge() {
  const profileQuery = useProviderProfile();
  const activeBookingQuery = useActiveBooking();
  const profile = profileQuery.data;
  const activeBooking = activeBookingQuery.data;

  useProviderRealtimeSync(profile?.id);
  useActiveBookingSync(activeBooking?.id);
  useRealtimeNotifications({ booking: activeBooking });

  const shouldTrackGps =
    profile?.approvalStatus === 'APPROVED' &&
    (Boolean(profile.isActive) || isNonTerminalActiveBooking(activeBooking));

  useEffect(() => {
    if (shouldTrackGps) {
      providerLocationService.startTracking();
    } else {
      providerLocationService.stopTracking();
    }
    return () => {
      providerLocationService.stopTracking();
    };
  }, [shouldTrackGps]);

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
