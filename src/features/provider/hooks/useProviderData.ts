import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { useCallback, useEffect } from 'react';
import { normalizeApiError } from '@/api/errorHandler';
import { queryClient } from '@/api/queryClient';
import { queryKeys } from '@/api/queryKeys';
import { useToast } from '@/components/ui';
import { useWebSocketStatus, useWebSocketSubscription } from '@/hooks/useWebSocket';
import { wsClient } from '@/services/wsClient';
import { useAuthStore } from '@/stores/authStore';
import type { ActiveBooking, BookingHistoryFilter } from '@/types/booking';
import type {
  AcceptOfferRequest,
  DeclineOfferRequest,
  ProviderOfferSyncEvent,
  ProviderProfileRequest,
  ProviderProfileResponse,
} from '@/types/provider';
import { extractUserRoles, resolveActiveRole } from '@/utils/roles';
import {
  acceptOfferApi,
  getAcceptedOfferDetailApi,
  getAcceptedOffersApi,
  getIncomingOfferDetailApi,
  getIncomingOffersApi,
  getMyProviderProfileApi,
  getProviderBookingsApi,
  getProviderRevenueApi,
  getProviderReviewsApi,
  registerProviderProfileApi,
  rejectOfferApi,
  toggleProviderActiveApi,
  updateMyProviderProfileApi,
} from '../api/providerApi';
import { providerLocationService } from '../services/providerLocationService';

function useProviderAuthScope() {
  const user = useAuthStore((s) => s.user);
  const status = useAuthStore((s) => s.status);
  const activeRole = resolveActiveRole(user);
  return {
    user,
    userId: user?.id,
    activeRole,
    isAuthenticated: status === 'authenticated' && Boolean(user?.id),
  };
}

export function useProviderProfile(enabled = true) {
  const { user, userId, activeRole, isAuthenticated } = useProviderAuthScope();

  const query = useQuery({
    queryKey: queryKeys.provider.me(userId, activeRole),
    queryFn: () => getMyProviderProfileApi(),
    enabled: enabled && isAuthenticated,
    staleTime: 20_000,
    refetchInterval: (q) => (q.state.data?.approvalStatus === 'PENDING' ? 12_000 : false),
  });

  // Unlock Customer -> Provider role switch automatically when admin approves pending profile
  useEffect(() => {
    const profile = query.data;
    if (!profile || activeRole !== 'CUSTOMER' || profile.approvalStatus !== 'APPROVED') return;
    const roles = extractUserRoles(user);
    if (!roles.includes('PROVIDER')) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.auth.me(userId, activeRole) });
    }
  }, [query.data, activeRole, user, userId]);

  return query;
}

export function useRegisterProviderProfileMutation() {
  const { userId, activeRole } = useProviderAuthScope();

  return useMutation({
    mutationFn: (payload: ProviderProfileRequest) => registerProviderProfileApi(payload),
    onSuccess: (profile) => {
      queryClient.setQueryData<ProviderProfileResponse | null>(
        queryKeys.provider.me(userId, activeRole),
        profile,
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.provider.me(userId, activeRole) });
    },
  });
}

export function useUpdateProviderProfileMutation() {
  const { userId, activeRole } = useProviderAuthScope();

  return useMutation({
    mutationFn: (payload: ProviderProfileRequest) => updateMyProviderProfileApi(payload),
    onSuccess: (profile) => {
      providerLocationService.stopTracking();
      queryClient.setQueryData<ProviderProfileResponse | null>(
        queryKeys.provider.me(userId, activeRole),
        profile,
      );
      void queryClient.invalidateQueries({
        queryKey: queryKeys.provider.incomingOffers(userId, activeRole),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.provider.acceptedOffers(userId, activeRole),
      });
    },
  });
}

