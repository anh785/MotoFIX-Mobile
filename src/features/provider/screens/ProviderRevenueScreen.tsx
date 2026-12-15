import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { normalizeApiError } from '@/api/errorHandler';
import { Header, Screen, type ScreenScrollRef } from '@/components/layout';
import { AppText, Button, Card, EmptyState, ErrorState, Skeleton } from '@/components/ui';
import { useListViewStateStore } from '@/stores/listViewStateStore';
import { useAppTheme } from '@/theme';
import {
  formatBackendDateTime,
  formatDisplayDate,
  formatLocalDateIso,
  formatPaymentMethodLabel,
  formatShortBookingCode,
  formatVnd,
} from '@/utils/formatters';
import { useTabDoubleTapRefresh } from '@/utils/tabRefreshBus';
import { RevenueDatePickerModal } from '../components/RevenueDatePickerModal';
import { useProviderRevenue } from '../hooks/useProviderData';
import { sortRevenueBookingsNewestFirst } from '../utils/calendarUtils';

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + deltaDays);
  return formatLocalDateIso(dt);
}

/**
 * Provider Revenue Screen — mirrors MotoFIX-Frontend ProviderRevenuePage.tsx:
 * - Date picker row with calendar modal (allows jumping to any day <= today) + prev/next steppers.
 * - Solid primary highlightCard with total revenue & paid bookings footer.
 * - Bordered revenueList rows with vehicle, completed timestamp, payment method, and "Chi tiết" button.
 * - Persists selectedDate in useListViewStateStore across navigation & supports double-tap tab refresh.
 */
