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
import { useActiveBooking } from '@/features/bookings/hooks/useActiveBooking';
import { useListViewStateStore } from '@/stores/listViewStateStore';
import { useAppTheme } from '@/theme';
import {
  BOOKING_STATUS_META,
  type ActiveBooking,
  type BookingHistoryFilter,
} from '@/types/booking';
import {
  formatBackendDateTime,
  formatDistanceMeters,
  formatPaymentMethodLabel,
  formatShortBookingCode,
  formatVnd,
} from '@/utils/formatters';
import { useTabDoubleTapRefresh } from '@/utils/tabRefreshBus';
import {
  isNonTerminalActiveBooking,
  useAcceptedOffers,
  useProviderBookingHistory,
} from '../hooks/useProviderData';

const HISTORY_FILTERS: { key: BookingHistoryFilter; label: string }[] = [
  { key: 'ALL', label: 'Tất cả' },
  { key: 'COMPLETED', label: 'Hoàn thành' },
  { key: 'CANCELLED', label: 'Đã hủy' },
];

function ProviderHistoryCard({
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
            {formatShortBookingCode(booking.id)} · Tạo lúc {formatBackendDateTime(booking.createdAt)}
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
              backgroundColor: theme.colors.gray,
              borderRadius: theme.radii.default,
            },
          ]}
        >
          <AppText variant="caption" tone="subtext">
            Hoàn thành: {formatBackendDateTime(booking.completedAt ?? booking.updatedAt)} ·{' '}
            {formatPaymentMethodLabel(booking.paymentMethod)}
          </AppText>
          <AppText variant="bodyMedium" weight={theme.fontWeights.extrabold} tone="success">
            {formatVnd(booking.totalAmount)}
          </AppText>
        </View>
      ) : null}

      <View style={[styles.historyFooter, { borderTopColor: theme.colors.borderSubtle }]}>
        <AppText variant="caption" tone="subtext">
          {booking.vehicleLicensePlate ? `Biển số: ${booking.vehicleLicensePlate}` : ''}
        </AppText>
        <Button title="Xem chi tiết" variant="secondary" size="sm" onPress={onPressDetail} />
      </View>
    </View>
  );
}

