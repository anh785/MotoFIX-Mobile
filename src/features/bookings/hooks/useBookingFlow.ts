import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { queryClient } from '@/api/queryClient';
import { queryKeys } from '@/api/queryKeys';
import { useWebSocketStatus, useWebSocketSubscription } from '@/hooks/useWebSocket';
import { wsClient } from '@/services/wsClient';
import { useAuthStore } from '@/stores/authStore';
import type {
  ActiveBooking,
  BookingHistoryFilter,
  BookingSyncEvent,
  CreateBookingPayload,
} from '@/types/booking';
import { resolveActiveRole } from '@/utils/roles';
import {
  cancelBookingApi,
  createBookingApi,
  getBookingByIdApi,
  getBookingOffersApi,
  getCustomerBookingsApi,
  getPublicProviderProfileApi,
  selectBookingOfferApi,
  triggerSearchRoundApi,
} from '../api/bookingApi';

const FALLBACK_POLL_MS = 10_000;

function useAuthScope() {
  const user = useAuthStore((s) => s.user);
  const status = useAuthStore((s) => s.status);
  const activeRole = resolveActiveRole(user);
  return {
    userId: user?.id,
    activeRole,
    isAuthenticated: status === 'authenticated' && Boolean(user?.id),
  };
}

export function useBookingDetail(bookingId?: string) {
  const { userId, activeRole, isAuthenticated } = useAuthScope();
  const wsStatus = useWebSocketStatus();
  const isWsConnected = wsStatus === 'connected';

  return useQuery({
    queryKey: queryKeys.bookings.detail(userId, activeRole, bookingId),
    queryFn: () => getBookingByIdApi(bookingId!),
    enabled: isAuthenticated && Boolean(bookingId),
    refetchInterval: isWsConnected ? false : FALLBACK_POLL_MS,
    staleTime: 5_000,
  });
}

export function useBookingOffers(bookingId?: string, enabled = true) {
  const { userId, activeRole, isAuthenticated } = useAuthScope();
  const wsStatus = useWebSocketStatus();
  const isWsConnected = wsStatus === 'connected';

  return useQuery({
    queryKey: queryKeys.bookings.offers(userId, activeRole, bookingId),
    queryFn: () => getBookingOffersApi(bookingId!),
    enabled: isAuthenticated && Boolean(bookingId) && enabled,
    refetchInterval: isWsConnected ? false : FALLBACK_POLL_MS,
    staleTime: 5_000,
  });
}

export function usePublicProviderProfile(providerId?: string | null) {
  return useQuery({
    queryKey: queryKeys.provider.publicProfile(providerId ?? undefined),
    queryFn: () => getPublicProviderProfileApi(providerId!),
    enabled: Boolean(providerId),
    staleTime: 60_000,
  });
}

export function useCustomerBookingHistory(
  status: BookingHistoryFilter,
  page: number,
  size = 10,
  enabled = true,
) {
  const { userId, activeRole, isAuthenticated } = useAuthScope();

  return useQuery({
    queryKey: queryKeys.bookings.customerHistory(userId, activeRole, status, page, size),
    queryFn: () => getCustomerBookingsApi(status, page, size),
    enabled: enabled && isAuthenticated && activeRole === 'CUSTOMER',
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });
}

export function useCreateBookingMutation() {
  const { userId, activeRole } = useAuthScope();

  return useMutation({
    mutationFn: (payload: CreateBookingPayload) => createBookingApi(payload),
    onSuccess: (booking) => {
      queryClient.setQueryData<ActiveBooking | null>(
        queryKeys.bookings.active(userId, activeRole),
        booking,
      );
      queryClient.setQueryData<ActiveBooking>(
        queryKeys.bookings.detail(userId, activeRole, booking.id),
        booking,
      );
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.active(userId, activeRole),
      });
    },
  });
}

