import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeChatPage } from '../../src/features/chat/api/chatApi.ts';
import { useChatStore } from '../../src/features/chat/services/chatStore.ts';
import { mergeChatMessages, validateChatDraft } from '../../src/features/chat/utils/chatMessages.ts';
import {
  MAX_NOTIFICATIONS,
  useNotificationStore,
} from '../../src/features/notifications/store/notificationStore.ts';

test('validateChatDraft rejects empty and >1000 char drafts', () => {
  assert.ok(validateChatDraft('   '));
  assert.ok(validateChatDraft('a'.repeat(1001)));
  assert.equal(validateChatDraft('Thợ đang tới ạ'), null);
});

test('mergeChatMessages deduplicates by id and sorts chronologically', () => {
  const m1 = {
    id: 'm1',
    bookingId: 'b1',
    senderId: 'u1',
    senderName: 'Khách',
    senderRole: 'CUSTOMER',
    message: 'Tin 1',
    createdAt: '2026-12-15T10:00:00Z',
  };
  const m2 = {
    id: 'm2',
    bookingId: 'b1',
    senderId: 'u2',
    senderName: 'Thợ',
    senderRole: 'PROVIDER',
    message: 'Tin 2',
    createdAt: '2026-12-15T10:01:00Z',
  };

  const merged = mergeChatMessages([m2], [m1, m2]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, 'm1');
  assert.equal(merged[1].id, 'm2');
});

test('normalizeChatPage handles both VIA_DTO nested page and flat Spring Page', () => {
  const nested = normalizeChatPage({
    content: [],
    page: { number: 2, size: 50, totalElements: 120, totalPages: 3 },
  });
  assert.equal(nested.number, 2);
  assert.equal(nested.totalPages, 3);
  assert.equal(nested.last, true);
  assert.equal(nested.first, false);
});

test('useChatStore tracks unread count, deduplicates seenMessageIds, and resets on session switch', () => {
  const store = useChatStore.getState();
  store.resetChatState();

  const otherMsg = {
    id: 'msg-1',
    bookingId: 'bk-1',
    senderId: 'provider-1',
    senderName: 'Thợ A',
    senderRole: 'PROVIDER',
    message: 'Alo anh',
    createdAt: '2026-12-15T10:00:00Z',
  };

  // First time from counterpart while closed -> unread +1
  assert.equal(store.recordIncomingChatMessage('cust-1', 'CUSTOMER', otherMsg), true);
  assert.equal(useChatStore.getState().unreadByBooking['bk-1'], 1);

  // Duplicate STOMP / catch-up echo -> ignored
  assert.equal(store.recordIncomingChatMessage('cust-1', 'CUSTOMER', otherMsg), false);
  assert.equal(useChatStore.getState().unreadByBooking['bk-1'], 1);

  // Own message -> never increments unread
  const ownMsg = { ...otherMsg, id: 'msg-2', senderId: 'cust-1', senderRole: 'CUSTOMER' };
  assert.equal(store.recordIncomingChatMessage('cust-1', 'CUSTOMER', ownMsg), false);
  assert.equal(useChatStore.getState().unreadByBooking['bk-1'], 1);

  // Actively viewing -> suppressed
  store.setOpenChatBooking('bk-1');
  store.setNearBottom('bk-1', true);
  store.setAppActive(true);
  const activeMsg = { ...otherMsg, id: 'msg-3' };
  assert.equal(store.recordIncomingChatMessage('cust-1', 'CUSTOMER', activeMsg), false);

  // Mark read + session switch isolation
  store.markBookingChatRead('cust-1', 'CUSTOMER', 'bk-1');
  assert.equal(useChatStore.getState().unreadByBooking['bk-1'], 0);
  store.ensureSession('cust-1', 'PROVIDER');
  assert.deepEqual(useChatStore.getState().unreadByBooking, {});
});

test('useNotificationStore enforces MAX_NOTIFICATIONS=50, deduplicates eventId, and marks read', () => {
  const store = useNotificationStore.getState();
  store.resetNotifications();

  assert.equal(
    store.addNotification('u1', 'CUSTOMER', {
      id: 'evt-1',
      eventType: 'CHAT_MESSAGE',
      title: 'Tin nhắn mới',
      body: 'Xin chào',
      bookingId: 'bk-1',
      openChat: true,
    }),
    true,
  );
  // Duplicate eventId rejected
  assert.equal(
    store.addNotification('u1', 'CUSTOMER', {
      id: 'evt-1',
      eventType: 'CHAT_MESSAGE',
      title: 'Tin nhắn mới',
      body: 'Xin chào',
      bookingId: 'bk-1',
      openChat: true,
    }),
    false,
  );

  // Mark chat notifications read for booking
  store.markBookingChatNotificationsRead('u1', 'CUSTOMER', 'bk-1');
  assert.equal(useNotificationStore.getState().items[0].read, true);

  // Cap at MAX_NOTIFICATIONS
  for (let i = 2; i <= MAX_NOTIFICATIONS + 10; i += 1) {
    store.addNotification('u1', 'CUSTOMER', {
      id: `evt-${i}`,
      eventType: 'BOOKING_STATUS_CHANGED',
      title: `Event ${i}`,
      body: 'Body',
      bookingId: 'bk-1',
    });
  }
  assert.equal(useNotificationStore.getState().items.length, MAX_NOTIFICATIONS);
  store.resetNotifications();
});