export function ProviderRevenueScreen() {
  const { theme } = useAppTheme();
  const router = useRouter();
  const scrollRef = useRef<ScreenScrollRef | null>(null);
  const todayIso = formatLocalDateIso();

  const selectedDate = useListViewStateStore((s) => s.providerRevenueDate);
  const setSelectedDate = useListViewStateStore((s) => s.setProviderRevenueDate);
  const [pickerOpen, setPickerOpen] = useState(false);

  const revenueQuery = useProviderRevenue(selectedDate);
  const revenue = revenueQuery.data;
  const bookings = sortRevenueBookingsNewestFirst(revenue?.bookings ?? []);
  const totalRevenue = revenue?.totalRevenue ?? 0;
  const totalBookings = revenue?.totalBookings ?? 0;
  const isToday = selectedDate >= todayIso;

  const handleDoubleTapRefresh = useCallback(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: true });
    void revenueQuery.refetch();
  }, [revenueQuery]);

  useTabDoubleTapRefresh('provider:revenue', handleDoubleTapRefresh);

  return (
    <Screen
      edges={['top', 'left', 'right']}
      scrollRef={scrollRef}
      header={<Header showBrand brandTheme="provider" subtitle="ĐỐI TÁC THỢ" />}
      scrollProps={{
        refreshControl: (
          <RefreshControl
            refreshing={revenueQuery.isFetching && !revenueQuery.isLoading}
            onRefresh={() => {
              void revenueQuery.refetch();
            }}
            tintColor={theme.colors.primary}
            colors={[theme.colors.primary]}
          />
        ),
      }}
    >
      <View style={styles.container}>
        <View style={styles.pageHead}>
          <AppText variant="h1" weight={theme.fontWeights.extrabold}>
            Doanh thu
          </AppText>
          <AppText variant="body" tone="subtext">
            Số tiền đã xác nhận nhận thanh toán từ các đơn cứu hộ hoàn thành.
          </AppText>
        </View>

        {/* Date Picker Row matching FE .datePickerRow */}
        <View style={[styles.datePickerRow, { borderBottomColor: theme.colors.border }]}>
          <View style={styles.dateLabel}>
            <Feather name="calendar" size={17} color={theme.colors.text} />
            <AppText variant="bodyMedium" weight={theme.fontWeights.bold}>
              Ngày thống kê
            </AppText>
          </View>

          <View style={styles.dateControls}>
            <Pressable
              onPress={() => setSelectedDate(shiftIsoDate(selectedDate, -1))}
              style={[
                styles.dateStepBtn,
                { borderColor: theme.colors.border, backgroundColor: theme.colors.white },
              ]}
              accessibilityLabel="Ngày trước"
            >
              <Feather name="chevron-left" size={16} color={theme.colors.text} />
            </Pressable>

            <Pressable
              onPress={() => setPickerOpen(true)}
              style={[
                styles.dateInputBtn,
                {
                  borderColor: theme.colors.primaryBorder,
                  backgroundColor: theme.colors.primaryLight,
                  borderRadius: theme.radii.default,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Chọn ngày doanh thu"
            >
              <AppText
                variant="bodyMedium"
                weight={theme.fontWeights.bold}
                style={{ color: theme.colors.primaryDark }}
              >
                {formatDisplayDate(selectedDate)}
              </AppText>
              <Feather name="chevron-down" size={15} color={theme.colors.primaryDark} />
            </Pressable>

            <Pressable
              disabled={isToday}
              onPress={() => {
                const next = shiftIsoDate(selectedDate, 1);
                setSelectedDate(next > todayIso ? todayIso : next);
              }}
              style={[
                styles.dateStepBtn,
                { borderColor: theme.colors.border, backgroundColor: theme.colors.white },
                isToday && { opacity: 0.35 },
              ]}
              accessibilityLabel="Ngày sau"
            >
              <Feather name="chevron-right" size={16} color={theme.colors.text} />
            </Pressable>
          </View>
        </View>

        {revenueQuery.isLoading ? (
          <Card padding="md" style={styles.skeletonCard}>
            <Skeleton height={132} />
            <Skeleton height={68} />
            <Skeleton height={68} />
          </Card>
        ) : revenueQuery.isError ? (
          <Card padding="md">
            <ErrorState
              title="Không thể tải dữ liệu doanh thu"
              description={normalizeApiError(revenueQuery.error).message}
              onRetry={() => {
                void revenueQuery.refetch();
              }}
            />
          </Card>
        ) : (
          <>
            {/* Highlight Card matching FE .highlightCard */}
            <View
              style={[
                styles.highlightCard,
                {
                  backgroundColor: theme.colors.primary,
                  borderRadius: theme.radii.default,
                },
              ]}
            >
              <AppText
                variant="caption"
                weight={theme.fontWeights.bold}
                style={styles.highlightLabel}
              >
                TỔNG THU NGÀY {formatDisplayDate(revenue?.date ?? selectedDate)}
              </AppText>
              <AppText
                variant="hero"
                weight={theme.fontWeights.extrabold}
                style={styles.highlightAmount}
              >
                {formatVnd(totalRevenue)}
              </AppText>

              <View style={styles.highlightFoot}>
                <View style={styles.highlightFootItem}>
                  <Feather name="check-circle" size={15} color="rgba(255,255,255,0.92)" />
                  <AppText variant="caption" style={styles.highlightFootText}>
                    {totalBookings} đơn đã thanh toán
                  </AppText>
                </View>
                <View style={styles.highlightFootItem}>
                  <Feather name="credit-card" size={15} color="rgba(255,255,255,0.92)" />
                  <AppText variant="caption" style={styles.highlightFootText}>
                    Đã nhận tiền
                  </AppText>
                </View>
              </View>
            </View>

            <View style={styles.listHeading}>
              <AppText variant="h3" weight={theme.fontWeights.extrabold}>
                Chi tiết thu nhập
              </AppText>
              <AppText variant="caption" tone="subtext" weight={theme.fontWeights.semibold}>
                {totalBookings} giao dịch
              </AppText>
            </View>

            {bookings.length === 0 ? (
              <Card padding="md">
                <EmptyState
                  icon={<Feather name="credit-card" size={28} color={theme.colors.subtext} />}
                  title="Không có giao dịch"
                  description={`Chưa có khoản thu nào được xác nhận trong ngày ${formatDisplayDate(selectedDate)}.`}
                />
              </Card>
            ) : (
              <View
                style={[
                  styles.revenueList,
                  {
                    borderColor: theme.colors.border,
                    backgroundColor: theme.colors.white,
                    borderRadius: theme.radii.default,
                  },
                ]}
              >
                {bookings.map((item, idx) => {
                  const vehicle =
                    [item.vehicleBrand, item.vehicleModel].filter(Boolean).join(' ').trim() ||
                    'Xe máy cứu hộ';
                  const completedStamp = formatBackendDateTime(item.completedAt);
                  const isBank = item.paymentMethod === 'BANK_TRANSFER';
                  const isLast = idx === bookings.length - 1;

                  return (
                    <View
                      key={item.id}
                      style={[
                        styles.revenueRow,
                        !isLast && {
                          borderBottomWidth: 1,
                          borderBottomColor: theme.colors.border,
                        },
                      ]}
                    >
                      <View style={styles.rowLeft}>
                        <View
                          style={[
                            styles.rowIcon,
                            {
                              backgroundColor: theme.colors.primaryLight,
                              borderRadius: theme.radii.default,
                            },
                          ]}
                        >
                          <Feather
                            name={isBank ? 'credit-card' : 'dollar-sign'}
                            size={18}
                            color={theme.colors.primary}
                          />
                        </View>
                        <View style={styles.flex1}>
                          <AppText variant="bodyMedium" weight={theme.fontWeights.bold}>
                            {vehicle}
                            {item.vehicleLicensePlate ? ` (${item.vehicleLicensePlate})` : ''}
                          </AppText>
                          <AppText variant="caption" tone="subtext">
                            {completedStamp} · {formatPaymentMethodLabel(item.paymentMethod)} ·{' '}
                            {formatShortBookingCode(item.id)}
                          </AppText>
                        </View>
                      </View>

                      <View style={styles.rowRight}>
                        <AppText
                          variant="bodyMedium"
                          weight={theme.fontWeights.extrabold}
                          style={{ color: theme.colors.primaryDark }}
                        >
                          +{formatVnd(item.totalAmount)}
                        </AppText>
                        <Button
                          title="Chi tiết"
                          variant="secondary"
                          size="sm"
                          rightIcon={
                            <Feather name="arrow-right" size={14} color={theme.colors.primaryDark} />
                          }
                          onPress={() =>
                            router.push({
                              pathname: '/provider/bookings/[bookingId]',
                              params: { bookingId: item.id },
                            })
                          }
                        />
                      </View>
                    </View>
                  );
                })}
              </View>
            )}

            <AppText variant="caption" tone="subtext">
              Chỉ thống kê các đơn ở trạng thái đã hoàn thành (COMPLETED) theo thời điểm xác nhận
              nhận tiền và giá trị báo giá được chấp nhận cuối cùng.
            </AppText>
          </>
        )}
      </View>

      {pickerOpen ? (
        <RevenueDatePickerModal
          visible
          selectedDate={selectedDate}
          maxDate={todayIso}
          onSelectDate={(iso) => setSelectedDate(iso)}
          onClose={() => setPickerOpen(false)}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 16,
    paddingBottom: 24,
  },
  pageHead: {
    gap: 4,
  },
  datePickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
    paddingBottom: 14,
    borderBottomWidth: 1,
  },
  dateLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dateControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dateStepBtn: {
    width: 36,
    height: 38,
    borderWidth: 1,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateInputBtn: {
    height: 38,
    paddingHorizontal: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  skeletonCard: {
    gap: 12,
  },
  highlightCard: {
    padding: 20,
    gap: 6,
  },
  highlightLabel: {
    color: 'rgba(255,255,255,0.86)',
    letterSpacing: 0.5,
  },
  highlightAmount: {
    color: '#FFFFFF',
    fontSize: 30,
    lineHeight: 36,
  },
  highlightFoot: {
    marginTop: 10,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.28)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  highlightFootItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  highlightFootText: {
    color: 'rgba(255,255,255,0.94)',
  },
  listHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  revenueList: {
    borderWidth: 1,
    overflow: 'hidden',
  },
  revenueRow: {
    padding: 14,
    gap: 10,
  },
  rowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  rowIcon: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  flex1: {
    flex: 1,
  },
});