export function useToggleProviderActiveMutation() {
  const { userId, activeRole } = useProviderAuthScope();

  return useMutation({
    mutationFn: async ({
      nextActive,
      hasActiveBooking,
    }: {
      nextActive: boolean;
      hasActiveBooking: boolean;
    }) => {
      if (nextActive) {
        await providerLocationService.syncNow({ forceFresh: true });
      }
      const updated = await toggleProviderActiveApi(nextActive);
      return { updated, nextActive, hasActiveBooking };
    },
    onSuccess: ({ updated, nextActive, hasActiveBooking }) => {
      queryClient.setQueryData<ProviderProfileResponse | null>(
        queryKeys.provider.me(userId, activeRole),
        updated,
      );
      if (nextActive) {
        providerLocationService.startTracking();
      } else if (!hasActiveBooking) {
        providerLocationService.stopTracking();
      }
      void queryClient.invalidateQueries({
        queryKey: queryKeys.provider.incomingOffers(userId, activeRole),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.provider.acceptedOffers(userId, activeRole),
      });
    },
  });
}

export function useIncomingOffers(enabled = true) {
  const { userId, activeRole, isAuthenticated } = useProviderAuthScope();
  const wsStatus = useWebSocketStatus();
  const shouldPoll = wsStatus === 'reconnecting' || wsStatus === 'disconnected';

  return useQuery({
    queryKey: queryKeys.provider.incomingOffers(userId, activeRole),
    queryFn: () => getIncomingOffersApi(),
    enabled: enabled && isAuthenticated && activeRole === 'PROVIDER',
    refetchInterval: shouldPoll ? 12_000 : false,
    staleTime: 5_000,
  });
}

export function useAcceptedOffers(enabled = true) {
  const { userId, activeRole, isAuthenticated } = useProviderAuthScope();
  const wsStatus = useWebSocketStatus();
  const shouldPoll = wsStatus === 'reconnecting' || wsStatus === 'disconnected';

  return useQuery({
    queryKey: queryKeys.provider.acceptedOffers(userId, activeRole),
    queryFn: () => getAcceptedOffersApi(),
    enabled: enabled && isAuthenticated && activeRole === 'PROVIDER',
    refetchInterval: shouldPoll ? 15_000 : false,
    staleTime: 5_000,
  });
}

export function useIncomingOfferDetail(offerId?: string, enabled = true) {
  const { userId, activeRole, isAuthenticated } = useProviderAuthScope();
  const wsStatus = useWebSocketStatus();
  const shouldPoll = wsStatus === 'reconnecting' || wsStatus === 'disconnected';

  return useQuery({
    queryKey: queryKeys.provider.incomingOfferDetail(userId, activeRole, offerId),
    queryFn: () => getIncomingOfferDetailApi(offerId!),
    enabled: enabled && isAuthenticated && activeRole === 'PROVIDER' && Boolean(offerId),
    retry: false,
    refetchInterval: shouldPoll ? 12_000 : false,
    staleTime: 5_000,
  });
}

export function useAcceptedOfferDetail(offerId?: string, enabled = true) {
  const { userId, activeRole, isAuthenticated } = useProviderAuthScope();
  const wsStatus = useWebSocketStatus();
  const shouldPoll = wsStatus === 'reconnecting' || wsStatus === 'disconnected';

  return useQuery({
    queryKey: queryKeys.provider.acceptedOfferDetail(userId, activeRole, offerId),
    queryFn: () => getAcceptedOfferDetailApi(offerId!),
    enabled: enabled && isAuthenticated && activeRole === 'PROVIDER' && Boolean(offerId),
    retry: false,
    refetchInterval: shouldPoll ? 15_000 : false,
    staleTime: 5_000,
  });
}

export function useAcceptOfferMutation(offerId?: string) {
  const { userId, activeRole } = useProviderAuthScope();

  return useMutation({
    mutationFn: async (payload: AcceptOfferRequest) => {
      try {
        return await acceptOfferApi(offerId!, payload);
      } catch (err) {
        const apiErr = normalizeApiError(err);
        if (apiErr.status === 0) {
          // Network/timeout recovery matching FE: check if Backend already persisted ACCEPTED
          try {
            const accepted = await getAcceptedOfferDetailApi(offerId!);
            if (accepted && accepted.status === 'ACCEPTED') {
              return {
                offerId: accepted.offerId,
                bookingId: accepted.bookingId,
                status: accepted.status,
                estimatedMin: accepted.estimatedMin,
                estimatedMax: accepted.estimatedMax,
                estimatedArrivalMinutes: accepted.estimatedArrivalMinutes,
                note: accepted.note,
                customerName: accepted.customerName,
                customerAvatarUrl: accepted.customerAvatarUrl,
              };
            }
          } catch {
            // Fall through to original network error
          }
        }
        throw err;
      }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.provider.incomingOffers(userId, activeRole),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.provider.acceptedOffers(userId, activeRole),
      });
      if (offerId) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.provider.acceptedOfferDetail(userId, activeRole, offerId),
        });
      }
    },
  });
}

