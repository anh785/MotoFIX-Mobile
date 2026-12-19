import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback, useRef } from 'react';
import { Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { normalizeApiError } from '@/api/errorHandler';
import { Header, Screen, type ScreenScrollRef } from '@/components/layout';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Skeleton,
  StatusBadge,
} from '@/components/ui';
import { useActiveBooking, useActiveBookingSync } from '@/features/bookings/hooks/useActiveBooking';
import { useCustomerBookingHistory } from '@/features/bookings/hooks/useBookingFlow';
import { useListViewStateStore } from '@/stores/listViewStateStore';
import { useAppTheme } from '@/theme';
import {
  BOOKING_STATUS_META,
  type ActiveBooking,
  type BookingHistoryFilter,
} from '@/types/booking';
import {
  formatBackendDateTime,
  formatPaymentMethodLabel,
  formatShortBookingCode,
  formatVnd,
  getReviewEligibility,
} from '@/utils/formatters';
import { useTabDoubleTapRefresh } from '@/utils/tabRefreshBus';

const HISTORY_FILTERS: { key: BookingHistoryFilter; label: string }[] = [
  { key: 'ALL', label: 'Tất cả' },
  { key: 'COMPLETED', label: 'Hoàn thành' },
  { key: 'CANCELLED', label: 'Đã hủy' },
];

function HistoryBookingCard({
  booking,
  onPressDetail,
}: {
  booking: ActiveBooking;
  onPressDetail: () => void;
}) {
  const { theme } = useAppTheme();
  const statusMeta = BOOKING_STATUS_META[booking.status] ?? {
    label: booking.status,
    tone: 'neutral' as const,
  };
  const vehicleTitle =
    [booking.vehicleBrand, booking.vehicleModel].filter(Boolean).join(' ').trim() ||
    'Xe máy cứu hộ';
  const reviewEligibility = getReviewEligibility(booking);

  return (
    <View
      style={[
        styles.historyCard,
        {
          backgroundColor: theme.colors.white,
          borderColor: theme.colors.border,
          borderRadius: theme.radii.default,
        },
      ]}
    >
      <View style={styles.historyCardHeader}>
        <View style={styles.flex1}>
          <AppText variant="caption" tone="subtext">
            {formatShortBookingCode(booking.id)} · Tạo lúc{' '}
            {formatBackendDateTime(booking.createdAt)}
          </AppText>
          <AppText variant="h3" weight={theme.fontWeights.extrabold} numberOfLines={2}>
            {vehicleTitle}
          </AppText>
        </View>
        <StatusBadge label={statusMeta.label} tone={statusMeta.tone} />
      </View>

      <View style={styles.historyInfoStack}>
        <View style={styles.infoCell}>
          <Feather name="map-pin" size={15} color={theme.colors.subtext} />
          <AppText variant="caption" tone="subtext" numberOfLines={1} style={styles.flex1}>
            {booking.address || 'Theo tọa độ GPS'}
          </AppText>
        </View>
        <View style={styles.infoCell}>
          <Feather name="tool" size={15} color={theme.colors.subtext} />
          <AppText variant="caption" tone="subtext" numberOfLines={1} style={styles.flex1}>
            {booking.problemDescription}
          </AppText>
        </View>
      </View>

      {booking.status === 'COMPLETED' ? (
        <View
          style={[
            styles.completedMetaRow,
            {
              borderRadius: theme.radii.default,
            },
          ]}
        >
          <AppText variant="caption" tone="subtext" style={styles.flex1}>
            Hoàn tất: {formatBackendDateTime(booking.completedAt ?? booking.updatedAt)} ·{' '}
            {formatPaymentMethodLabel(booking.paymentMethod)}
          </AppText>
          <AppText
            variant="bodyMedium"
            weight={theme.fontWeights.extrabold}
            style={{ color: theme.colors.primaryDark }}
          >
            {booking.totalAmount != null ? formatVnd(booking.totalAmount) : '—'}
          </AppText>
        </View>
      ) : null}

      {booking.status === 'COMPLETED' && reviewEligibility.state !== 'NOT_APPLICABLE' ? (
        <View style={styles.reviewStatusLine}>
          <Feather
            name={
              reviewEligibility.state === 'REVIEWED'
                ? 'check-circle'
                : reviewEligibility.state === 'EXPIRED'
                  ? 'clock'
                  : 'star'
            }
            size={14}
            color={
              reviewEligibility.state === 'REVIEWED'
                ? theme.colors.success
                : reviewEligibility.state === 'EXPIRED'
                  ? theme.colors.subtext
                  : theme.colors.primaryDark
            }
          />
          <AppText
            variant="caption"
            weight={theme.fontWeights.semibold}
            style={{
              color:
                reviewEligibility.state === 'REVIEWED'
                  ? theme.colors.success
                  : reviewEligibility.state === 'EXPIRED'
                    ? theme.colors.subtext
                    : theme.colors.primaryDark,
            }}
          >
            {reviewEligibility.remainingText}
          </AppText>
        </View>
      ) : null}

      <View style={[styles.historyCardFooter, { borderTopColor: theme.colors.border }]}>
        <AppText variant="caption" tone="subtext">
          {booking.vehicleLicensePlate || 'Chưa có biển số'}
        </AppText>
        <Button
          title="Xem chi tiết"
          variant="secondary"
          size="sm"
          rightIcon={<Feather name="arrow-right" size={14} color={theme.colors.primaryDark} />}
          onPress={onPressDetail}
        />
      </View>
    </View>
  );
}

