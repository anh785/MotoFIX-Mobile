import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect } from 'react';
import { queryClient } from '@/api/queryClient';
import { queryKeys } from '@/api/queryKeys';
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
 * Re-fetches active booking on WebSocket reconnect.
 */
export function useActiveBookingSync() {
  const user = useAuthStore((s) => s.user);
  const activeRole = resolveActiveRole(user);

  const invalidate = useCallback(() => {
    void queryClient.invalidateQueries({
      queryKey: queryKeys.bookings.active(user?.id, activeRole),
    });
  }, [user?.id, activeRole]);

  useEffect(() => {
    return wsClient.onReconnect(invalidate);
  }, [invalidate]);
}
