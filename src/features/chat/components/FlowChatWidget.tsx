import { Feather } from '@expo/vector-icons';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { normalizeApiError } from '@/api/errorHandler';
import { AppText, Button, ErrorState, LoadingIndicator } from '@/components/ui';
import { useNotificationStore } from '@/features/notifications/store/notificationStore';
import { useWebSocketStatus } from '@/hooks/useWebSocket';
import { useAuthStore } from '@/stores/authStore';
import { useAppTheme } from '@/theme';
import type { ActiveBooking } from '@/types/booking';
import type { ChatMessageResponse } from '@/types/chat';
import {
  canReadBookingChat,
  canSendBookingChat,
  isBookingChatReadOnly,
} from '@/utils/bookingRules';
import { CHAT_MAX_LENGTH } from '../api/chatApi';
import { useBookingChat, useSendChatMessage } from '../hooks/useBookingChat';
import { useChatStore, type ChatRole } from '../services/chatStore';
import {
  formatChatDateDivider,
  formatChatTime,
  getChatDateKey,
  validateChatDraft,
} from '../utils/chatMessages';

export interface FlowChatWidgetProps {
  booking: ActiveBooking;
  role: ChatRole;
  counterpartLabel?: string;
  initialOpen?: boolean;
}

type ChatRow =
  | { type: 'divider'; id: string; label: string }
  | { type: 'message'; id: string; message: ChatMessageResponse };

