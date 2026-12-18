import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import { queryClient } from '@/api/queryClient';
import { queryKeys } from '@/api/queryKeys';
import { getBookingByIdApi } from '@/features/bookings/api/bookingApi';
import { getIncomingOffersApi } from '@/features/provider/api/providerApi';
import { useAuthStore } from '@/stores/authStore';
import { resolveActiveRole } from '@/utils/roles';
import { parsePushNotificationData, resolvePushNavigationTarget } from '../services/pushNotificationPure';
import {
  configureNativePushHandler,
  registerCurrentDevicePushToken,
} from '../services/pushNotificationService';

export function usePushNotifications(): void {
  const router = useRouter();
  const authStatus = useAuthStore((s) => s.status);
  const user = useAuthStore((s) => s.user);
  const activeRole = resolveActiveRole(user);
  const handledResponseIds = useRef<Set<string>>(new Set());

  useEffect(() => {
    configureNativePushHandler();
  }, []);

  useEffect(() => {
    if (authStatus !== 'authenticated' || !user?.id) return;
    if (activeRole !== 'CUSTOMER' && activeRole !== 'PROVIDER') return;

    void registerCurrentDevicePushToken(user.id, activeRole);

    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void registerCurrentDevicePushToken(user.id, activeRole);
      }
    });
    return () => sub.remove();
  }, [authStatus, user?.id, activeRole]);

  const handleNotificationResponse = useCallback(
    async (response: Notifications.NotificationResponse | null) => {
      if (!response) return;
      const responseId = response.notification.request.identifier;
      if (handledResponseIds.current.has(responseId)) {
        return;
      }
      handledResponseIds.current.add(responseId);

      const auth = useAuthStore.getState();
      if (auth.status !== 'authenticated' || !auth.user?.id) {
        return;
      }
      const role = resolveActiveRole(auth.user);
      const data = parsePushNotificationData(response.notification.request.content.data);
      const target = resolvePushNavigationTarget(data, role);
      if (!target) {
        return;
      }

      try {
        if (target.pathname === '/provider/offers/[offerId]') {
          const incoming = await getIncomingOffersApi();
          const stillAvailable = incoming.some((o) => o.offerId === target.params.offerId);
          void queryClient.invalidateQueries({
            queryKey: queryKeys.provider.incomingOffers(auth.user.id, 'PROVIDER'),
          });
          if (!stillAvailable) {
            router.push('/provider');
            return;
          }
          router.push({
            pathname: '/provider/offers/[offerId]',
            params: target.params,
          });
          return;
        }

        if (
          target.pathname === '/customer/bookings/[bookingId]' ||
          target.pathname === '/provider/bookings/[bookingId]'
        ) {
          // Verify access & fresh booking state from Backend before navigating
          await getBookingByIdApi(target.params.bookingId);
          if (role === 'CUSTOMER' || role === 'PROVIDER') {
            void queryClient.invalidateQueries({
              queryKey: queryKeys.bookings.detail(auth.user.id, role, target.params.bookingId),
            });
            void queryClient.invalidateQueries({
              queryKey: queryKeys.bookings.active(auth.user.id, role),
            });
          }
          router.push(target);
          return;
        }

        router.push(target);
      } catch {
        // If booking/offer is no longer accessible or expired, route safely to role home
        router.push(role === 'PROVIDER' ? '/provider' : '/customer');
      }
    },
    [router],
  );

  useEffect(() => {
    if (Platform.OS === 'web' || authStatus !== 'authenticated') {
      return;
    }

    let active = true;
    void Notifications.getLastNotificationResponseAsync()
      .then((last) => {
        if (active && last) {
          void handleNotificationResponse(last);
        }
      })
      .catch(() => { });

    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      void handleNotificationResponse(response);
    });

    return () => {
      active = false;
      sub.remove();
    };
  }, [authStatus, handleNotificationResponse]);
}
