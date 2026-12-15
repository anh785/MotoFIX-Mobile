import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState, type ComponentProps } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText, Button, useToast } from '@/components/ui';
import { getBookingByIdApi } from '@/features/bookings/api/bookingApi';
import { getIncomingOffersApi } from '@/features/provider/api/providerApi';
import { useAuthStore } from '@/stores/authStore';
import { useAppTheme } from '@/theme';
import { resolveActiveRole } from '@/utils/roles';
import {
  useNotificationStore,
  type AppNotification,
  type NotificationRole,
} from '../store/notificationStore';

type FeatherName = ComponentProps<typeof Feather>['name'];

function iconForEvent(eventType: string): FeatherName {
  if (eventType === 'CHAT_MESSAGE') return 'message-square';
  if (eventType.startsWith('QUOTE_')) return 'file-text';
  if (eventType === 'BOOKING_STATUS_CHANGED') return 'navigation';
  if (eventType === 'BOOKING_CANCELLED') return 'alert-triangle';
  return 'tool';
}

function formatNotifTime(ms: number): string {
  return new Date(ms).toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function NotificationBell() {
  const { theme } = useAppTheme();
  const { showToast } = useToast();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const user = useAuthStore((s) => s.user);
  const status = useAuthStore((s) => s.status);
  const activeRole = resolveActiveRole(user);

  const items = useNotificationStore((s) => s.items);
  const [open, setOpen] = useState(false);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);

  if (status !== 'authenticated' || (activeRole !== 'CUSTOMER' && activeRole !== 'PROVIDER')) {
    return null;
  }

  const notifRole: NotificationRole = activeRole;
  const unreadCount = items.filter((item) => !item.read).length;

  const handleMarkAllRead = () => {
    if (!user?.id || unreadCount === 0) return;
    useNotificationStore.getState().markAllAsRead(user.id, notifRole);
  };

  const handleItemPress = async (item: AppNotification) => {
    if (!user?.id || verifyingId) return;
    useNotificationStore.getState().markAsRead(user.id, notifRole, item.id);
    setVerifyingId(item.id);

    try {
      if (notifRole === 'PROVIDER' && item.eventType === 'OFFER_NEW' && item.offerId) {
        const incoming = await getIncomingOffersApi();
        const exists = incoming.some((o) => o.offerId === item.offerId);
        setOpen(false);
        if (!exists) {
          showToast('Yêu cầu cứu hộ này đã hết hạn hoặc không còn khả dụng.', 'info');
          return;
        }
        router.push({
          pathname: '/provider/offers/[offerId]',
          params: { offerId: item.offerId },
        });
        return;
      }

      if (item.bookingId) {
        const booking = await getBookingByIdApi(item.bookingId);
        setOpen(false);
        if (notifRole === 'PROVIDER' && booking.status === 'SEARCHING' && item.offerId) {
          router.push({
            pathname: '/provider/accepted-offers/[offerId]',
            params: { offerId: item.offerId },
          });
          return;
        }

        if (notifRole === 'PROVIDER') {
          router.push({
            pathname: '/provider/bookings/[bookingId]',
            params: item.openChat && booking.status !== 'SEARCHING'
              ? { bookingId: booking.id, chat: '1' }
              : { bookingId: booking.id },
          });
        } else {
          router.push({
            pathname: '/customer/bookings/[bookingId]',
            params: item.openChat && booking.status !== 'SEARCHING'
              ? { bookingId: booking.id, chat: '1' }
              : { bookingId: booking.id },
          });
        }
        return;
      }

      setOpen(false);
    } catch {
      setOpen(false);
      showToast('Thông báo này không còn khả dụng hoặc bạn không còn quyền truy cập.', 'error');
    } finally {
      setVerifyingId(null);
    }
  };

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel="Thông báo"
        style={[
          styles.bellBtn,
          {
            backgroundColor: theme.colors.white,
            borderColor: theme.colors.border,
          },
        ]}
      >
        <Feather name="bell" size={18} color={theme.colors.text} />
        {unreadCount > 0 ? (
          <View
            style={[
              styles.badge,
              {
                backgroundColor: theme.colors.primary,
                borderColor: theme.colors.white,
              },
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

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />
          <View
            style={[
              styles.sheet,
              theme.shadows.lg,
              {
                marginTop: insets.top + 12,
                marginBottom: insets.bottom + 12,
                backgroundColor: theme.colors.surface,
                borderRadius: theme.radii.lg,
              },
            ]}
          >
            <View
              style={[
                styles.sheetHeader,
                {
                  backgroundColor: theme.colors.primaryLight,
                  borderBottomColor: theme.colors.primaryBorder,
                },
              ]}
            >
              <View style={styles.titleRow}>
                <AppText variant="h3" tone="primaryDark">
                  Thông báo
                </AppText>
                <View
                  style={[
                    styles.countPill,
                    { backgroundColor: theme.colors.primary, borderRadius: theme.radii.full },
                  ]}
                >
                  <AppText
                    variant="caption"
                    weight={theme.fontWeights.bold}
                    style={{ color: theme.colors.white, fontSize: 11 }}
                  >
                    {unreadCount} mới
                  </AppText>
                </View>
              </View>

              <View style={styles.headerActions}>
                <Button
                  title="Đánh dấu tất cả đã đọc"
                  variant="ghost"
                  size="sm"
                  disabled={unreadCount === 0}
                  onPress={handleMarkAllRead}
                />
                <Pressable onPress={() => setOpen(false)} hitSlop={8}>
                  <Feather name="x" size={20} color={theme.colors.text} />
                </Pressable>
              </View>
            </View>

            <FlatList
              data={items}
              keyExtractor={(item) => item.id}
              style={styles.list}
              ListEmptyComponent={
                <View style={styles.emptyWrap}>
                  <Feather name="bell" size={26} color={theme.colors.subtext} />
                  <AppText variant="bodyMedium" weight={theme.fontWeights.semibold} align="center">
                    Chưa có thông báo mới trong phiên này.
                  </AppText>
                  <AppText variant="caption" tone="subtext" align="center">
                    Các cập nhật đơn cứu hộ và tin nhắn realtime sẽ xuất hiện tại đây.
                  </AppText>
                </View>
              }
              renderItem={({ item }) => {
                const unreadBg = notifRole === 'PROVIDER' ? '#f4f9ff' : '#fffafa';
                return (
                  <Pressable
                    onPress={() => {
                      void handleItemPress(item);
                    }}
                    disabled={verifyingId === item.id}
                    style={[
                      styles.itemRow,
                      {
                        backgroundColor: item.read ? theme.colors.white : unreadBg,
                        borderBottomColor: theme.colors.borderSubtle,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.itemIcon,
                        {
                          backgroundColor: theme.colors.primaryLight,
                          borderRadius: theme.radii.default,
                        },
                      ]}
                    >
                      <Feather
                        name={iconForEvent(item.eventType)}
                        size={16}
                        color={theme.colors.primary}
                      />
                    </View>
                    <View style={styles.itemCopy}>
                      <View style={styles.itemTop}>
                        <AppText
                          variant="bodyMedium"
                          weight={item.read ? theme.fontWeights.semibold : theme.fontWeights.bold}
                          style={styles.flex1}
                          numberOfLines={1}
                        >
                          {item.title}
                        </AppText>
                        <AppText variant="caption" tone="subtext">
                          {formatNotifTime(item.createdAtMs)}
                        </AppText>
                      </View>
                      <AppText variant="caption" tone="subtext" numberOfLines={2}>
                        {item.body}
                      </AppText>
                    </View>
                    {!item.read ? (
                      <View style={[styles.unreadDot, { backgroundColor: theme.colors.primary }]} />
                    ) : null}
                  </Pressable>
                );
              }}
            />
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  bellBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-start',
    paddingHorizontal: 14,
  },
  sheet: {
    maxHeight: '75%',
    overflow: 'hidden',
  },
  sheetHeader: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  countPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  list: {
    maxHeight: 420,
  },
  emptyWrap: {
    padding: 28,
    alignItems: 'center',
    gap: 8,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  itemIcon: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  itemCopy: {
    flex: 1,
    gap: 2,
  },
  itemTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    flexShrink: 0,
  },
  flex1: {
    flex: 1,
  },
});
