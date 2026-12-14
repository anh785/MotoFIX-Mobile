import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { normalizeApiError } from '@/api/errorHandler';
import { Header, Screen } from '@/components/layout';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingIndicator,
  StatusBadge,
} from '@/components/ui';
import { useActiveBooking, useActiveBookingSync } from '@/features/bookings/hooks/useActiveBooking';
import { useCustomerBookingHistory } from '@/features/bookings/hooks/useBookingFlow';
import { useAppTheme } from '@/theme';
import {
  BOOKING_STATUS_META,
  type ActiveBooking,
  type BookingHistoryFilter,
} from '@/types/booking';
import {
  formatBackendDateTime,
  formatShortBookingCode,
  formatVnd,
} from '@/utils/formatters';

type TabKey = 'active' | 'history';

const HISTORY_FILTERS: { key: BookingHistoryFilter; label: string }[] = [
  { key: 'ALL', label: 'Tất cả' },
  { key: 'COMPLETED', label: 'Hoàn thành' },
  { key: 'CANCELLED', label: 'Đã hủy' },
];

function BookingSummaryCard({
  booking,
  onPress,
}: {
  booking: ActiveBooking;
  onPress: () => void;
}) {
  const { theme } = useAppTheme();
  const meta = BOOKING_STATUS_META[booking.status] ?? {
    label: booking.status,
    tone: 'neutral' as const,
  };
  const vehicleLabel = [booking.vehicleBrand, booking.vehicleModel]
    .filter(Boolean)
    .join(' ');

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Chi tiết đơn ${formatShortBookingCode(booking.id)}`}
      style={({ pressed }) => [{ opacity: pressed ? 0.92 : 1 }]}
    >
      <Card padding="md" style={styles.bookingCard}>
        <View style={styles.cardTopRow}>
          <StatusBadge label={meta.label} tone={meta.tone} dot />
          <AppText variant="caption" tone="subtext" weight={theme.fontWeights.semibold}>
            {formatShortBookingCode(booking.id)}
          </AppText>
        </View>

        <AppText variant="bodyMedium" weight={theme.fontWeights.semibold} numberOfLines={2}>
          {booking.problemDescription}
        </AppText>

        {vehicleLabel ? (
          <View style={styles.metaRow}>
            <Feather name="truck" size={14} color={theme.colors.subtext} />
            <AppText variant="caption" tone="subtext" numberOfLines={1} style={styles.flex1}>
              {vehicleLabel}
              {booking.vehicleLicensePlate ? ` · ${booking.vehicleLicensePlate}` : ''}
            </AppText>
          </View>
        ) : null}

        {booking.address ? (
          <View style={styles.metaRow}>
            <Feather name="map-pin" size={14} color={theme.colors.subtext} />
            <AppText variant="caption" tone="subtext" numberOfLines={1} style={styles.flex1}>
              {booking.address}
            </AppText>
          </View>
        ) : null}

        <View style={[styles.cardFooter, { borderTopColor: theme.colors.border }]}>
          <AppText variant="caption" tone="subtext">
            {formatBackendDateTime(booking.createdAt)}
          </AppText>
          <View style={styles.cardFooterRight}>
            {booking.totalAmount != null ? (
              <AppText variant="bodyMedium" tone="primary" weight={theme.fontWeights.bold}>
                {formatVnd(booking.totalAmount)}
              </AppText>
            ) : null}
            <Feather name="chevron-right" size={16} color={theme.colors.subtext} />
          </View>
        </View>
      </Card>
    </Pressable>
  );
}

/**
 * Customer Bookings Screen — mirrors MotoFIX-Frontend CustomerBookingsPage.tsx.
 * Tabs: "Đang xử lý" (active booking) and "Lịch sử" (COMPLETED / CANCELLED with pagination).
 */
export function CustomerBookingsScreen() {
  const { theme } = useAppTheme();
  const router = useRouter();

  const [tab, setTab] = useState<TabKey>('active');
  const [filter, setFilter] = useState<BookingHistoryFilter>('ALL');
  const [page, setPage] = useState(0);

  const activeQuery = useActiveBooking(true);
  useActiveBookingSync();

  const historyQuery = useCustomerBookingHistory(filter, page, 10);

  const isRefreshing =
    tab === 'active'
      ? activeQuery.isFetching && !activeQuery.isLoading
      : historyQuery.isFetching && !historyQuery.isLoading;

  const handleRefresh = () => {
    if (tab === 'active') {
      void activeQuery.refetch();
    } else {
      void historyQuery.refetch();
    }
  };

  return (
    <Screen
      edges={['top', 'left', 'right']}
      header={<Header showBrand brandTheme="customer" subtitle="KHÁCH HÀNG" />}
      scrollProps={{
        refreshControl: (
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            tintColor={theme.colors.primary}
            colors={[theme.colors.primary]}
          />
        ),
      }}
    >
      <View style={styles.container}>
        <View style={styles.pageHead}>
          <AppText variant="h1">Đơn của tôi</AppText>
          <AppText variant="body" tone="subtext">
            Theo dõi yêu cầu cứu hộ hiện tại và lịch sử các chuyến trước.
          </AppText>
        </View>

        {/* Segmented Tabs */}
        <View
          style={[
            styles.tabBar,
            {
              backgroundColor: theme.colors.gray,
              borderRadius: theme.radii.md,
            },
          ]}
        >
          <Pressable
            onPress={() => setTab('active')}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === 'active' }}
            style={[
              styles.tabBtn,
              { borderRadius: theme.radii.default },
              tab === 'active' && {
                backgroundColor: theme.colors.surface,
              },
            ]}
          >
            <AppText
              variant="bodyMedium"
              weight={tab === 'active' ? theme.fontWeights.semibold : theme.fontWeights.medium}
              tone={tab === 'active' ? 'primary' : 'subtext'}
            >
              Đang xử lý
            </AppText>
          </Pressable>

          <Pressable
            onPress={() => setTab('history')}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === 'history' }}
            style={[
              styles.tabBtn,
              { borderRadius: theme.radii.default },
              tab === 'history' && {
                backgroundColor: theme.colors.surface,
              },
            ]}
          >
            <AppText
              variant="bodyMedium"
              weight={tab === 'history' ? theme.fontWeights.semibold : theme.fontWeights.medium}
              tone={tab === 'history' ? 'primary' : 'subtext'}
            >
              Lịch sử
            </AppText>
          </Pressable>
        </View>

        {/* Active Tab Content */}
        {tab === 'active' ? (
          activeQuery.isLoading ? (
            <Card padding="md">
              <LoadingIndicator message="Đang tải đơn đang xử lý..." />
            </Card>
          ) : activeQuery.isError ? (
            <Card padding="md">
              <ErrorState
                title="Không thể tải đơn đang xử lý"
                description={normalizeApiError(activeQuery.error).message}
                onRetry={() => {
                  void activeQuery.refetch();
                }}
              />
            </Card>
          ) : activeQuery.data ? (
            <BookingSummaryCard
              booking={activeQuery.data}
              onPress={() => router.push(`/customer/bookings/${activeQuery.data!.id}`)}
            />
          ) : (
            <Card padding="md">
              <EmptyState
                title="Chưa có yêu cầu cứu hộ nào đang xử lý"
                description="Khi bạn gửi yêu cầu cứu hộ, tiến trình tìm thợ và sửa chữa sẽ hiển thị tại đây."
                actionLabel="Yêu cầu cứu hộ"
                onAction={() => router.push('/customer/rescue')}
              />
            </Card>
          )
        ) : (
          /* History Tab Content */
          <View style={styles.historySection}>
            <View style={styles.filterRow}>
              {HISTORY_FILTERS.map((item) => {
                const selected = filter === item.key;
                return (
                  <Pressable
                    key={item.key}
                    onPress={() => {
                      setFilter(item.key);
                      setPage(0);
                    }}
                    style={[
                      styles.filterChip,
                      {
                        borderRadius: theme.radii.full,
                        borderColor: selected ? theme.colors.primary : theme.colors.border,
                        backgroundColor: selected
                          ? theme.colors.primaryLight
                          : theme.colors.surface,
                      },
                    ]}
                  >
                    <AppText
                      variant="caption"
                      weight={theme.fontWeights.semibold}
                      tone={selected ? 'primary' : 'subtext'}
                    >
                      {item.label}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>

            {historyQuery.isLoading ? (
              <Card padding="md">
                <LoadingIndicator message="Đang tải lịch sử cứu hộ..." />
              </Card>
            ) : historyQuery.isError ? (
              <Card padding="md">
                <ErrorState
                  title="Không thể tải lịch sử đơn"
                  description={normalizeApiError(historyQuery.error).message}
                  onRetry={() => {
                    void historyQuery.refetch();
                  }}
                />
              </Card>
            ) : !historyQuery.data || historyQuery.data.content.length === 0 ? (
              <Card padding="md">
                <EmptyState
                  title="Chưa có đơn cứu hộ nào"
                  description="Các yêu cầu đã hoàn thành hoặc đã hủy sẽ được lưu lại tại đây."
                />
              </Card>
            ) : (
              <View style={styles.listStack}>
                {historyQuery.data.content.map((booking) => (
                  <BookingSummaryCard
                    key={booking.id}
                    booking={booking}
                    onPress={() => router.push(`/customer/bookings/${booking.id}`)}
                  />
                ))}

                {historyQuery.data.totalPages > 1 ? (
                  <View style={styles.paginationRow}>
                    <Button
                      title="Trang trước"
                      variant="secondary"
                      size="sm"
                      disabled={historyQuery.data.first}
                      onPress={() => setPage((p) => Math.max(0, p - 1))}
                    />
                    <AppText variant="caption" tone="subtext" weight={theme.fontWeights.semibold}>
                      Trang {historyQuery.data.page + 1} / {historyQuery.data.totalPages}
                    </AppText>
                    <Button
                      title="Trang sau"
                      variant="secondary"
                      size="sm"
                      disabled={historyQuery.data.last}
                      onPress={() => setPage((p) => p + 1)}
                    />
                  </View>
                ) : null}
              </View>
            )}
          </View>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 16,
    paddingBottom: 16,
  },
  pageHead: {
    gap: 4,
  },
  tabBar: {
    flexDirection: 'row',
    padding: 4,
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  historySection: {
    gap: 12,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  filterChip: {
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  listStack: {
    gap: 12,
  },
  bookingCard: {
    gap: 8,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  flex1: {
    flex: 1,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    marginTop: 2,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  cardFooterRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  paginationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 6,
  },
});
