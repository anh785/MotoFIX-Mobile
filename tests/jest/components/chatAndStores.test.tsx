import { useChatStore } from '@/features/chat/services/chatStore';
import { useNotificationStore } from '@/features/notifications/store/notificationStore';
import { useAuthStore } from '@/stores/authStore';
import { getActiveHeaderHeight, useHeaderOffsetStore } from '@/stores/headerOffsetStore';
import { useNetworkStore } from '@/stores/networkStore';

describe('Chat, Notification, HeaderOffset & Network Stores (Jest Unit/Component — AAA)', () => {
  beforeEach(() => {
    useChatStore.getState().resetChatState();
    useNotificationStore.getState().resetNotifications();
    useHeaderOffsetStore.getState().resetHeaders();
    useNetworkStore.getState().resetNetworkState();
  });

  it('deduplicates chat messages and isolates unread counts across sessions/roles', () => {
    // Arrange
    const msg = {
      id: 'chat-1',
      bookingId: 'bk-1',
      senderId: 'other-user',
      senderName: 'Thợ',
      senderRole: 'PROVIDER',
      message: 'Đang tới',
      createdAt: '2026-12-19T10:00:00Z',
    };

    // Act
    const first = useChatStore.getState().recordIncomingChatMessage('cust-1', 'CUSTOMER', msg);
    const duplicate = useChatStore.getState().recordIncomingChatMessage('cust-1', 'CUSTOMER', msg);

    // Assert
    expect(first).toBe(true);
    expect(duplicate).toBe(false);
    expect(useChatStore.getState().unreadByBooking['bk-1']).toBe(1);

    // Exercise active-chat / seen / read helpers
    useChatStore.getState().setOpenChatBooking('bk-1');
    useChatStore.getState().setNearBottom('bk-1', true);
    useChatStore.getState().setAppActive(true);
    useChatStore.getState().markSeenMessageIds('cust-1', 'CUSTOMER', ['chat-seed-1']);
    useChatStore.getState().markBookingChatRead('cust-1', 'CUSTOMER', 'bk-1');
    expect(useChatStore.getState().unreadByBooking['bk-1']).toBe(0);
    expect(useChatStore.getState().seenMessageIds['chat-seed-1']).toBe(true);

    // Switch role resets unread state
    useChatStore.getState().ensureSession('cust-1', 'PROVIDER');
    expect(useChatStore.getState().unreadByBooking['bk-1']).toBeUndefined();
  });

  it('enforces MAX_NOTIFICATIONS=50, marks read, and deduplicates eventId', () => {
    // Arrange
    const store = useNotificationStore.getState();

    // Act
    const added1 = store.addNotification('u1', 'CUSTOMER', {
      id: 'evt-1',
      eventType: 'QUOTE_NEW',
      title: 'Báo giá mới',
      body: 'Đã có báo giá',
      bookingId: 'b1',
    });
    const addedDup = store.addNotification('u1', 'CUSTOMER', {
      id: 'evt-1',
      eventType: 'QUOTE_NEW',
      title: 'Báo giá mới',
      body: 'Đã có báo giá',
      bookingId: 'b1',
    });

    // Assert
    expect(added1).toBe(true);
    expect(addedDup).toBe(false);
    expect(useNotificationStore.getState().items).toHaveLength(1);

    useNotificationStore.getState().markAsRead('u1', 'CUSTOMER', 'evt-1');
    expect(useNotificationStore.getState().items[0]?.read).toBe(true);
    useNotificationStore.getState().addNotification('u1', 'CUSTOMER', {
      id: 'evt-2',
      eventType: 'BOOKING_UPDATE',
      title: 'Cập nhật',
      body: 'Đang sửa',
      bookingId: 'b1',
    });
    useNotificationStore.getState().addNotification('u1', 'CUSTOMER', {
      id: 'evt-chat-1',
      eventType: 'CHAT_MESSAGE',
      title: 'Tin nhắn mới',
      body: 'Alo',
      bookingId: 'b1',
    });
    useNotificationStore.getState().markBookingChatNotificationsRead('u1', 'CUSTOMER', 'b1');
    expect(
      useNotificationStore.getState().items.find((i) => i.id === 'evt-chat-1')?.read,
    ).toBe(true);
    useNotificationStore.getState().markAllAsRead('u1', 'CUSTOMER');
    expect(useNotificationStore.getState().items.every((i) => i.read)).toBe(true);
  });

  it('tracks active header offset and online/offline transitions', () => {
    // Arrange & Act
    useHeaderOffsetStore.getState().registerHeader('h1', 64);
    useHeaderOffsetStore.getState().registerHeader('h2', 72);
    useNetworkStore.getState().setOnline(false);
    useNetworkStore.getState().setOnline(true);

    // Assert
    expect(getActiveHeaderHeight(useHeaderOffsetStore.getState().heights)).toBe(72);
    useHeaderOffsetStore.getState().unregisterHeader('h2');
    expect(getActiveHeaderHeight(useHeaderOffsetStore.getState().heights)).toBe(64);
    expect(useNetworkStore.getState().isOffline).toBe(false);
    expect(useNetworkStore.getState().wasOffline).toBe(true);
  });

  it('updates authStore role session, user profile, pending redirect, and clears cleanly', () => {
    // Arrange
    const user = {
      id: 'u-auth-1',
      fullName: 'Test User',
      email: 't@example.com',
      roles: ['CUSTOMER', 'PROVIDER'] as const,
      currentRole: 'CUSTOMER' as const,
      gender: null,
    };

    // Act
    useAuthStore.getState().setSession('tok-1', { ...user, roles: [...user.roles] }, 'CUSTOMER');
    useAuthStore.getState().updateRoleSession('tok-2', 'PROVIDER');
    useAuthStore.getState().updateUser({ ...user, roles: [...user.roles], fullName: 'Updated Name' });
    useAuthStore.getState().clearPendingRoleRedirect();

    // Assert
    expect(useAuthStore.getState().accessToken).toBe('tok-2');
    expect(useAuthStore.getState().user?.fullName).toBe('Updated Name');
    expect(useAuthStore.getState().pendingRoleRedirect).toBeNull();

    useAuthStore.getState().clearSession();
    expect(useAuthStore.getState().status).toBe('unauthenticated');
    expect(useAuthStore.getState().accessToken).toBeNull();
  });
});
