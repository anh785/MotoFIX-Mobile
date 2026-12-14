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
import { useAppTheme } from '@/theme';
import {
  formatDateTimeShort,
  formatDisplayDate,
  formatLocalDateIso,
  formatPaymentMethodLabel,
  formatShortBookingCode,
  formatVnd,
} from '@/utils/formatters';
import { useProviderRevenue } from '../hooks/useProviderData';

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + deltaDays);
  return formatLocalDateIso(dt);
}

export function ProviderRevenueScreen() {
  const { theme } = useAppTheme();
  const router = useRouter();
  const todayIso = formatLocalDateIso();
  const [selectedDate, setSelectedDate] = useState(todayIso);

  const revenueQuery = useProviderRevenue(selectedDate);
  const revenue = revenueQuery.data;
  const bookings = revenue?.bookings ?? [];
  const isToday = selectedDate >= todayIso;

  return (
    <Screen
      edges={['top', 'left', 'right']}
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
          <AppText variant="h1">Doanh thu</AppText>
          <AppText variant="body" tone="subtext">
            Theo dõi tổng thu nhập và chi tiết các đơn đã thanh toán theo ngày.
          </AppText>
        </View>

        <Card padding="sm" style={styles.dateBar}>
          <Pressable
            onPress={() => setSelectedDate((prev) => shiftIsoDate(prev, -1))}
            style={styles.dateNavBtn}
            accessibilityLabel="Ngày trước"
          >
            <Feather name="chevron-left" size={20} color={theme.colors.text} />
          </Pressable>

          <View style={styles.dateCenter}>
            <Feather name="calendar" size={16} color={theme.colors.primary} />
            <AppText variant="bodyMedium" weight={theme.fontWeights.bold}>
              {formatDisplayDate(selectedDate)}
            </AppText>
          </View>

          <Pressable
            disabled={isToday}
            onPress={() =>
              setSelectedDate((prev) => {
                const next = shiftIsoDate(prev, 1);
                return next > todayIso ? todayIso : next;
              })
            }
            style={[styles.dateNavBtn, isToday && { opacity: 0.35 }]}
            accessibilityLabel="Ngày sau"
          >
            <Feather name="chevron-right" size={20} color={theme.colors.text} />
          </Pressable>
        </Card>

        {revenueQuery.isLoading ? (
          <Card padding="md">
            <LoadingIndicator message="Đang tải dữ liệu doanh thu..." />
          </Card>
        ) : revenueQuery.isError ? (
          <Card padding="md">
            <ErrorState
              title="Không thể tải doanh thu"
              description={normalizeApiError(revenueQuery.error).message}
              onRetry={() => {
                void revenueQuery.refetch();
              }}
            />
          </Card>
        ) : (
          <>
            <Card
              padding="md"
              style={[
                styles.summaryCard,
                {
                  backgroundColor: theme.colors.primaryLight,
                  borderColor: theme.colors.primaryBorder,
                },
              ]}
            >
              <AppText variant="label" tone="primaryDark">
                TỔNG THU NGÀY {formatDisplayDate(selectedDate)}
              </AppText>
              <AppText variant="hero" tone="primary">
                {formatVnd(revenue?.totalRevenue ?? 0)}
              </AppText>
              <View style={styles.summaryFooter}>
                <StatusBadge
                  label={`${revenue?.totalBookings ?? 0} đơn đã thanh toán`}
                  tone="success"
                  dot
                />
                <AppText variant="caption" tone="success" weight={theme.fontWeights.semibold}>
                  Đã nhận tiền
                </AppText>
              </View>
            </Card>

            <View style={styles.sectionHeader}>
              <AppText variant="h3">Chi tiết thu nhập</AppText>
              <AppText variant="caption" tone="subtext">
                {revenue?.totalBookings ?? 0} giao dịch
              </AppText>
            </View>

            {bookings.length === 0 ? (
              <Card padding="md">
                <EmptyState
                  icon={<Feather name="credit-card" size={28} color={theme.colors.subtext} />}
                  title="Chưa có giao dịch trong ngày này"
                  description="Các đơn cứu hộ đã xác nhận thanh toán trong ngày sẽ hiển thị tại đây."
                />
              </Card>
            ) : (
              bookings.map((item) => {
                const vehicle =
                  [item.vehicleBrand, item.vehicleModel, item.vehicleLicensePlate]
                    .filter(Boolean)
                    .join(' · ') || 'Xe máy cứu hộ';
                const isBank = item.paymentMethod === 'BANK_TRANSFER';

                return (
                  <Card key={item.id} padding="md" style={styles.txCard}>
                    <View style={styles.txRow}>
                      <View
                        style={[
                          styles.txIcon,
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
                        </AppText>
                        <AppText variant="caption" tone="subtext">
                          {formatDateTimeShort(item.completedAt)} ·{' '}
                          {formatPaymentMethodLabel(item.paymentMethod)} ·{' '}
                          {formatShortBookingCode(item.id)}
                        </AppText>
                      </View>
                      <AppText variant="bodyMedium" weight={theme.fontWeights.extrabold} tone="success">
                        +{formatVnd(item.totalAmount)}
                      </AppText>
                    </View>
                    <Button
                      title="Chi tiết"
                      variant="secondary"
                      size="sm"
                      onPress={() =>
                        router.push({
                          pathname: '/provider/bookings/[bookingId]',
                          params: { bookingId: item.id },
                        })
                      }
                    />
                  </Card>
                );
              })
            )}
          </>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
    paddingBottom: 20,
  },
  pageHead: {
    gap: 4,
  },
  dateBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dateNavBtn: {
    padding: 8,
  },
  dateCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  summaryCard: {
    borderWidth: 1,
    gap: 6,
  },
  summaryFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  txCard: {
    gap: 10,
  },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  txIcon: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  flex1: {
    flex: 1,
  },
});
