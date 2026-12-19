import { useChatStore } from '@/features/chat/services/chatStore';
import {
  parsePushNotificationData,
  resolvePushNavigationTarget,
  shouldDisplayForegroundNotification,
} from '@/features/notifications/services/pushNotificationPure';
import { useNotificationStore } from '@/features/notifications/store/notificationStore';
import { resolveProviderGpsMode } from '@/features/provider/services/providerBackgroundLocationPure';
import { useAuthStore } from '@/stores/authStore';
import { useNetworkStore } from '@/stores/networkStore';

describe('Offline, Realtime Deduplication & Role Isolation Integration (Mocked — AAA)', () => {
  beforeEach(() => {
    useAuthStore.getState().clearSession();
    useChatStore.getState().resetChatState();
    useNotificationStore.getState().resetNotifications();
    useNetworkStore.getState().resetNetworkState();
  });

  it('suppresses duplicate native push banner after STOMP notification arrives first', () => {
    // Arrange
    const notifStore = useNotificationStore.getState();
    notifStore.addNotification('u1', 'CUSTOMER', {
      id: 'evt-stomp-1',
      eventType: 'QUOTE_NEW',
      title: 'Có báo giá mới',
      body: 'Thợ đã gửi báo giá',
      bookingId: 'bk-1',
    });
    const pushData = parsePushNotificationData({
      eventId: 'evt-stomp-1',
      eventType: 'QUOTE_NEW',
      bookingId: 'bk-1',
      targetRole: 'CUSTOMER',
    });

    // Act
    const shouldShow = shouldDisplayForegroundNotification({
      data: pushData,
      activeRole: 'CUSTOMER',
      seenEventIds: useNotificationStore.getState().seenEventIds,
    });

    // Assert
    expect(shouldShow).toBe(false);
    expect(resolvePushNavigationTarget(pushData, 'CUSTOMER')).toEqual({
      pathname: '/customer/bookings/[bookingId]',
      params: { bookingId: 'bk-1' },
    });
  });

  it('stops provider background GPS immediately when user switches role to CUSTOMER', () => {
    // Arrange
    const providerMode = resolveProviderGpsMode({
      role: 'PROVIDER',
      approvalStatus: 'APPROVED',
      isActive: true,
      bookingStatus: 'PROVIDER_EN_ROUTE',
    });

    // Act
    const customerMode = resolveProviderGpsMode({
      role: 'CUSTOMER',
      approvalStatus: 'APPROVED',
      isActive: true,
      bookingStatus: 'PROVIDER_EN_ROUTE',
    });

    // Assert
    expect(providerMode).toBe('EN_ROUTE');
    expect(customerMode).toBe('OFF');
  });

  it('tracks offline -> online recovery transition for query/WS re-sync', () => {
    // Arrange
    useNetworkStore.getState().setOnline(false);
    expect(useNetworkStore.getState().isOffline).toBe(true);

    // Act
    useNetworkStore.getState().setOnline(true);

    // Assert
    expect(useNetworkStore.getState().isOffline).toBe(false);
    expect(useNetworkStore.getState().wasOffline).toBe(true);
    expect(useNetworkStore.getState().lastChangedAtMs).not.toBeNull();
  });
});
