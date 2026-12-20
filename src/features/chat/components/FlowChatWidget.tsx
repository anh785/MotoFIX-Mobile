import { Feather } from '@expo/vector-icons';
import { Image as ExpoImage } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
} from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Linking,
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
import { AppText, Button, ErrorState, LoadingIndicator, useToast } from '@/components/ui';
import { MediaLightboxOverlay } from '@/features/media/components/MediaGallery';
import type { NormalizedMediaItem } from '@/features/media/utils/mediaUtils';
import { useNotificationStore } from '@/features/notifications/store/notificationStore';
import { useVoiceCall } from '@/features/voice/context/VoiceCallProvider';
import { formatCallDuration } from '@/features/voice/utils/voiceCallPure';
import { useWebSocketStatus } from '@/hooks/useWebSocket';
import { useAuthStore } from '@/stores/authStore';
import { useAppTheme } from '@/theme';
import type { ActiveBooking } from '@/types/booking';
import type { ChatMediaType, ChatMessageResponse } from '@/types/chat';
import {
  canReadBookingChat,
  canSendBookingChat,
  isBookingChatReadOnly,
} from '@/utils/bookingRules';
import {
  CHAT_MAX_LENGTH,
  getChatMessageMediaUrlApi,
  uploadChatMediaApi,
  type NativeChatUploadFile,
} from '../api/chatApi';
import {
  useBookingChat,
  useBookingChatContact,
  useSendChatMessage,
} from '../hooks/useBookingChat';
import { useChatStore, type ChatRole } from '../services/chatStore';
import {
  formatChatDateDivider,
  formatChatTime,
  getChatDateKey,
  sanitizePhoneForDial,
  validateChatMediaAsset,
  validateChatSubmission,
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

interface PendingChatMedia {
  file: NativeChatUploadFile;
  fileSize?: number;
  mediaType: ChatMediaType;
  progress: number;
  status: 'ready' | 'uploading' | 'uploaded' | 'error';
  uploadedPath?: string;
  mimeType?: string;
  fileSizeBytes?: number;
  error?: string;
}

function formatMediaSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function ChatMessageMedia({
  bookingId,
  msg,
  isMe,
  onOpenLightbox,
}: {
  bookingId: string;
  msg: ChatMessageResponse;
  isMe: boolean;
  onOpenLightbox: (item: NormalizedMediaItem) => void;
}) {
  const { theme } = useAppTheme();
  const [fetchedUrl, setFetchedUrl] = useState<string | null>(null);
  const [loadingUrl, setLoadingUrl] = useState(false);
  const [failed, setFailed] = useState(false);
  const refreshedOnceRef = useRef(false);

  const effectiveUrl = msg.mediaUrl || fetchedUrl;

  const loadSignedUrl = useCallback(async () => {
    if (!msg.mediaType) return;
    setLoadingUrl(true);
    setFailed(false);
    try {
      const res = await getChatMessageMediaUrlApi(bookingId, msg.id);
      setFetchedUrl(res.url);
    } catch {
      setFailed(true);
    } finally {
      setLoadingUrl(false);
    }
  }, [bookingId, msg.id, msg.mediaType]);

  useEffect(() => {
    if (!msg.mediaType || effectiveUrl || failed) return;
    let active = true;
    void (async () => {
      try {
        const res = await getChatMessageMediaUrlApi(bookingId, msg.id);
        if (active) setFetchedUrl(res.url);
      } catch {
        if (active) setFailed(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [bookingId, msg.id, msg.mediaType, effectiveUrl, failed]);

  if (!msg.mediaType) return null;

  if (failed) {
    return (
      <Pressable
        onPress={() => {
          refreshedOnceRef.current = false;
          void loadSignedUrl();
        }}
        style={[
          styles.mediaFallbackBtn,
          {
            backgroundColor: isMe ? 'rgba(255,255,255,0.16)' : theme.colors.gray,
          },
        ]}
      >
        <Feather
          name="refresh-cw"
          size={14}
          color={isMe ? theme.colors.white : theme.colors.subtext}
        />
        <AppText
          variant="caption"
          style={{ color: isMe ? theme.colors.white : theme.colors.subtext }}
        >
          Không tải được {msg.mediaType === 'VIDEO' ? 'video' : 'ảnh'} · Chạm để thử lại
        </AppText>
      </Pressable>
    );
  }

  if (loadingUrl || !effectiveUrl) {
    return (
      <View
        style={[
          styles.mediaLoadingPill,
          {
            backgroundColor: isMe ? 'rgba(255,255,255,0.16)' : theme.colors.gray,
          },
        ]}
      >
        <ActivityIndicator size="small" color={isMe ? theme.colors.white : theme.colors.primary} />
        <AppText
          variant="caption"
          style={{ color: isMe ? theme.colors.white : theme.colors.subtext }}
        >
          Đang tải {msg.mediaType === 'VIDEO' ? 'video' : 'ảnh'}...
        </AppText>
      </View>
    );
  }

  if (msg.mediaType === 'VIDEO') {
    return (
      <Pressable
        onPress={() =>
          onOpenLightbox({
            url: effectiveUrl,
            type: 'VIDEO',
          })
        }
        accessibilityRole="button"
        accessibilityLabel="Phát video tin nhắn"
        style={styles.videoThumbBox}
      >
        <View style={styles.videoPlayCircle}>
          <Feather name="play" size={20} color="#FFFFFF" />
        </View>
        <AppText variant="caption" weight={theme.fontWeights.bold} style={{ color: '#FFFFFF' }}>
          Video đính kèm · Chạm để phát
        </AppText>
      </Pressable>
    );
  }

  return (
    <Pressable
      onPress={() =>
        onOpenLightbox({
          url: effectiveUrl,
          type: 'IMAGE',
        })
      }
      accessibilityRole="button"
      accessibilityLabel="Xem ảnh tin nhắn toàn màn hình"
      style={styles.imageThumbWrap}
    >
      <ExpoImage
        source={{ uri: effectiveUrl }}
        style={styles.imageThumb}
        contentFit="cover"
        onError={() => {
          if (!refreshedOnceRef.current) {
            refreshedOnceRef.current = true;
            void loadSignedUrl();
          } else {
            setFailed(true);
          }
        }}
      />
    </Pressable>
  );
}

export function FlowChatWidget({
  booking,
  role,
  counterpartLabel,
  initialOpen = false,
}: FlowChatWidgetProps) {
  const { theme } = useAppTheme();
  const { showToast } = useToast();
  const insets = useSafeAreaInsets();
  const user = useAuthStore((s) => s.user);
  const wsStatus = useWebSocketStatus();
  const { voiceEnabled, isStarting: isStartingVoiceCall, startCall } = useVoiceCall();

  const canRead = canReadBookingChat(booking);
  const canSend = canSendBookingChat(booking);
  const readOnly = isBookingChatReadOnly(booking);

  const [userOpen, setUserOpen] = useState<boolean | null>(null);
  const isOpen = (userOpen ?? initialOpen) && canRead;
  const setIsOpen = (next: boolean) => setUserOpen(next);
  const [draft, setDraft] = useState('');
  const [sendError, setSendError] = useState<string | null>(null);
  const [isNearBottom, setIsNearBottom] = useState(true);
  const [pendingMedia, setPendingMedia] = useState<PendingChatMedia | null>(null);
  const [lightboxItem, setLightboxItem] = useState<NormalizedMediaItem | null>(null);

  const listRef = useRef<ComponentRef<typeof FlatList<ChatRow>>>(null);
  const sendingRef = useRef(false);
  const prevLastMsgIdRef = useRef<string | null>(null);

  const unreadCount = useChatStore((s) => s.unreadByBooking[booking.id] ?? 0);

  const chatQuery = useBookingChat({
    bookingId: booking.id,
    enabled: canRead,
    isOpen,
  });
  const contactQuery = useBookingChatContact(booking.id, isOpen && canSend);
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
    contactQuery.data?.counterpartName ||
    messages.find((m) => m.senderId !== user?.id)?.senderName ||
    (role === 'CUSTOMER' ? 'Thợ sửa xe phụ trách' : 'Khách hàng');

  const dialPhone = sanitizePhoneForDial(contactQuery.data?.counterpartPhone);
  const canDial = Boolean(canSend && contactQuery.data?.canCall && dialPhone);

  const handleCallCounterpart = async () => {
    if (!canDial || !dialPhone) {
      showToast('Đối phương chưa có số điện thoại liên hệ hợp lệ.', 'info');
      return;
    }
    try {
      await Linking.openURL(`tel:${dialPhone}`);
    } catch {
      showToast('Thiết bị không hỗ trợ mở trình gọi điện.', 'error');
    }
  };

  const enqueuePickerAsset = (asset: ImagePicker.ImagePickerAsset) => {
    const fileName =
      asset.fileName ||
      `chat_${Date.now()}.${asset.type === 'video' ? 'mp4' : 'jpg'}`;
    const mimeType =
      asset.mimeType || (asset.type === 'video' ? 'video/mp4' : 'image/jpeg');
    const check = validateChatMediaAsset({
      name: fileName,
      type: mimeType,
      fileSize: asset.fileSize,
    });
    if (!check.valid) {
      setSendError(check.message);
      return;
    }
    setSendError(null);
    setPendingMedia({
      file: { uri: asset.uri, name: fileName, type: mimeType },
      fileSize: asset.fileSize ?? undefined,
      mediaType: check.mediaType,
      progress: 0,
      status: 'ready',
    });
  };

  const handlePickGallery = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      showToast('Vui lòng cấp quyền thư viện ảnh để gửi ảnh hoặc video.', 'info');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images', 'videos'],
      allowsMultipleSelection: false,
      quality: 0.8,
    });
    if (!result.canceled && result.assets.length > 0) {
      enqueuePickerAsset(result.assets[0]);
    }
  };

  const handleCaptureCamera = async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      showToast('Vui lòng cấp quyền camera để chụp ảnh gửi trực tiếp.', 'info');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 0.8,
    });
    if (!result.canceled && result.assets.length > 0) {
      enqueuePickerAsset(result.assets[0]);
    }
  };

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    const distanceFromBottom = contentSize.height - (contentOffset.y + layoutMeasurement.height);
    const near = distanceFromBottom <= 72;
    if (near !== isNearBottom) {
      setIsNearBottom(near);
    }
  };

  const handleSend = async () => {
    if (!canSend || sendingRef.current || sendMutation.isPending || pendingMedia?.status === 'uploading') {
      return;
    }
    const hasMedia = Boolean(pendingMedia);
    const validationErr = validateChatSubmission(draft, hasMedia);
    if (validationErr) {
      setSendError(validationErr);
      return;
    }

    const trimmed = draft.trim();
    sendingRef.current = true;
    setSendError(null);

    try {
      let uploadedPath = pendingMedia?.uploadedPath;
      let uploadedMime = pendingMedia?.mimeType;
      let uploadedSize = pendingMedia?.fileSizeBytes;
      let uploadedType = pendingMedia?.mediaType;

      if (pendingMedia && !uploadedPath) {
        setPendingMedia((prev) =>
          prev ? { ...prev, status: 'uploading', progress: 0, error: undefined } : prev,
        );
        try {
          const uploaded = await uploadChatMediaApi(
            booking.id,
            pendingMedia.file,
            (pct) => {
              setPendingMedia((prev) => (prev ? { ...prev, progress: pct } : prev));
            },
          );
          uploadedPath = uploaded.mediaPath;
          uploadedMime = uploaded.mimeType;
          uploadedSize = uploaded.fileSizeBytes;
          uploadedType = uploaded.mediaType;
          setPendingMedia((prev) =>
            prev
              ? {
                  ...prev,
                  status: 'uploaded',
                  progress: 100,
                  uploadedPath,
                  mimeType: uploadedMime,
                  fileSizeBytes: uploadedSize,
                  error: undefined,
                }
              : prev,
          );
        } catch (uploadErr) {
          const apiErr = normalizeApiError(uploadErr);
          const errMsg = apiErr.message || 'Tải lên media thất bại. Vui lòng thử lại.';
          setPendingMedia((prev) =>
            prev ? { ...prev, status: 'error', error: errMsg } : prev,
          );
          setSendError(errMsg);
          return;
        }
      }

      await sendMutation.mutateAsync(
        uploadedPath
          ? {
              message: trimmed,
              mediaPath: uploadedPath,
              mediaType: uploadedType,
              mediaMimeType: uploadedMime,
              mediaSizeBytes: uploadedSize,
            }
          : trimmed,
      );
      setDraft('');
      setPendingMedia(null);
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
  const isBusy = sendMutation.isPending || pendingMedia?.status === 'uploading';
  const canSubmit = canSend && !isBusy && !overLimit && (Boolean(draft.trim()) || Boolean(pendingMedia));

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
            bottom: 16,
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
        onRequestClose={() => {
          if (lightboxItem) {
            setLightboxItem(null);
          } else {
            setIsOpen(false);
          }
        }}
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
            <View style={styles.headerActions}>
              {canSend && voiceEnabled ? (
                <Pressable
                  testID="chat-voice-call-btn"
                  disabled={isStartingVoiceCall}
                  onPress={() => {
                    void startCall(booking.id);
                  }}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`Gọi thoại trực tiếp với ${resolvedCounterpart}`}
                  style={[
                    styles.callBtn,
                    {
                      backgroundColor: '#ECFDF5',
                      borderColor: '#A7F3D0',
                      opacity: isStartingVoiceCall ? 0.65 : 1,
                    },
                  ]}
                >
                  <Feather name="phone-call" size={14} color="#047857" />
                  <AppText
                    variant="caption"
                    weight={theme.fontWeights.bold}
                    style={{ color: '#047857' }}
                  >
                    Gọi thoại
                  </AppText>
                </Pressable>
              ) : null}
              {canSend ? (
                <Pressable
                  onPress={() => {
                    void handleCallCounterpart();
                  }}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`Gọi ${resolvedCounterpart}`}
                  style={[
                    styles.callBtn,
                    {
                      backgroundColor: theme.colors.primaryLight,
                      borderColor: theme.colors.primaryBorder,
                    },
                  ]}
                >
                  <Feather name="phone" size={14} color={theme.colors.primaryDark} />
                  <AppText
                    variant="caption"
                    weight={theme.fontWeights.bold}
                    style={{ color: theme.colors.primaryDark }}
                  >
                    Gọi
                  </AppText>
                </Pressable>
              ) : null}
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
                  if (msg.messageType === 'CALL') {
                    const isMissedOrRejected =
                      msg.callStatus === 'MISSED' || msg.callStatus === 'REJECTED';
                    const callDuration =
                      msg.callDurationSeconds && msg.callDurationSeconds > 0
                        ? ` · ${formatCallDuration(msg.callDurationSeconds)}`
                        : '';
                    return (
                      <View testID={`chat-call-log-${msg.id}`} style={styles.callLogRow}>
                        <View
                          style={[
                            styles.callLogPill,
                            isMissedOrRejected && styles.callLogPillMissed,
                          ]}
                        >
                          <Feather
                            name={isMissedOrRejected ? 'phone-missed' : 'phone-call'}
                            size={13}
                            color={isMissedOrRejected ? '#B91C1C' : '#047857'}
                          />
                          <AppText
                            variant="caption"
                            weight={theme.fontWeights.semibold}
                            style={{
                              color: isMissedOrRejected ? '#991B1B' : '#065F46',
                            }}
                          >
                            {msg.message || 'Cuộc gọi thoại'}
                            {callDuration}
                          </AppText>
                          <AppText variant="caption" style={styles.callLogTime}>
                            {formatChatTime(msg.createdAt)}
                          </AppText>
                        </View>
                      </View>
                    );
                  }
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
                        <ChatMessageMedia
                          bookingId={booking.id}
                          msg={msg}
                          isMe={isMe}
                          onOpenLightbox={(mediaItem) => setLightboxItem(mediaItem)}
                        />
                        {msg.message ? (
                          <AppText
                            variant="body"
                            style={{ color: isMe ? theme.colors.white : theme.colors.text }}
                          >
                            {msg.message}
                          </AppText>
                        ) : null}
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

              {pendingMedia ? (
                <View
                  style={[
                    styles.pendingMediaBar,
                    {
                      backgroundColor: theme.colors.gray,
                      borderColor: theme.colors.border,
                      borderRadius: theme.radii.default,
                    },
                  ]}
                >
                  {pendingMedia.mediaType === 'IMAGE' ? (
                    <ExpoImage
                      source={{ uri: pendingMedia.file.uri }}
                      style={styles.pendingThumb}
                      contentFit="cover"
                    />
                  ) : (
                    <View style={styles.pendingVideoBox}>
                      <Feather name="film" size={18} color="#FFFFFF" />
                    </View>
                  )}
                  <View style={styles.pendingMeta}>
                    <AppText variant="caption" weight={theme.fontWeights.bold} numberOfLines={1}>
                      {pendingMedia.file.name}
                    </AppText>
                    <AppText variant="caption" tone="subtext">
                      {pendingMedia.status === 'uploading'
                        ? `Đang tải lên ${pendingMedia.progress}%...`
                        : pendingMedia.status === 'error'
                          ? pendingMedia.error || 'Tải lên thất bại'
                          : formatMediaSize(pendingMedia.fileSize) || pendingMedia.mediaType}
                    </AppText>
                    {pendingMedia.status === 'uploading' ? (
                      <View style={styles.progressTrack}>
                        <View
                          style={[
                            styles.progressFill,
                            {
                              width: `${pendingMedia.progress}%`,
                              backgroundColor: theme.colors.primary,
                            },
                          ]}
                        />
                      </View>
                    ) : null}
                  </View>
                  {pendingMedia.status === 'error' ? (
                    <Pressable
                      onPress={() => {
                        void handleSend();
                      }}
                      style={[
                        styles.retryChip,
                        {
                          backgroundColor: theme.colors.primaryLight,
                          borderColor: theme.colors.primaryBorder,
                        },
                      ]}
                    >
                      <AppText
                        variant="caption"
                        weight={theme.fontWeights.bold}
                        style={{ color: theme.colors.primaryDark }}
                      >
                        Thử lại
                      </AppText>
                    </Pressable>
                  ) : null}
                  <Pressable
                    onPress={() => {
                      setPendingMedia(null);
                      setSendError(null);
                    }}
                    disabled={isBusy}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel="Xóa tệp đính kèm"
                  >
                    <Feather name="x" size={18} color={theme.colors.subtext} />
                  </Pressable>
                </View>
              ) : null}

              <View style={styles.composerRow}>
                <Pressable
                  onPress={() => {
                    void handleCaptureCamera();
                  }}
                  disabled={isBusy}
                  accessibilityRole="button"
                  accessibilityLabel="Chụp ảnh gửi tin nhắn"
                  style={[
                    styles.mediaIconBtn,
                    {
                      backgroundColor: theme.colors.gray,
                      borderColor: theme.colors.border,
                      borderRadius: theme.radii.default,
                    },
                  ]}
                >
                  <Feather name="camera" size={18} color={theme.colors.subtext} />
                </Pressable>
                <Pressable
                  onPress={() => {
                    void handlePickGallery();
                  }}
                  disabled={isBusy}
                  accessibilityRole="button"
                  accessibilityLabel="Chọn ảnh hoặc video"
                  style={[
                    styles.mediaIconBtn,
                    {
                      backgroundColor: theme.colors.gray,
                      borderColor: theme.colors.border,
                      borderRadius: theme.radii.default,
                    },
                  ]}
                >
                  <Feather name="image" size={18} color={theme.colors.subtext} />
                </Pressable>
                <TextInput
                  value={draft}
                  onChangeText={(txt) => {
                    setDraft(txt);
                    if (sendError) setSendError(null);
                  }}
                  placeholder="Nhập tin nhắn..."
                  placeholderTextColor={theme.colors.subtext}
                  multiline
                  editable={!isBusy}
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
                  disabled={!canSubmit}
                  accessibilityRole="button"
                  accessibilityLabel="Gửi tin nhắn"
                  style={[
                    styles.sendBtn,
                    {
                      backgroundColor: !canSubmit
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

        {lightboxItem ? (
          <View style={StyleSheet.absoluteFill}>
            <MediaLightboxOverlay
              items={[lightboxItem]}
              index={0}
              onChangeIndex={() => {}}
              onClose={() => setLightboxItem(null)}
            />
          </View>
        ) : null}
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
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  callBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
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
    gap: 4,
  },
  callLogRow: {
    alignItems: 'center',
    marginVertical: 4,
  },
  callLogPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  callLogPillMissed: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  callLogTime: {
    color: '#64748B',
    fontSize: 11,
  },
  imageThumbWrap: {
    borderRadius: 8,
    overflow: 'hidden',
  },
  imageThumb: {
    width: 200,
    height: 160,
    borderRadius: 8,
  },
  videoThumbBox: {
    width: 210,
    height: 120,
    borderRadius: 8,
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 10,
  },
  videoPlayCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mediaLoadingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
  },
  mediaFallbackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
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
    gap: 6,
  },
  pendingMediaBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    padding: 8,
  },
  pendingThumb: {
    width: 42,
    height: 42,
    borderRadius: 6,
  },
  pendingVideoBox: {
    width: 42,
    height: 42,
    borderRadius: 6,
    backgroundColor: '#263238',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pendingMeta: {
    flex: 1,
    gap: 2,
  },
  progressTrack: {
    height: 4,
    width: '100%',
    backgroundColor: '#e2e8f0',
    borderRadius: 999,
    overflow: 'hidden',
    marginTop: 2,
  },
  progressFill: {
    height: '100%',
  },
  retryChip: {
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  composerRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
  },
  mediaIconBtn: {
    width: 40,
    height: 42,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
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
