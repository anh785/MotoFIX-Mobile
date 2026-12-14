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
  BookingProviderLocationResponse,
  BookingSyncEvent,
  ConfirmPaymentPayload,
  CreateBookingPayload,
  CreateQuotePayload,
  CreateReviewPayload,
} from '@/types/booking';
import { isNewerLocationSample } from '@/utils/bookingRules';
import { resolveActiveRole } from '@/utils/roles';
import {
  acceptQuoteApi,
  cancelBookingApi,
  completeBookingRepairApi,
  confirmPaymentApi,
  createBookingApi,
  createQuoteApi,
  getBookingByIdApi,
  getBookingOffersApi,
  getBookingProviderLocationApi,
  getBookingQuotesApi,
  getBookingRouteApi,
  getCustomerBookingsApi,
  getPublicProviderProfileApi,
  markBookingArrivedApi,
  markBookingEnRouteApi,
  reviseQuoteApi,
  rollbackQuoteApi,
  selectBookingOfferApi,
  submitBookingReviewApi,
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
        queryKey: queryKeys.bookings.quotes(userId, activeRole, booking.id),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.customerHistoryRoot(userId, activeRole),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.providerHistoryRoot(userId, activeRole),
      });
    },
  });
}

export function useBookingQuotes(bookingId?: string, enabled = true) {
  const { userId, activeRole, isAuthenticated } = useAuthScope();
  const wsStatus = useWebSocketStatus();
  const isWsConnected = wsStatus === 'connected';

  return useQuery({
    queryKey: queryKeys.bookings.quotes(userId, activeRole, bookingId),
    queryFn: () => getBookingQuotesApi(bookingId!),
    enabled: isAuthenticated && Boolean(bookingId) && enabled,
    refetchInterval: isWsConnected ? false : FALLBACK_POLL_MS,
    staleTime: 5_000,
  });
}

export function useBookingProviderLocation(bookingId?: string, enabled = false) {
  const { userId, activeRole, isAuthenticated } = useAuthScope();
  const wsStatus = useWebSocketStatus();
  const shouldPoll = wsStatus === 'reconnecting' || wsStatus === 'disconnected';

  const query = useQuery({
    queryKey: queryKeys.bookings.providerLocation(userId, activeRole, bookingId),
    queryFn: () => getBookingProviderLocationApi(bookingId!),
    enabled: isAuthenticated && Boolean(bookingId) && enabled,
    retry: false,
    refetchInterval: shouldPoll ? 15_000 : false,
    staleTime: 5_000,
  });

  const handleLocationEvent = useCallback(
    (message: { body: string }) => {
      try {
        const parsed = JSON.parse(message.body) as BookingSyncEvent;
        if (parsed.eventType === 'PROVIDER_LOCATION_UPDATED' && parsed.data) {
          const sample = parsed.data as BookingProviderLocationResponse;
          queryClient.setQueryData<BookingProviderLocationResponse | undefined>(
            queryKeys.bookings.providerLocation(userId, activeRole, bookingId),
            (prev) => (isNewerLocationSample(sample, prev) ? sample : prev),
          );
        }
      } catch {
        // Ignore malformed frame
      }
    },
    [userId, activeRole, bookingId],
  );

  useWebSocketSubscription(
    enabled && bookingId ? `/topic/bookings/${bookingId}/location` : null,
    handleLocationEvent,
    enabled && isAuthenticated && Boolean(bookingId),
  );

  return query;
}

export function useBookingRoute(bookingId?: string, enabled = false) {
  const { userId, activeRole, isAuthenticated } = useAuthScope();

  return useQuery({
    queryKey: queryKeys.bookings.route(userId, activeRole, bookingId),
    queryFn: () => getBookingRouteApi(bookingId!),
    enabled: isAuthenticated && Boolean(bookingId) && enabled,
    retry: false,
    staleTime: 30_000,
  });
}

export function useMarkEnRouteMutation(bookingId?: string) {
  const { userId, activeRole } = useAuthScope();

  return useMutation({
    mutationFn: () => markBookingEnRouteApi(bookingId!),
    onSuccess: (booking) => {
      queryClient.setQueryData<ActiveBooking>(
        queryKeys.bookings.detail(userId, activeRole, booking.id),
        booking,
      );
      queryClient.setQueryData<ActiveBooking | null>(
        queryKeys.bookings.active(userId, activeRole),
        booking,
      );
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.route(userId, activeRole, booking.id),
      });
    },
  });
}

