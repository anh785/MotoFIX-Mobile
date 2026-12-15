import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect } from 'react';
import { queryClient } from '@/api/queryClient';
import { queryKeys } from '@/api/queryKeys';
import { useWebSocketSubscription } from '@/hooks/useWebSocket';
import { wsClient } from '@/services/wsClient';
import { useAuthStore } from '@/stores/authStore';
import { resolveActiveRole } from '@/utils/roles';
import { getActiveBookingApi } from '../api/bookingApi';

/**
 * Queries the current active booking for the authenticated user & active role.
 * Mirrors MotoFIX-Frontend/src/features/bookings/hooks/useActiveBooking.ts.
 */
export function useActiveBooking(enabled = true) {
  const user = useAuthStore((s) => s.user);
  const status = useAuthStore((s) => s.status);
  const activeRole = resolveActiveRole(user);

  const canQuery =
    enabled &&
    status === 'authenticated' &&
    Boolean(user?.id) &&
    (activeRole === 'CUSTOMER' || activeRole === 'PROVIDER');

  return useQuery({
    queryKey: queryKeys.bookings.active(user?.id, activeRole),
    queryFn: getActiveBookingApi,
    enabled: canQuery,
    staleTime: 10_000,
    refetchOnMount: 'always',
  });
}

/**
 * Keeps active booking synchronized via /topic/bookings/{bookingId} and WS reconnect.
 */
export function useActiveBookingSync(bookingId?: string | null) {
  const user = useAuthStore((s) => s.user);
  const status = useAuthStore((s) => s.status);
  const userId = user?.id;
  const activeRole = resolveActiveRole(user);

  const invalidate = useCallback(() => {
    if (!userId || (activeRole !== 'CUSTOMER' && activeRole !== 'PROVIDER')) return;
    void queryClient.invalidateQueries({
      queryKey: queryKeys.bookings.active(userId, activeRole),
    });
  }, [userId, activeRole]);

  useWebSocketSubscription(
    bookingId ? `/topic/bookings/${bookingId}` : null,
    invalidate,
    status === 'authenticated' && Boolean(bookingId),
  );

  useEffect(() => {
    return wsClient.onReconnect(invalidate);
  }, [invalidate]);
}