export function FlowChatWidget({
  booking,
  role,
  counterpartLabel,
  initialOpen = false,
}: FlowChatWidgetProps) {
  const { theme } = useAppTheme();
  const insets = useSafeAreaInsets();
  const user = useAuthStore((s) => s.user);
  const wsStatus = useWebSocketStatus();

  const canRead = canReadBookingChat(booking);
  const canSend = canSendBookingChat(booking);
  const readOnly = isBookingChatReadOnly(booking);

  const [userOpen, setUserOpen] = useState<boolean | null>(null);
  const isOpen = (userOpen ?? initialOpen) && canRead;
  const setIsOpen = (next: boolean) => setUserOpen(next);
  const [draft, setDraft] = useState('');
  const [sendError, setSendError] = useState<string | null>(null);
  const [isNearBottom, setIsNearBottom] = useState(true);

  const listRef = useRef<FlatList<ChatRow>>(null);
  const sendingRef = useRef(false);
  const prevLastMsgIdRef = useRef<string | null>(null);

  const unreadCount = useChatStore((s) => s.unreadByBooking[booking.id] ?? 0);

  const chatQuery = useBookingChat({
    bookingId: booking.id,
    enabled: canRead,
    isOpen,
  });
  const sendMutation = useSendChatMessage(booking.id);

  const messages = chatQuery.messages;

  // Sync open/near-bottom read status to chat & notification stores
  useEffect(() => {
    const chatStore = useChatStore.getState();
    chatStore.setOpenChatBooking(isOpen ? booking.id : null);
    chatStore.setNearBottom(booking.id, isNearBottom);

    if (isOpen && canRead && isNearBottom && user?.id) {
      chatStore.markBookingChatRead(user.id, role, booking.id);
      useNotificationStore
        .getState()
        .markBookingChatNotificationsRead(user.id, role, booking.id);
    }

    return () => {
      useChatStore.getState().setOpenChatBooking(null);
    };
  }, [isOpen, canRead, isNearBottom, booking.id, user?.id, role]);

  const rows = useMemo<ChatRow[]>(() => {
    const out: ChatRow[] = [];
    let lastDateKey = '';
    for (const msg of messages) {
      const dateKey = getChatDateKey(msg.createdAt);
      if (dateKey && dateKey !== lastDateKey) {
        lastDateKey = dateKey;
        out.push({
          type: 'divider',
          id: `div_${dateKey}`,
          label: formatChatDateDivider(dateKey),
        });
      }
      out.push({ type: 'message', id: msg.id, message: msg });
    }
    return out;
  }, [messages]);

  // Auto-scroll on initial load, own message, or when already near bottom
  useEffect(() => {
    if (!isOpen || messages.length === 0) return;
    const lastMsg = messages[messages.length - 1];
    const prevId = prevLastMsgIdRef.current;
    prevLastMsgIdRef.current = lastMsg.id;

    if (prevId === lastMsg.id) return;
    const isInitial = prevId === null;
    const isOwn = lastMsg.senderId === user?.id;

    if (isInitial || isOwn || isNearBottom) {
      const timer = setTimeout(() => {
        listRef.current?.scrollToEnd({ animated: !isInitial });
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [isOpen, messages, user?.id, isNearBottom]);

  if (!canRead) return null;

  const resolvedCounterpart =
    counterpartLabel ||
    messages.find((m) => m.senderId !== user?.id)?.senderName ||
    (role === 'CUSTOMER' ? 'Thợ sửa xe phụ trách' : 'Khách hàng');

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    const distanceFromBottom = contentSize.height - (contentOffset.y + layoutMeasurement.height);
    const near = distanceFromBottom <= 72;
    if (near !== isNearBottom) {
      setIsNearBottom(near);
    }
  };

  const handleSend = async () => {
    if (!canSend || sendingRef.current || sendMutation.isPending) return;
    const validationErr = validateChatDraft(draft);
    if (validationErr) {
      setSendError(validationErr);
      return;
    }

    const trimmed = draft.trim();
    sendingRef.current = true;
    setSendError(null);

    try {
      await sendMutation.mutateAsync(trimmed);
      setDraft('');
      setIsNearBottom(true);
    } catch (err) {
      const apiErr = normalizeApiError(err);
      if (apiErr.isTimeout || apiErr.status === 0) {
        setSendError(
          'Mất kết nối hoặc quá thời gian chờ. Hệ thống đã đồng bộ lại lịch sử chat để bạn kiểm tra trước khi gửi lại.',
        );
      } else {
        setSendError(apiErr.message || 'Không thể gửi tin nhắn. Vui lòng thử lại.');
      }
    } finally {
      sendingRef.current = false;
    }
  };

  const charCount = draft.length;
  const overLimit = charCount > CHAT_MAX_LENGTH;

  return (
    <>
      <Pressable
        onPress={() => setIsOpen(true)}
        accessibilityRole="button"
        accessibilityLabel="Mở trò chuyện đơn cứu hộ"
        style={[
          styles.fab,
          theme.shadows.lg,
          {
            bottom: Math.max(insets.bottom, 16) + 10,
            backgroundColor: theme.colors.primary,
            borderColor: theme.colors.white,
          },
        ]}
      >
        <Feather name="message-square" size={24} color={theme.colors.white} />
        {unreadCount > 0 && !isOpen ? (
          <View
            style={[
              styles.fabBadge,
              { backgroundColor: theme.colors.text, borderColor: theme.colors.white },
            ]}
          >
            <AppText
              variant="caption"
              weight={theme.fontWeights.extrabold}
              style={{ color: theme.colors.white, fontSize: 10 }}
            >
              {unreadCount > 99 ? '99+' : unreadCount}
            </AppText>
          </View>
        ) : null}
      </Pressable>

      <Modal
        visible={isOpen}
        animationType="slide"
        onRequestClose={() => setIsOpen(false)}
      >
        <KeyboardAvoidingView
          style={[
            styles.modalRoot,
            {
              backgroundColor: theme.colors.surface,
              paddingTop: insets.top,
              paddingBottom: insets.bottom,
            },
          ]}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View
            style={[
              styles.modalHeader,
              {
                backgroundColor: theme.colors.white,
                borderBottomColor: theme.colors.border,
              },
            ]}
          >
            <View style={styles.headerText}>
              <AppText variant="h3" numberOfLines={1}>
                Trao đổi trực tiếp
              </AppText>
              <AppText variant="caption" tone="subtext" numberOfLines={1}>
                {resolvedCounterpart}
              </AppText>
            </View>
            <Pressable
              onPress={() => setIsOpen(false)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Đóng trò chuyện"
              style={styles.closeBtn}
            >
              <Feather name="x" size={22} color={theme.colors.text} />
            </Pressable>
          </View>

          {wsStatus !== 'connected' ? (
            <View
              style={[
                styles.noticeBar,
                {
                  backgroundColor: theme.colors.warningLight,
                  borderBottomColor: theme.colors.warningBorder,
                },
              ]}
            >
              <Feather name="wifi-off" size={14} color={theme.colors.warningText} />
              <AppText variant="caption" style={{ color: theme.colors.warningText, flex: 1 }}>
                Kết nối realtime đang gián đoạn. Tin nhắn sẽ tự đồng bộ lại định kỳ.
              </AppText>
            </View>
          ) : null}

          <View
            style={[
              styles.messagesWrap,
              {
                backgroundColor: role === 'PROVIDER' ? '#f6faff' : '#fafafa',
              },
            ]}
          >
            {chatQuery.isLoading ? (
              <LoadingIndicator message="Đang tải lịch sử trò chuyện..." />
            ) : chatQuery.isError ? (
              <ErrorState
                title="Không thể tải tin nhắn"
                description={normalizeApiError(chatQuery.error).message}
                onRetry={() => {
                  void chatQuery.refetch();
                }}
              />
            ) : (
              <FlatList
                ref={listRef}
                data={rows}
                keyExtractor={(item) => item.id}
                onScroll={handleScroll}
                scrollEventThrottle={100}
                contentContainerStyle={styles.listContent}
                ListHeaderComponent={
                  chatQuery.hasMoreOlder ? (
                    <View style={styles.loadOlderWrap}>
                      <Button
                        title="Tải thêm tin nhắn cũ"
                        variant="secondary"
                        size="sm"
                        loading={chatQuery.loadingOlder}
                        onPress={() => {
                          void chatQuery.loadOlderMessages();
                        }}
                      />
                    </View>
                  ) : undefined
                }
                ListEmptyComponent={
                  <View style={styles.emptyWrap}>
                    <Feather name="message-circle" size={28} color={theme.colors.subtext} />
                    <AppText variant="body" tone="subtext" align="center">
                      Chưa có tin nhắn nào. Hãy nhắn tin để trao đổi nhanh với{' '}
                      {role === 'CUSTOMER' ? 'thợ sửa xe' : 'khách hàng'}.
                    </AppText>
                  </View>
                }
                renderItem={({ item }) => {
                  if (item.type === 'divider') {
                    return (
                      <View style={styles.dividerWrap}>
                        <View style={styles.dividerPill}>
                          <AppText variant="caption" style={styles.dividerText}>
                            {item.label}
                          </AppText>
                        </View>
                      </View>
                    );
                  }

                  const msg = item.message;
                  const isMe = msg.senderId === user?.id;
                  return (
                    <View style={[styles.bubbleRow, isMe ? styles.rowEnd : styles.rowStart]}>
                      <View
                        style={[
                          styles.bubble,
                          isMe
                            ? { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary }
                            : { backgroundColor: theme.colors.white, borderColor: theme.colors.border },
                        ]}
                      >
                        <AppText
                          variant="body"
                          style={{ color: isMe ? theme.colors.white : theme.colors.text }}
                        >
                          {msg.message}
                        </AppText>
                        <AppText
                          variant="caption"
                          style={{
                            color: isMe ? 'rgba(255,255,255,0.82)' : theme.colors.subtext,
                            fontSize: 11,
                          }}
                        >
                          {isMe ? 'Bạn' : msg.senderName} · {formatChatTime(msg.createdAt)}
                        </AppText>
                      </View>
                    </View>
                  );
                }}
              />
            )}

            {!isNearBottom && messages.length > 0 ? (
              <Pressable
                onPress={() => {
                  listRef.current?.scrollToEnd({ animated: true });
                  setIsNearBottom(true);
                }}
                style={[
                  styles.jumpBtn,
                  theme.shadows.md,
                  { backgroundColor: theme.colors.text },
                ]}
              >
                <Feather name="arrow-down" size={14} color={theme.colors.white} />
                <AppText variant="caption" style={{ color: theme.colors.white }}>
                  Xuống tin nhắn mới
                </AppText>
              </Pressable>
            ) : null}
          </View>

          {readOnly ? (
            <View
              style={[
                styles.readOnlyBar,
                {
                  backgroundColor: theme.colors.gray,
                  borderTopColor: theme.colors.border,
                },
              ]}
            >
              <Feather name="lock" size={14} color={theme.colors.subtext} />
              <AppText variant="caption" tone="subtext" style={styles.flex1}>
                Đơn đã kết thúc ({booking.status}). Lịch sử trò chuyện chỉ đọc.
              </AppText>
            </View>
          ) : (
            <View
              style={[
                styles.composerWrap,
                {
                  backgroundColor: theme.colors.white,
                  borderTopColor: theme.colors.border,
                },
              ]}
            >
              {sendError ? (
                <AppText variant="caption" tone="error">
                  {sendError}
                </AppText>
              ) : null}
              <View style={styles.composerRow}>
                <TextInput
                  value={draft}
                  onChangeText={(txt) => {
                    setDraft(txt);
                    if (sendError) setSendError(null);
                  }}
                  placeholder="Nhập tin nhắn..."
                  placeholderTextColor={theme.colors.subtext}
                  multiline
                  editable={!sendMutation.isPending}
                  style={[
                    styles.input,
                    {
                      color: theme.colors.text,
                      backgroundColor: theme.colors.gray,
                      borderColor: overLimit ? theme.colors.error : theme.colors.border,
                      borderRadius: theme.radii.default,
                    },
                  ]}
                />
                <Pressable
                  onPress={() => {
                    void handleSend();
                  }}
                  disabled={!canSend || sendMutation.isPending || !draft.trim() || overLimit}
                  accessibilityRole="button"
                  accessibilityLabel="Gửi tin nhắn"
                  style={[
                    styles.sendBtn,
                    {
                      backgroundColor:
                        !canSend || sendMutation.isPending || !draft.trim() || overLimit
                          ? theme.colors.border
                          : theme.colors.primary,
                      borderRadius: theme.radii.default,
                    },
                  ]}
                >
                  <Feather name="send" size={18} color={theme.colors.white} />
                </Pressable>
              </View>
              <AppText
                variant="caption"
                tone={overLimit ? 'error' : 'subtext'}
                style={styles.charCount}
              >
                {charCount}/{CHAT_MAX_LENGTH}
              </AppText>
            </View>
          )}
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: 16,
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 50,
  },
  fabBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalRoot: {
    flex: 1,
  },
  modalHeader: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  closeBtn: {
    padding: 4,
  },
  noticeBar: {
    borderBottomWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  messagesWrap: {
    flex: 1,
    position: 'relative',
  },
  listContent: {
    padding: 14,
    gap: 10,
    flexGrow: 1,
  },
  loadOlderWrap: {
    alignItems: 'center',
    marginBottom: 8,
  },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 10,
  },
  dividerWrap: {
    alignItems: 'center',
    marginVertical: 4,
  },
  dividerPill: {
    backgroundColor: '#eceff1',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  dividerText: {
    color: '#546e7a',
    fontSize: 11,
    fontWeight: '700',
  },
  bubbleRow: {
    flexDirection: 'row',
  },
  rowStart: {
    justifyContent: 'flex-start',
  },
  rowEnd: {
    justifyContent: 'flex-end',
  },
  bubble: {
    maxWidth: '84%',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 3,
  },
  jumpBtn: {
    position: 'absolute',
    alignSelf: 'center',
    bottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  readOnlyBar: {
    borderTopWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  composerWrap: {
    borderTopWidth: 1,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 8,
    gap: 4,
  },
  composerRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    minHeight: 42,
    maxHeight: 100,
    fontSize: 14,
  },
  sendBtn: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  charCount: {
    alignSelf: 'flex-end',
    fontSize: 11,
  },
  flex1: {
    flex: 1,
  },
});