/**
 * Customer Bookings Screen — mirrors MotoFIX-Frontend CustomerBookingsPage.tsx & BookingHistorySection.tsx:
 * - Underline compactTabs with tabCount badges
 * - Active tab: dashed EmptyState OR currentBookingCard with 3px primary top accent & 2 stacked buttons
 * - History tab: rounded-rect filter pills + count + BookingHistorySection cards + pagination bar
 */
export function CustomerBookingsScreen() {
  const { theme } = useAppTheme();
  const router = useRouter();
  const scrollRef = useRef<ScreenScrollRef | null>(null);

  const tab = useListViewStateStore((s) => s.customerBookings.tab);
  const filter = useListViewStateStore((s) => s.customerBookings.filter);
  const page = useListViewStateStore((s) => s.customerBookings.page);
  const setBookingsState = useListViewStateStore((s) => s.setCustomerBookingsState);

  const activeQuery = useActiveBooking(true);
  useActiveBookingSync();

  const historyTotalQuery = useCustomerBookingHistory('ALL', 0, 10, true);
  const historyQuery = useCustomerBookingHistory(
    tab === 'history' ? filter : 'ALL',
    tab === 'history' ? page : 0,
    10,
    tab === 'history',
  );

  const activeBooking = activeQuery.data;
  const activeVehicleHeading = activeBooking
    ? [
        [activeBooking.vehicleBrand, activeBooking.vehicleModel]
          .filter(Boolean)
          .join(' ')
          .trim() || 'Yêu cầu cứu hộ xe máy',
        activeBooking.vehicleLicensePlate ? `(${activeBooking.vehicleLicensePlate})` : null,
      ]
        .filter(Boolean)
        .join(' ')
    : '';

  const isRefreshing =
    tab === 'active'
      ? activeQuery.isFetching && !activeQuery.isLoading
      : historyQuery.isFetching && !historyQuery.isLoading;

  const handleRefresh = useCallback(() => {
    if (tab === 'active') {
      void activeQuery.refetch();
    } else {
      void historyQuery.refetch();
    }
    void historyTotalQuery.refetch();
  }, [tab, activeQuery, historyQuery, historyTotalQuery]);

  const handleDoubleTapRefresh = useCallback(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: true });
    handleRefresh();
  }, [handleRefresh]);

  useTabDoubleTapRefresh('customer:bookings', handleDoubleTapRefresh);

  const historyItems = historyQuery.data?.content ?? [];
  const totalElements = historyQuery.data?.totalElements ?? 0;
  const totalPages = Math.max(1, historyQuery.data?.totalPages ?? 1);
  const currentPage = historyQuery.data?.page ?? page;

  return (
    <Screen
      edges={['top', 'left', 'right']}
      scrollRef={scrollRef}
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
      <View testID="customer-bookings-screen" style={styles.container}>
        <View style={styles.pageHead}>
          <AppText variant="h1" weight={theme.fontWeights.extrabold}>
            Đơn của tôi
          </AppText>
          <AppText variant="body" tone="subtext">
            Theo dõi đơn đang diễn ra và xem lại những lần sửa xe.
          </AppText>
        </View>

        {/* Underline Compact Tabs (mirrors FE .compactTabs) */}
        <View style={[styles.compactTabs, { borderBottomColor: theme.colors.border }]}>
          <Pressable
            onPress={() => setBookingsState({ tab: 'active' })}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === 'active' }}
            style={[
              styles.compactTab,
              {
                borderBottomColor: tab === 'active' ? theme.colors.primary : 'transparent',
              },
            ]}
          >
            <AppText
              variant="body"
              weight={tab === 'active' ? theme.fontWeights.extrabold : theme.fontWeights.semibold}
              tone={tab === 'active' ? 'primary' : 'subtext'}
            >
              Đang xử lý
            </AppText>
            {activeBooking ? (
              <View
                style={[
                  styles.tabCount,
                  { backgroundColor: theme.colors.primaryLight },
                ]}
              >
                <AppText
                  variant="caption"
                  weight={theme.fontWeights.bold}
                  style={{ color: theme.colors.primaryDark }}
                >
                  1
                </AppText>
              </View>
            ) : null}
          </Pressable>

          <Pressable
            onPress={() => setBookingsState({ tab: 'history' })}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === 'history' }}
            style={[
              styles.compactTab,
              {
                borderBottomColor: tab === 'history' ? theme.colors.primary : 'transparent',
              },
            ]}
          >
            <AppText
              variant="body"
              weight={tab === 'history' ? theme.fontWeights.extrabold : theme.fontWeights.semibold}
              tone={tab === 'history' ? 'primary' : 'subtext'}
            >
              Lịch sử
            </AppText>
            {historyTotalQuery.data ? (
              <View
                style={[
                  styles.tabCount,
                  { backgroundColor: theme.colors.primaryLight },
                ]}
              >
                <AppText
                  variant="caption"
                  weight={theme.fontWeights.bold}
                  style={{ color: theme.colors.primaryDark }}
                >
                  {historyTotalQuery.data.totalElements}
                </AppText>
              </View>
            ) : null}
          </Pressable>
        </View>

        {/* Active Tab Content */}
        {tab === 'active' ? (
          activeQuery.isLoading ? (
            <Card padding="md" style={{ gap: 12 }}>
              <Skeleton width="45%" height={18} />
              <Skeleton width="75%" height={24} />
              <Skeleton width="100%" height={90} />
              <Skeleton width="100%" height={44} />
            </Card>
          ) : activeQuery.isError ? (
            <Card padding="md">
              <ErrorState
                title="Không thể tải thông tin đơn cứu hộ"
                description={normalizeApiError(activeQuery.error).message}
                onRetry={() => {
                  void activeQuery.refetch();
                }}
              />
            </Card>
          ) : !activeBooking ? (
            <View
              style={[
                styles.emptyStateCard,
                {
                  backgroundColor: theme.colors.white,
                  borderColor: theme.colors.primaryBorder,
                  borderRadius: theme.radii.default,
                },
              ]}
            >
              <View
                style={[
                  styles.emptyIconBox,
                  {
                    backgroundColor: theme.colors.primaryLight,
                    borderRadius: theme.radii.default,
                  },
                ]}
              >
                <Feather name="clipboard" size={34} color={theme.colors.primary} />
              </View>
              <AppText variant="h2" weight={theme.fontWeights.extrabold} align="center">
                Bạn chưa có đơn đang xử lý
              </AppText>
              <AppText variant="body" tone="subtext" align="center" style={styles.emptyDesc}>
                Khi có đơn cứu hộ đang hoạt động, trạng thái và thông tin chi tiết sẽ hiển thị tại
                đây để bạn theo dõi kịp thời.
              </AppText>
              <Button
                title="Yêu cầu cứu hộ"
                size="lg"
                rightIcon={<Feather name="arrow-right" size={16} color={theme.colors.white} />}
                onPress={() => router.push('/customer/rescue')}
              />
            </View>
          ) : (
            <View
              style={[
                styles.currentBookingCard,
                {
                  backgroundColor: theme.colors.white,
                  borderColor: theme.colors.primaryBorder,
                  borderRadius: theme.radii.default,
                },
              ]}
            >
              <View style={[styles.topAccentBar, { backgroundColor: theme.colors.primary }]} />

              <View style={styles.overlineRow}>
                <View
                  style={[
                    styles.liveIndicator,
                    {
                      backgroundColor: theme.colors.primary,
                      borderColor: theme.colors.primaryLight,
                    },
                  ]}
                />
                <AppText
                  variant="caption"
                  tone="subtext"
                  weight={theme.fontWeights.extrabold}
                  style={styles.overlineText}
                >
                  ĐƠN ĐANG DIỄN RA
                </AppText>
              </View>

              <View style={styles.currentTitleRow}>
                <AppText
                  variant="h3"
                  weight={theme.fontWeights.extrabold}
                  style={styles.flex1}
                >
                  {activeVehicleHeading}
                </AppText>
                <StatusBadge
                  label={BOOKING_STATUS_META[activeBooking.status]?.label ?? activeBooking.status}
                  tone={BOOKING_STATUS_META[activeBooking.status]?.tone ?? 'info'}
                  dot
                />
              </View>

              <AppText variant="caption" tone="subtext">
                Mã đơn: {activeBooking.id} · {formatBackendDateTime(activeBooking.createdAt)}
              </AppText>

              <View style={styles.currentDetails}>
                <View style={styles.currentDetail}>
                  <Feather
                    name="tool"
                    size={16}
                    color={theme.colors.secondary}
                    style={styles.detailIcon}
                  />
                  <AppText variant="body" style={styles.flex1}>
                    {activeBooking.problemDescription}
                  </AppText>
                </View>
                <View style={styles.currentDetail}>
                  <Feather
                    name="map-pin"
                    size={16}
                    color={theme.colors.secondary}
                    style={styles.detailIcon}
                  />
                  <AppText variant="body" style={styles.flex1}>
                    {activeBooking.address || 'Theo tọa độ GPS'}
                  </AppText>
                </View>
              </View>

              <View style={styles.currentActions}>
                <Button
                  title={
                    activeBooking.status === 'SEARCHING'
                      ? 'Xem màn hình tìm thợ'
                      : 'Tiếp tục theo dõi đơn'
                  }
                  fullWidth
                  rightIcon={<Feather name="arrow-right" size={16} color={theme.colors.white} />}
                  onPress={() => router.push(`/customer/bookings/${activeBooking.id}`)}
                />
                <Button
                  title="Cập nhật trạng thái"
                  variant="secondary"
                  fullWidth
                  loading={activeQuery.isFetching}
                  leftIcon={
                    <Feather name="refresh-cw" size={16} color={theme.colors.primaryDark} />
                  }
                  onPress={() => {
                    void activeQuery.refetch();
                  }}
                />
              </View>
            </View>
          )
        ) : (
          /* History Tab Content (mirrors BookingHistorySection.tsx) */
          <View style={styles.historyWrap}>
            <View style={styles.filterRow}>
              <View style={styles.filterPills}>
                {HISTORY_FILTERS.map((item) => {
                  const selected = filter === item.key;
                  return (
                    <Pressable
                      key={item.key}
                      onPress={() => {
                        setBookingsState({ filter: item.key, page: 0 });
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      style={[
                        styles.filterBtn,
                        {
                          borderColor: selected ? theme.colors.primary : theme.colors.border,
                          backgroundColor: selected
                            ? theme.colors.primaryLight
                            : theme.colors.white,
                        },
                      ]}
                    >
                      <AppText
                        variant="caption"
                        weight={selected ? theme.fontWeights.bold : theme.fontWeights.semibold}
                        style={{
                          color: selected ? theme.colors.primaryDark : theme.colors.subtext,
                        }}
                      >
                        {item.label}
                      </AppText>
                    </Pressable>
                  );
                })}
              </View>

              {historyQuery.data ? (
                <AppText variant="caption" tone="subtext" weight={theme.fontWeights.semibold}>
                  {totalElements} đơn{historyQuery.isFetching ? ' · Đang cập nhật...' : ''}
                </AppText>
              ) : null}
            </View>

            {historyQuery.isLoading ? (
              <View style={styles.historyList}>
                <Skeleton height={150} />
                <Skeleton height={150} />
              </View>
            ) : historyQuery.isError ? (
              <Card padding="md">
                <ErrorState
                  title="Không thể tải lịch sử đơn cứu hộ"
                  description={normalizeApiError(historyQuery.error).message}
                  onRetry={() => {
                    void historyQuery.refetch();
                  }}
                />
              </Card>
            ) : historyItems.length === 0 ? (
              <Card padding="md">
                <EmptyState
                  icon={<Feather name="clock" size={26} color={theme.colors.primary} />}
                  title="Chưa có lịch sử phù hợp"
                  description={
                    filter === 'COMPLETED'
                      ? 'Chưa có đơn cứu hộ nào ở trạng thái đã hoàn thành.'
                      : filter === 'CANCELLED'
                        ? 'Chưa có đơn cứu hộ nào ở trạng thái đã hủy.'
                        : 'Những đơn đã hoàn thành hoặc đã hủy sẽ được lưu tại đây.'
                  }
                />
              </Card>
            ) : (
              <View style={styles.historyList}>
                {historyItems.map((booking) => (
                  <HistoryBookingCard
                    key={booking.id}
                    booking={booking}
                    onPressDetail={() => router.push(`/customer/bookings/${booking.id}`)}
                  />
                ))}

                {totalPages > 1 ? (
                  <View style={styles.paginationBar}>
                    <AppText variant="caption" tone="subtext" weight={theme.fontWeights.semibold}>
                      Trang {currentPage + 1} / {totalPages} ({totalElements} đơn)
                    </AppText>
                    <View style={styles.pageButtons}>
                      <Button
                        title="Trang trước"
                        variant="secondary"
                        size="sm"
                        disabled={currentPage <= 0 || historyQuery.isFetching}
                        onPress={() => setBookingsState({ page: Math.max(0, page - 1) })}
                      />
                      <Button
                        title="Trang sau"
                        variant="secondary"
                        size="sm"
                        disabled={currentPage + 1 >= totalPages || historyQuery.isFetching}
                        onPress={() => setBookingsState({ page: page + 1 })}
                      />
                    </View>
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
    gap: 18,
    paddingBottom: 20,
  },
  pageHead: {
    gap: 4,
  },
  compactTabs: {
    flexDirection: 'row',
    borderBottomWidth: 1,
  },
  compactTab: {
    flex: 1,
    minHeight: 44,
    paddingVertical: 10,
    borderBottomWidth: 3,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  tabCount: {
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: 5,
  },
  emptyStateCard: {
    borderWidth: 1,
    borderStyle: 'dashed',
    paddingVertical: 36,
    paddingHorizontal: 20,
    alignItems: 'center',
    gap: 12,
  },
  emptyIconBox: {
    width: 72,
    height: 72,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyDesc: {
    maxWidth: 340,
    marginBottom: 6,
  },
  currentBookingCard: {
    borderWidth: 1,
    padding: 18,
    gap: 10,
    overflow: 'hidden',
    position: 'relative',
  },
  topAccentBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 3,
  },
  overlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  liveIndicator: {
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 2,
  },
  overlineText: {
    letterSpacing: 0.8,
    fontSize: 11.5,
  },
  currentTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  currentDetails: {
    gap: 8,
    marginVertical: 4,
  },
  currentDetail: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  detailIcon: {
    marginTop: 2,
  },
  currentActions: {
    gap: 10,
    marginTop: 4,
  },
  historyWrap: {
    gap: 14,
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
  },
  filterPills: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  filterBtn: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  historyList: {
    gap: 12,
  },
  historyCard: {
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  historyCardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  historyInfoStack: {
    gap: 6,
  },
  infoCell: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  completedMetaRow: {
    backgroundColor: '#f8fafc',
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    flexWrap: 'wrap',
  },
  reviewStatusLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  historyCardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 12,
  },
  paginationBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
    paddingTop: 4,
  },
  pageButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  flex1: {
    flex: 1,
  },
});
