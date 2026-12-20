import { useEffect } from 'react';
import { AppState } from 'react-native';
import { queryClient } from '@/api/queryClient';
import { queryKeys } from '@/api/queryKeys';
import { useToast } from '@/components/ui';
import { CHAT_PAGE_SIZE } from '@/features/chat/api/chatApi';
import { useChatStore } from '@/features/chat/services/chatStore';
import { mergeChatMessages } from '@/features/chat/utils/chatMessages';
import { useProviderProfile } from '@/features/provider/hooks/useProviderData';
import { getActiveVoiceCallApi } from '@/features/voice/api/voiceApi';
import { useVoiceCall } from '@/features/voice/context/VoiceCallProvider';
import { useVoiceCallStore } from '@/features/voice/stores/voiceCallStore';
import { useWebSocketSubscription } from '@/hooks/useWebSocket';
import { wsClient } from '@/services/wsClient';
import { useAuthStore } from '@/stores/authStore';
import type { ActiveBooking, BookingSyncEvent } from '@/types/booking';
import type { ChatHistoryCache, ChatMessageResponse } from '@/types/chat';
import type { ProviderOfferSyncEvent } from '@/types/provider';
import type { VoiceCallResponse } from '@/types/voice';
import { canReadBookingChat } from '@/utils/bookingRules';
import { resolveActiveRole } from '@/utils/roles';
import { useNotificationStore, type NotificationRole } from '../store/notificationStore';

function toNotifRole(role: ReturnType<typeof resolveActiveRole>): NotificationRole | null {
  return role === 'CUSTOMER' || role === 'PROVIDER' ? role : null;
}

function formatStatusNotification(
  status?: string | null,
): { title: string; body: string } | null {
  switch (status) {
    case 'PROVIDER_EN_ROUTE':
      return {
        title: 'Thợ đang trên đường đến',
        body: 'Thợ sửa xe đã xuất phát tới vị trí của bạn.',
      };
    case 'INSPECTING':
      return {
        title: 'Thợ đã đến nơi',
        body: 'Thợ đang kiểm tra tình trạng xe và sẽ sớm gửi báo giá.',
      };
    case 'IN_PROGRESS':
      return {
        title: 'Đang tiến hành sửa chữa',
        body: 'Thợ đang thực hiện sửa chữa theo báo giá đã duyệt.',
      };
    case 'WAITING_PAYMENT':
      return {
        title: 'Sửa chữa hoàn tất',
        body: 'Vui lòng kiểm tra xe và tiến hành thanh toán cho thợ.',
      };
    default:
      return null;
  }
}