export function useSelectOfferMutation(bookingId?: string) {
  const { userId, activeRole } = useAuthScope();

  return useMutation({
    mutationFn: (offerId: string) => selectBookingOfferApi(bookingId!, offerId),
    onSuccess: (booking) => {
      queryClient.setQueryData<ActiveBooking | null>(
        queryKeys.bookings.active(userId, activeRole),
        booking,
      );
      queryClient.setQueryData<ActiveBooking>(
        queryKeys.bookings.detail(userId, activeRole, booking.id),
        booking,
      );
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.offers(userId, activeRole, booking.id),
      });
    },
  });
}

export function useTriggerSearchRoundMutation(bookingId?: string) {
  const { userId, activeRole } = useAuthScope();

  return useMutation({
    mutationFn: () => triggerSearchRoundApi(bookingId!),
    onSuccess: (res) => {
      const updateBooking = (prev: ActiveBooking | null | undefined) => {
        if (!prev) return prev;
        return {
          ...prev,
          searchRound: res.searchRound ?? res.round,
          searchRadiusKm: res.searchRadiusKm ?? res.radiusKm,
          totalProviders: res.totalProviders ?? prev.totalProviders,
          lastSearchAt: res.lastSearchAt ?? prev.lastSearchAt,
          nextSearchAvailableAt: res.nextSearchAvailableAt ?? prev.nextSearchAvailableAt,
          canSearchAgain: res.canSearchAgain,
        };
      };
      queryClient.setQueryData<ActiveBooking | null>(
        queryKeys.bookings.active(userId, activeRole),
        updateBooking,
      );
      queryClient.setQueryData<ActiveBooking | undefined>(
        queryKeys.bookings.detail(userId, activeRole, bookingId),
        (prev) => updateBooking(prev) ?? prev,
      );
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.detail(userId, activeRole, bookingId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.offers(userId, activeRole, bookingId),
      });
    },
  });
}

export function useCancelBookingMutation(bookingId?: string) {
  const { userId, activeRole } = useAuthScope();

  return useMutation({
    mutationFn: (reason?: string) => cancelBookingApi(bookingId!, reason),
    onSuccess: (booking) => {
      queryClient.setQueryData<ActiveBooking | null>(
        queryKeys.bookings.active(userId, activeRole),
        null,
      );
      queryClient.setQueryData<ActiveBooking>(
        queryKeys.bookings.detail(userId, activeRole, booking.id),
        booking,
      );
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.active(userId, activeRole),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.customerHistoryRoot(userId, activeRole),
      });
    },
  });
}

/**
 * Subscribes to /topic/bookings/{bookingId} via STOMP and invalidates booking + offers queries
 * on live events and WS reconnect. Mirrors FE useBookingRealtimeSync.
 */
export function useBookingRealtimeSync(
  bookingId?: string,
  options?: { onEvent?: (event: BookingSyncEvent) => void },
) {
  const { userId, activeRole } = useAuthScope();
  const [lastEvent, setLastEvent] = useState<BookingSyncEvent | null>(null);

  const syncBookingQueries = useCallback(() => {
    if (!bookingId) return;
    void queryClient.invalidateQueries({
      queryKey: queryKeys.bookings.detail(userId, activeRole, bookingId),
    });
    void queryClient.invalidateQueries({
      queryKey: queryKeys.bookings.offers(userId, activeRole, bookingId),
    });
    void queryClient.invalidateQueries({
      queryKey: queryKeys.bookings.active(userId, activeRole),
    });
  }, [bookingId, userId, activeRole]);

  useWebSocketSubscription(bookingId ? `/topic/bookings/${bookingId}` : null, (message) => {
    try {
      const parsed = JSON.parse(message.body) as BookingSyncEvent;
      setLastEvent(parsed);
      options?.onEvent?.(parsed);
      syncBookingQueries();
    } catch {
      syncBookingQueries();
    }
  });

  useEffect(() => {
    return wsClient.onReconnect(syncBookingQueries);
  }, [syncBookingQueries]);

  return { lastEvent, syncBookingQueries };
}