export function ProviderBookingsScreen() {
  const { theme } = useAppTheme();
  const router = useRouter();
  const scrollRef = useRef<ScreenScrollRef | null>(null);

  const tab = useListViewStateStore((s) => s.providerBookings.tab);
  const historyFilter = useListViewStateStore((s) => s.providerBookings.filter);
  const page = useListViewStateStore((s) => s.providerBookings.page);
  const setProviderBookingsState = useListViewStateStore((s) => s.setProviderBookingsState);

  const activeQuery = useActiveBooking();
  const acceptedQuery = useAcceptedOffers();
  const countQuery = useProviderBookingHistory('ALL', 0, 10);
  const historyQuery = useProviderBookingHistory(historyFilter, page, 10, tab === 'history');

  const activeBooking = activeQuery.data;
  const hasActiveJob = isNonTerminalActiveBooking(activeBooking);
  const acceptedOffers = acceptedQuery.data ?? [];
  const historyData = historyQuery.data;
  const historyList = historyData?.content ?? [];
  const historyCount = countQuery.data?.totalElements ?? 0;

  const handleRefresh = useCallback(() => {
    void activeQuery.refetch();
    void acceptedQuery.refetch();
    void countQuery.refetch();
    if (tab === 'history') {
      void historyQuery.refetch();
    }
  }, [tab, activeQuery, acceptedQuery, countQuery, historyQuery]);

  const handleDoubleTapRefresh = useCallback(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: true });
    handleRefresh();
  }, [handleRefresh]);

  useTabDoubleTapRefresh('provider:bookings', handleDoubleTapRefresh);

  const activeCount = hasActiveJob ? 1 : acceptedOffers.length;

  return (
    <Screen
      edges={['top', 'left', 'right']}
      scrollRef={scrollRef}
      header={<Header showBrand brandTheme="provider" subtitle="ĐỐI TÁC THỢ" />}
      scrollProps={{
        refreshControl: (
          <RefreshControl
            refreshing={
              activeQuery.isFetching ||
              acceptedQuery.isFetching ||
              (tab === 'history' && historyQuery.isFetching)
            }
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
            Theo dõi công việc đang thực hiện và lịch sử cứu hộ.
          </AppText>
        </View>

        <View style={[styles.tabBar, { borderBottomColor: theme.colors.border }]}>
          <Pressable
            onPress={() => setProviderBookingsState({ tab: 'active' })}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === 'active' }}
            style={[
              styles.tabBtn,
              tab === 'active' && { borderBottomColor: theme.colors.primary },
            ]}
          >
            <AppText
              variant="bodyMedium"
              weight={tab === 'active' ? theme.fontWeights.extrabold : theme.fontWeights.semibold}
              style={{ color: tab === 'active' ? theme.colors.primary : theme.colors.subtext }}
            >
              Đang xử lý
            </AppText>
            {activeCount > 0 ? (
              <View
                style={[
                  styles.countPill,
                  {
                    backgroundColor:
                      tab === 'active' ? theme.colors.primaryLight : theme.colors.gray,
                    borderRadius: theme.radii.full,
                  },
                ]}
              >
                <AppText
                  variant="caption"
                  weight={theme.fontWeights.bold}
                  style={{ color: tab === 'active' ? theme.colors.primary : theme.colors.subtext }}
                >
                  {activeCount}
                </AppText>
              </View>
            ) : null}
          </Pressable>

          <Pressable
            onPress={() => setProviderBookingsState({ tab: 'history' })}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === 'history' }}
            style={[
              styles.tabBtn,
              tab === 'history' && { borderBottomColor: theme.colors.primary },
            ]}
          >
            <AppText
              variant="bodyMedium"
              weight={tab === 'history' ? theme.fontWeights.extrabold : theme.fontWeights.semibold}
              style={{ color: tab === 'history' ? theme.colors.primary : theme.colors.subtext }}
            >
              Lịch sử
            </AppText>
            <View
              style={[
                styles.countPill,
                {
                  backgroundColor:
                    tab === 'history' ? theme.colors.primaryLight : theme.colors.gray,
                  borderRadius: theme.radii.full,
                },
              ]}
            >
              <AppText
                variant="caption"
                weight={theme.fontWeights.bold}
                style={{ color: tab === 'history' ? theme.colors.primary : theme.colors.subtext }}
              >
                {historyCount}
              </AppText>
            </View>
          </Pressable>
        </View>

        {tab === 'active' ? (
          activeQuery.isLoading || acceptedQuery.isLoading ? (
            <Card padding="md" style={{ gap: 12 }}>
              <Skeleton width="45%" height={18} />
              <Skeleton width="75%" height={24} />
              <Skeleton width="100%" height={90} />
              <Skeleton width="100%" height={44} />
            </Card>
          ) : activeQuery.isError ? (
            <Card padding="md">
              <ErrorState
                title="Không thể tải công việc hiện tại"
                description={normalizeApiError(activeQuery.error).message}
                onRetry={handleRefresh}
              />
            </Card>
          ) : activeBooking && hasActiveJob ? (
            <Card padding="md" style={styles.activeCard}>
              <View style={[styles.topAccent, { backgroundColor: theme.colors.primary }]} />
              <View style={styles.rowBetween}>
                <AppText variant="caption" weight={theme.fontWeights.bold} tone="primary">
                  ● ĐƠN ĐANG THỰC HIỆN
                </AppText>
                <StatusBadge
                  label={BOOKING_STATUS_META[activeBooking.status]?.label ?? activeBooking.status}
                  tone={BOOKING_STATUS_META[activeBooking.status]?.tone ?? 'info'}
                />
              </View>
              <AppText variant="h2">
                {[activeBooking.vehicleBrand, activeBooking.vehicleModel]
                  .filter(Boolean)
                  .join(' ') || 'Xe máy cứu hộ'}
              </AppText>
              <AppText variant="caption" tone="subtext">
                Mã đơn: {activeBooking.id}
                {activeBooking.vehicleLicensePlate
                  ? ` · Biển số: ${activeBooking.vehicleLicensePlate}`
                  : ''}
              </AppText>
              <AppText variant="body">{activeBooking.problemDescription}</AppText>
              {activeBooking.address ? (
                <View style={styles.infoCell}>
                  <Feather name="map-pin" size={14} color={theme.colors.primary} />
                  <AppText variant="caption" tone="subtext" style={styles.flex1}>
                    {activeBooking.address}
                  </AppText>
                </View>
              ) : null}
              <Button
                title="Vào công việc"
                onPress={() =>
                  router.push({
                    pathname: '/provider/bookings/[bookingId]',
                    params: { bookingId: activeBooking.id },
                  })
                }
                fullWidth
              />
            </Card>
          ) : acceptedOffers.length > 0 ? (
            <View style={styles.stack}>
              <AppText variant="h3">Đang chờ khách chọn thợ ({acceptedOffers.length})</AppText>
              {acceptedOffers.map((offer) => (
                <Card key={offer.offerId} padding="md" style={styles.offerCard}>
                  <View style={styles.rowBetween}>
                    <AppText variant="bodyMedium" weight={theme.fontWeights.bold}>
                      {[offer.vehicleBrand, offer.vehicleModel].filter(Boolean).join(' ') ||
                        'Xe máy cứu hộ'}
                    </AppText>
                    <StatusBadge label="Chờ khách chọn" tone="success" />
                  </View>
                  <AppText variant="caption" tone="subtext">
                    {formatDistanceMeters(offer.distanceM) || '—'} · {formatVnd(offer.estimatedMin)} –{' '}
                    {formatVnd(offer.estimatedMax)} · Dự kiến {offer.estimatedArrivalMinutes ?? '—'} phút
                  </AppText>
                  <Button
                    title="Xem chi tiết"
                    variant="secondary"
                    onPress={() =>
                      router.push({
                        pathname: '/provider/accepted-offers/[offerId]',
                        params: { offerId: offer.offerId },
                      })
                    }
                    fullWidth
                  />
                </Card>
              ))}
            </View>
          ) : (
            <View
              style={[
                styles.dashedEmpty,
                {
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.white,
                  borderRadius: theme.radii.md,
                },
              ]}
            >
              <EmptyState
                icon={<Feather name="clipboard" size={30} color={theme.colors.subtext} />}
                title="Bạn chưa có đơn đang làm"
                description="Khi có yêu cầu cứu hộ mới và được khách hàng lựa chọn, đơn sẽ hiển thị tại đây."
                actionLabel="Xem yêu cầu mới"
                onAction={() => router.push('/provider')}
              />
            </View>
          )
        ) : (
          <View style={styles.stack}>
            <View style={styles.filterRow}>
              <View style={styles.filterPills}>
                {HISTORY_FILTERS.map((f) => {
                  const active = historyFilter === f.key;
                  return (
                    <Pressable
                      key={f.key}
                      onPress={() => {
                        setProviderBookingsState({ filter: f.key, page: 0 });
                      }}
                      style={[
                        styles.filterPill,
                        {
                          backgroundColor: active ? theme.colors.primary : theme.colors.white,
                          borderColor: active ? theme.colors.primary : theme.colors.border,
                          borderRadius: theme.radii.full,
                        },
                      ]}
                    >
                      <AppText
                        variant="caption"
                        weight={theme.fontWeights.semibold}
                        style={{ color: active ? theme.colors.white : theme.colors.text }}
                      >
                        {f.label}
                      </AppText>
                    </Pressable>
                  );
                })}
              </View>
              <AppText variant="caption" tone="subtext">
                {historyData?.totalElements ?? 0} đơn
              </AppText>
            </View>

            {historyQuery.isLoading ? (
              <View style={styles.stack}>
                <Skeleton height={150} />
                <Skeleton height={150} />
              </View>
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
            ) : historyList.length === 0 ? (
              <Card padding="md">
                <EmptyState
                  icon={<Feather name="archive" size={28} color={theme.colors.subtext} />}
                  title="Chưa có đơn nào trong lịch sử"
                  description="Các đơn cứu hộ đã hoàn thành hoặc đã hủy sẽ được lưu tại đây."
                />
              </Card>
            ) : (
              <>
                {historyList.map((item) => (
                  <ProviderHistoryCard
                    key={item.id}
                    booking={item}
                    onPressDetail={() =>
                      router.push({
                        pathname: '/provider/bookings/[bookingId]',
                        params: { bookingId: item.id },
                      })
                    }
                  />
                ))}

                {historyData && historyData.totalPages > 1 ? (
                  <View style={styles.paginationRow}>
                    <Button
                      title="Trang trước"
                      variant="secondary"
                      size="sm"
                      disabled={historyData.first}
                      onPress={() => setProviderBookingsState({ page: Math.max(0, page - 1) })}
                    />
                    <AppText variant="caption" tone="subtext">
                      Trang {historyData.page + 1} / {historyData.totalPages} ({historyData.totalElements} đơn)
                    </AppText>
                    <Button
                      title="Trang sau"
                      variant="secondary"
                      size="sm"
                      disabled={historyData.last}
                      onPress={() => setProviderBookingsState({ page: page + 1 })}
                    />
                  </View>
                ) : null}
              </>
            )}
          </View>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
    paddingBottom: 24,
  },
  pageHead: {
    gap: 4,
  },
  tabBar: {
    flexDirection: 'row',
    borderBottomWidth: 1,
  },
  tabBtn: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 10,
    borderBottomWidth: 3,
    borderBottomColor: 'transparent',
  },
  countPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  activeCard: {
    gap: 10,
    overflow: 'hidden',
  },
  topAccent: {
    height: 3,
    marginHorizontal: -16,
    marginTop: -16,
    marginBottom: 4,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  stack: {
    gap: 12,
  },
  offerCard: {
    gap: 8,
  },
  dashedEmpty: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    padding: 16,
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  filterPills: {
    flexDirection: 'row',
    gap: 8,
  },
  filterPill: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  historyCard: {
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  historyCardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  historyInfoStack: {
    gap: 6,
  },
  infoCell: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  completedMetaRow: {
    padding: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  historyFooter: {
    borderTopWidth: 1,
    paddingTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  paginationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  flex1: {
    flex: 1,
  },
});
