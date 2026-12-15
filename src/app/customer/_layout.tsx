import { Stack } from 'expo-router';
import { AuthGuard, RoleGuard } from '@/components/guards';
import { useActiveBooking, useActiveBookingSync } from '@/features/bookings/hooks/useActiveBooking';
import { useRealtimeNotifications } from '@/features/notifications/hooks/useRealtimeNotifications';
import { MotoFixThemeProvider } from '@/theme';

function CustomerRuntimeBridge() {
  const activeBookingQuery = useActiveBooking();
  const activeBooking = activeBookingQuery.data;

  useActiveBookingSync(activeBooking?.id);
  useRealtimeNotifications({ booking: activeBooking });

  return null;
}

export default function CustomerGroupLayout() {
  return (
    <MotoFixThemeProvider forcedTheme="customer">
      <AuthGuard>
        <RoleGuard allowedRoles={['CUSTOMER']}>
          <CustomerRuntimeBridge />
          <Stack screenOptions={{ headerShown: false }} />
        </RoleGuard>
      </AuthGuard>
    </MotoFixThemeProvider>
  );
}