export function useRejectOfferMutation(offerId?: string) {
  const { userId, activeRole } = useProviderAuthScope();

  return useMutation({
    mutationFn: (payload?: DeclineOfferRequest) => rejectOfferApi(offerId!, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.provider.incomingOffers(userId, activeRole),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.provider.acceptedOffers(userId, activeRole),
      });
    },
  });
}

export function useProviderBookingHistory(
  status: BookingHistoryFilter,
  page: number,
  size = 10,
  enabled = true,
) {
  const { userId, activeRole, isAuthenticated } = useProviderAuthScope();

  return useQuery({
    queryKey: queryKeys.bookings.providerHistory(userId, activeRole, status, page, size),
    queryFn: () => getProviderBookingsApi(status, page, size),
    enabled: enabled && isAuthenticated && activeRole === 'PROVIDER',
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });
}

export function useProviderRevenue(date: string) {
  const { userId, activeRole, isAuthenticated } = useProviderAuthScope();

  return useQuery({
    queryKey: queryKeys.provider.revenue(userId, activeRole, date),
    queryFn: () => getProviderRevenueApi(date),
    enabled: isAuthenticated && activeRole === 'PROVIDER' && Boolean(date),
    staleTime: 15_000,
  });
}

export function useProviderReviews(providerId?: string | null) {
  return useQuery({
    queryKey: queryKeys.provider.reviews(providerId ?? undefined),
    queryFn: () => getProviderReviewsApi(providerId!),
    enabled: Boolean(providerId),
    staleTime: 30_000,
  });
}

export function useProviderRealtimeSync(providerProfileId?: string | null) {
  const { userId, activeRole } = useProviderAuthScope();
  const { showToast } = useToast();

  const syncAllProviderQueries = useCallback(() => {
    void queryClient.invalidateQueries({
      queryKey: queryKeys.provider.incomingOffers(userId, activeRole),
    });
    void queryClient.invalidateQueries({
      queryKey: queryKeys.provider.acceptedOffers(userId, activeRole),
    });
    void queryClient.invalidateQueries({
      queryKey: queryKeys.bookings.active(userId, activeRole),
    });
  }, [userId, activeRole]);

  const handleMessage = useCallback(
    (message: { body: string }) => {
      try {
        const event = JSON.parse(message.body) as ProviderOfferSyncEvent;
        if (event.eventType === 'OFFER_NEW') {
          showToast('Có yêu cầu cứu hộ mới gần bạn!', 'info');
        } else if (event.eventType === 'PROVIDER_SELECTED') {
          showToast('Khách hàng đã chọn bạn! Hãy vào đơn để bắt đầu di chuyển.', 'success');
          void queryClient.invalidateQueries({
            queryKey: queryKeys.provider.me(userId, activeRole),
          });
        }
        if (event.offerId) {
          void queryClient.invalidateQueries({
            queryKey: queryKeys.provider.incomingOfferDetail(userId, activeRole, event.offerId),
          });
          void queryClient.invalidateQueries({
            queryKey: queryKeys.provider.acceptedOfferDetail(userId, activeRole, event.offerId),
          });
        }
      } catch {
        // Malformed payload: still refresh lists
      }
      syncAllProviderQueries();
    },
    [showToast, syncAllProviderQueries, userId, activeRole],
  );

  useWebSocketSubscription(
    providerProfileId && activeRole === 'PROVIDER'
      ? `/topic/providers/${providerProfileId}/offers`
      : null,
    handleMessage,
    Boolean(providerProfileId && activeRole === 'PROVIDER'),
  );

  useEffect(() => {
    if (!providerProfileId || activeRole !== 'PROVIDER') return;
    return wsClient.onReconnect(syncAllProviderQueries);
  }, [providerProfileId, activeRole, syncAllProviderQueries]);
}

export function isNonTerminalActiveBooking(booking?: ActiveBooking | null): boolean {
  if (!booking) return false;
  return booking.status !== 'COMPLETED' && booking.status !== 'CANCELLED';
}