export function useRealtimeNotifications(options?: { booking?: ActiveBooking | null }) {
  const user = useAuthStore((s) => s.user);
  const authStatus = useAuthStore((s) => s.status);
  const notifRole = toNotifRole(resolveActiveRole(user));
  const isAuthenticated = authStatus === 'authenticated' && Boolean(user?.id) && Boolean(notifRole);
  const { showToast } = useToast();
  const {
    handleIncomingEvent: handleIncomingVoiceCall,
    handleCallAcceptedEvent: handleAcceptedVoiceCall,
    handleCallEndedEvent: handleEndedVoiceCall,
  } = useVoiceCall();

  const providerProfileQuery = useProviderProfile(isAuthenticated && notifRole === 'PROVIDER');
  const providerProfileId = providerProfileQuery.data?.id ?? null;

  const targetBooking = options?.booking ?? null;
  const targetBookingId = targetBooking?.id ?? null;
  const isNonTerminal =
    targetBooking != null &&
    targetBooking.status !== 'COMPLETED' &&
    targetBooking.status !== 'CANCELLED';

  useEffect(() => {
    useNotificationStore.getState().ensureSession(user?.id, notifRole);
    useChatStore.getState().ensureSession(user?.id, notifRole);
  }, [user?.id, notifRole]);

  // 1. Booking lifecycle & quote events
  useWebSocketSubscription(
    isAuthenticated && targetBookingId && isNonTerminal
      ? `/topic/bookings/${targetBookingId}`
      : null,
    (message) => {
      if (!user?.id || !notifRole || !targetBookingId) return;
      try {
        const parsed = JSON.parse(message.body) as BookingSyncEvent;
        if (parsed.bookingId && parsed.bookingId !== targetBookingId) return;
        if (parsed.eventType === 'VOICE_CALL_RINGING' && parsed.data) {
          handleIncomingVoiceCall(parsed.data as VoiceCallResponse);
          return;
        }
        if (parsed.eventType === 'VOICE_CALL_ACCEPTED' && parsed.data) {
          handleAcceptedVoiceCall(parsed.data as VoiceCallResponse);
          return;
        }
        if (parsed.eventType === 'VOICE_CALL_ENDED' && parsed.data) {
          handleEndedVoiceCall(parsed.data as VoiceCallResponse);
          return;
        }
        if (parsed.actorId && parsed.actorId === user.id) return;

        const notifId =
          parsed.eventId ||
          `${parsed.eventType}-${targetBookingId}-${parsed.timestamp || Date.now()}`;
        const notifStore = useNotificationStore.getState();

        if (notifRole === 'CUSTOMER') {
          switch (parsed.eventType) {
            case 'OFFER_ACCEPTED': {
              const added = notifStore.addNotification(user.id, notifRole, {
                id: notifId,
                eventType: parsed.eventType,
                title: 'Có thợ đồng ý nhận yêu cầu',
                body: parsed.message || 'Một thợ sửa xe vừa gửi báo giá dự kiến cho bạn.',
                bookingId: targetBookingId,
                offerId: parsed.offerId ?? null,
              });
              if (added) showToast('Có thợ mới gửi báo giá dự kiến!', 'info');
              break;
            }
            case 'BOOKING_STATUS_CHANGED': {
              const copy = formatStatusNotification(parsed.status);
              if (copy) {
                const added = notifStore.addNotification(user.id, notifRole, {
                  id: notifId,
                  eventType: parsed.eventType,
                  title: copy.title,
                  body: parsed.message || copy.body,
                  bookingId: targetBookingId,
                });
                if (added) showToast(copy.title, 'info');
              }
              break;
            }
            case 'QUOTE_NEW': {
              const added = notifStore.addNotification(user.id, notifRole, {
                id: notifId,
                eventType: parsed.eventType,
                title: 'Có báo giá mới',
                body: parsed.message || 'Thợ đã gửi báo giá chi tiết. Chạm để xem và duyệt.',
                bookingId: targetBookingId,
              });
              if (added) showToast('Thợ đã gửi báo giá sửa chữa mới!', 'info');
              break;
            }
            case 'QUOTE_REVISED': {
              const added = notifStore.addNotification(user.id, notifRole, {
                id: notifId,
                eventType: parsed.eventType,
                title: 'Báo giá đã thay đổi',
                body: parsed.message || 'Thợ vừa điều chỉnh báo giá sửa chữa.',
                bookingId: targetBookingId,
              });
              if (added) showToast('Thợ vừa gửi báo giá điều chỉnh!', 'info');
              break;
            }
            case 'QUOTE_ROLLBACK': {
              const added = notifStore.addNotification(user.id, notifRole, {
                id: notifId,
                eventType: parsed.eventType,
                title: 'Báo giá điều chỉnh đã được hủy',
                body: parsed.message || 'Đơn tiếp tục áp dụng báo giá đã duyệt trước đó.',
                bookingId: targetBookingId,
              });
              if (added) showToast('Báo giá điều chỉnh đã được hủy.', 'info');
              break;
            }
            case 'BOOKING_COMPLETED_REPAIR': {
              const added = notifStore.addNotification(user.id, notifRole, {
                id: notifId,
                eventType: parsed.eventType,
                title: 'Sửa chữa hoàn tất, chờ thanh toán',
                body: parsed.message || 'Thợ đã hoàn thành sửa chữa. Vui lòng thanh toán.',
                bookingId: targetBookingId,
              });
              if (added) showToast('Sửa chữa hoàn tất, chờ thanh toán!', 'success');
              break;
            }
            case 'PAYMENT_CONFIRMED': {
              const added = notifStore.addNotification(user.id, notifRole, {
                id: notifId,
                eventType: parsed.eventType,
                title: 'Thanh toán đã được xác nhận',
                body: parsed.message || 'Cảm ơn bạn đã sử dụng dịch vụ MotoFix!',
                bookingId: targetBookingId,
              });
              if (added) showToast('Thanh toán đã được xác nhận!', 'success');
              void queryClient.invalidateQueries({
                queryKey: queryKeys.bookings.detail(user.id, notifRole, targetBookingId),
              });
              void queryClient.invalidateQueries({
                queryKey: queryKeys.bookings.active(user.id, notifRole),
              });
              void queryClient.invalidateQueries({
                queryKey: queryKeys.bookings.customerHistoryRoot(user.id, notifRole),
              });
              break;
            }
            case 'BOOKING_CANCELLED': {
              const added = notifStore.addNotification(user.id, notifRole, {
                id: notifId,
                eventType: parsed.eventType,
                title: 'Đơn cứu hộ đã bị hủy',
                body: parsed.message || 'Đơn cứu hộ của bạn đã được hủy.',
                bookingId: targetBookingId,
              });
              if (added) showToast('Đơn cứu hộ đã bị hủy.', 'info');
              break;
            }
            default:
              break;
          }
        } else if (notifRole === 'PROVIDER') {
          switch (parsed.eventType) {
            case 'QUOTE_ACCEPTED': {
              const added = notifStore.addNotification(user.id, notifRole, {
                id: notifId,
                eventType: parsed.eventType,
                title: 'Khách hàng đã chấp nhận báo giá',
                body: parsed.message || 'Bạn có thể tiến hành sửa chữa ngay.',
                bookingId: targetBookingId,
              });
              if (added) showToast('Khách hàng đã chấp nhận báo giá!', 'success');
              break;
            }
            case 'BOOKING_CANCELLED': {
              const added = notifStore.addNotification(user.id, notifRole, {
                id: notifId,
                eventType: parsed.eventType,
                title: 'Khách hàng đã hủy đơn',
                body: parsed.message || 'Đơn cứu hộ đã bị khách hàng hủy.',
                bookingId: targetBookingId,
              });
              if (added) showToast('Khách hàng đã hủy đơn cứu hộ.', 'info');
              break;
            }
            default:
              break;
          }
        }
      } catch {
        // Ignore malformed event
      }
    },
    isAuthenticated && Boolean(targetBookingId) && isNonTerminal,
  );

  // 2. Booking Chat Realtime (/topic/bookings/{bookingId}/chat)
  const canChat = isAuthenticated && Boolean(targetBookingId) && canReadBookingChat(targetBooking);
  useWebSocketSubscription(
    canChat ? `/topic/bookings/${targetBookingId}/chat` : null,
    (message) => {
      if (!user?.id || !notifRole || !targetBookingId) return;
      try {
        const parsed = JSON.parse(message.body) as BookingSyncEvent;
        if (parsed.eventType !== 'CHAT_MESSAGE' || !parsed.data) return;
        const chatMsg = parsed.data as ChatMessageResponse;
        if (chatMsg.bookingId && chatMsg.bookingId !== targetBookingId) return;

        const qKey = queryKeys.bookings.messages(user.id, notifRole, targetBookingId);
        queryClient.setQueryData<ChatHistoryCache | undefined>(qKey, (prev) => {
          if (!prev) {
            return {
              messages: [chatMsg],
              earliestLoadedPage: 0,
              latestLoadedPage: 0,
              totalPages: 1,
              totalElements: 1,
              pageSize: CHAT_PAGE_SIZE,
              hasMoreOlder: false,
              hydratedFromServer: false,
            };
          }
          return {
            ...prev,
            messages: mergeChatMessages(prev.messages, [chatMsg]),
          };
        });

        const isNewlyUnread = useChatStore
          .getState()
          .recordIncomingChatMessage(user.id, notifRole, chatMsg);

        if (isNewlyUnread) {
          const preview =
            chatMsg.message.length > 72
              ? `${chatMsg.message.slice(0, 72)}...`
              : chatMsg.message;
          const added = useNotificationStore.getState().addNotification(user.id, notifRole, {
            id: parsed.eventId || `chat-${chatMsg.id}`,
            eventType: 'CHAT_MESSAGE',
            title: `Tin nhắn mới từ ${chatMsg.senderName}`,
            body: preview,
            bookingId: targetBookingId,
            openChat: true,
          });
          if (added) {
            showToast(`${chatMsg.senderName}: ${preview}`, 'info');
          }
        }
      } catch {
        // Ignore malformed chat frame
      }
    },
    canChat,
  );

  // 3. Provider Offer Notifications (/topic/providers/{providerProfileId}/offers)
  useWebSocketSubscription(
    isAuthenticated && notifRole === 'PROVIDER' && providerProfileId
      ? `/topic/providers/${providerProfileId}/offers`
      : null,
    (message) => {
      if (!user?.id || notifRole !== 'PROVIDER') return;
      try {
        const parsed = JSON.parse(message.body) as ProviderOfferSyncEvent;
        const notifId =
          parsed.eventId ||
          `${parsed.eventType}-${parsed.offerId || parsed.bookingId || Date.now()}`;
        const notifStore = useNotificationStore.getState();

        if (parsed.eventType === 'OFFER_NEW') {
          notifStore.addNotification(user.id, 'PROVIDER', {
            id: notifId,
            eventType: parsed.eventType,
            title: 'Có yêu cầu cứu hộ mới',
            body: parsed.message || 'Khách hàng gần bạn đang cần hỗ trợ cứu hộ.',
            bookingId: parsed.bookingId ?? null,
            offerId: parsed.offerId ?? null,
          });
        } else if (parsed.eventType === 'PROVIDER_SELECTED') {
          notifStore.addNotification(user.id, 'PROVIDER', {
            id: notifId,
            eventType: parsed.eventType,
            title: 'Khách hàng đã chọn bạn',
            body: parsed.message || 'Chạm để mở đơn và bắt đầu di chuyển tới khách hàng.',
            bookingId: parsed.bookingId ?? null,
            offerId: parsed.offerId ?? null,
          });
        }
      } catch {
        // Ignore malformed offer frame
      }
    },
    isAuthenticated && notifRole === 'PROVIDER' && Boolean(providerProfileId),
  );

  // 4. Sync chat cache on WS reconnect when modal is closed
  useEffect(() => {
    if (!canChat || !user?.id || !notifRole || !targetBookingId) return;
    return wsClient.onReconnect(() => {
      if (useChatStore.getState().openChatBookingId !== targetBookingId) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.bookings.messages(user.id, notifRole, targetBookingId),
        });
      }
    });
  }, [canChat, user?.id, notifRole, targetBookingId]);

  // 5. Hydrate any currently ringing/active voice call on mount, WS reconnect, or app foreground resume
  useEffect(() => {
    if (!isAuthenticated || !targetBookingId || !isNonTerminal || !canChat) {
      return;
    }

    let cancelled = false;
    const controller = new AbortController();

    const syncActiveCall = () => {
      if (useVoiceCallStore.getState().activeCall) return;
      getActiveVoiceCallApi(targetBookingId, controller.signal)
        .then((active) => {
          if (!cancelled && active && !useVoiceCallStore.getState().activeCall) {
            handleIncomingVoiceCall(active);
          }
        })
        .catch(() => {
          // Non-fatal: STOMP events still deliver incoming calls
        });
    };

    syncActiveCall();
    const unsubReconnect = wsClient.onReconnect(syncActiveCall);
    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        syncActiveCall();
      }
    });

    return () => {
      cancelled = true;
      controller.abort();
      unsubReconnect();
      appStateSub.remove();
    };
  }, [isAuthenticated, targetBookingId, isNonTerminal, canChat, handleIncomingVoiceCall]);
}