export function useMarkArrivedMutation(bookingId?: string) {
  const { userId, activeRole } = useAuthScope();

  return useMutation({
    mutationFn: () => markBookingArrivedApi(bookingId!),
    onSuccess: (booking) => {
      queryClient.setQueryData<ActiveBooking>(
        queryKeys.bookings.detail(userId, activeRole, booking.id),
        booking,
      );
      queryClient.setQueryData<ActiveBooking | null>(
        queryKeys.bookings.active(userId, activeRole),
        booking,
      );
      queryClient.removeQueries({
        queryKey: queryKeys.bookings.providerLocation(userId, activeRole, booking.id),
      });
      queryClient.removeQueries({
        queryKey: queryKeys.bookings.route(userId, activeRole, booking.id),
      });
    },
  });
}

export function useCompleteRepairMutation(bookingId?: string) {
  const { userId, activeRole } = useAuthScope();

  return useMutation({
    mutationFn: () => completeBookingRepairApi(bookingId!),
    onSuccess: (booking) => {
      queryClient.setQueryData<ActiveBooking>(
        queryKeys.bookings.detail(userId, activeRole, booking.id),
        booking,
      );
      queryClient.setQueryData<ActiveBooking | null>(
        queryKeys.bookings.active(userId, activeRole),
        booking,
      );
    },
  });
}

export function useCreateQuoteMutation(bookingId?: string) {
  const { userId, activeRole } = useAuthScope();

  return useMutation({
    mutationFn: (payload: CreateQuotePayload) => createQuoteApi(bookingId!, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.quotes(userId, activeRole, bookingId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.detail(userId, activeRole, bookingId),
      });
    },
  });
}

export function useReviseQuoteMutation(bookingId?: string) {
  const { userId, activeRole } = useAuthScope();

  return useMutation({
    mutationFn: (payload: CreateQuotePayload) => reviseQuoteApi(bookingId!, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.quotes(userId, activeRole, bookingId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.detail(userId, activeRole, bookingId),
      });
    },
  });
}

export function useRollbackQuoteMutation(bookingId?: string) {
  const { userId, activeRole } = useAuthScope();

  return useMutation({
    mutationFn: () => rollbackQuoteApi(bookingId!),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.quotes(userId, activeRole, bookingId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.detail(userId, activeRole, bookingId),
      });
    },
  });
}

export function useAcceptQuoteMutation(bookingId?: string) {
  const { userId, activeRole } = useAuthScope();

  return useMutation({
    mutationFn: (quoteId: string) => acceptQuoteApi(bookingId!, quoteId),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.quotes(userId, activeRole, bookingId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.detail(userId, activeRole, bookingId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.active(userId, activeRole),
      });
    },
  });
}

export function useConfirmPaymentMutation(bookingId?: string) {
  const { userId, activeRole } = useAuthScope();

  return useMutation({
    mutationFn: (payload: ConfirmPaymentPayload) => confirmPaymentApi(bookingId!, payload),
    onSuccess: (booking) => {
      queryClient.setQueryData<ActiveBooking>(
        queryKeys.bookings.detail(userId, activeRole, booking.id),
        booking,
      );
      queryClient.setQueryData<ActiveBooking | null>(
        queryKeys.bookings.active(userId, activeRole),
        null,
      );
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.providerHistoryRoot(userId, activeRole),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.provider.revenueRoot(userId, activeRole),
      });
    },
  });
}

export function useSubmitReviewMutation(bookingId?: string, providerId?: string | null) {
  const { userId, activeRole } = useAuthScope();

  return useMutation({
    mutationFn: (payload: CreateReviewPayload) => submitBookingReviewApi(bookingId!, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.detail(userId, activeRole, bookingId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bookings.customerHistoryRoot(userId, activeRole),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.provider.me(userId, activeRole),
      });
      if (providerId) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.provider.publicProfile(providerId),
        });
        void queryClient.invalidateQueries({
          queryKey: queryKeys.provider.reviews(providerId),
        });
      }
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
      queryKey: queryKeys.bookings.quotes(userId, activeRole, bookingId),
    });
    void queryClient.invalidateQueries({
      queryKey: queryKeys.bookings.active(userId, activeRole),
    });
    void queryClient.invalidateQueries({
      queryKey: queryKeys.bookings.customerHistoryRoot(userId, activeRole),
    });
    void queryClient.invalidateQueries({
      queryKey: queryKeys.bookings.providerHistoryRoot(userId, activeRole),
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
