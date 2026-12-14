import { Feather } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Image, Modal, RefreshControl, StyleSheet, View } from 'react-native';
import { normalizeApiError } from '@/api/errorHandler';
import { Header, Screen } from '@/components/layout';
import {
  AppText,
  Button,
  Card,
  Divider,
  ErrorState,
  Input,
  LoadingScreen,
  StatusBadge,
  useToast,
} from '@/components/ui';
import {
  useBookingDetail,
  useBookingRealtimeSync,
  useCancelBookingMutation,
  usePublicProviderProfile,
} from '@/features/bookings/hooks/useBookingFlow';
import { useAppTheme } from '@/theme';
import { BOOKING_STATUS_META, getBookingFlowStepIndex } from '@/types/booking';
import { canCustomerCancelBooking } from '@/utils/bookingRules';
import {
  formatBackendDateTime,
  formatVnd,
} from '@/utils/formatters';
import { BookingSearchingScreen } from './BookingSearchingScreen';

const FLOW_STEPS = ['Tìm thợ', 'Thợ đến', 'Khám xe', 'Sửa xe', 'Thanh toán'] as const;

/**
 * Customer Booking Detail Screen (/customer/bookings/[bookingId]).
 * - Renders BookingSearchingScreen while status === 'SEARCHING'.
 * - After provider selection or terminal state (COMPLETED / CANCELLED), shows
 *   accurate booking status, selected provider info, and allowed cancel action.
 *   (Chat, live tracking, repair quotes, payment, and reviews belong to later phases.)
 */
export function CustomerBookingScreen() {
  const { bookingId } = useLocalSearchParams<{ bookingId: string }>();
  const { theme } = useAppTheme();
  const { showToast } = useToast();
  const router = useRouter();

  const detailQuery = useBookingDetail(bookingId);
  useBookingRealtimeSync(bookingId);

  const booking = detailQuery.data;
  const providerProfileQuery = usePublicProviderProfile(booking?.providerId);
  const cancelBooking = useCancelBookingMutation(bookingId);

  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  if (detailQuery.isLoading) {
    return <LoadingScreen message="Đang tải thông tin yêu cầu cứu hộ..." />;
  }

  if (detailQuery.isError || !booking) {
    return (
      <Screen header={<Header title="Chi tiết đơn cứu hộ" showBack />}>
        <ErrorState
          title="Không thể tải thông tin đơn cứu hộ"
          description={
            detailQuery.isError
              ? normalizeApiError(detailQuery.error).message
              : 'Không tìm thấy đơn cứu hộ.'
          }
          onRetry={() => {
            void detailQuery.refetch();
          }}
        />
      </Screen>
    );
  }

  if (booking.status === 'SEARCHING') {
    return (
      <BookingSearchingScreen
        booking={booking}
        onRefetchBooking={() => detailQuery.refetch()}
      />
    );
  }

  const meta = BOOKING_STATUS_META[booking.status] ?? {
    label: booking.status,
    tone: 'neutral' as const,
  };
  const stepIndex = getBookingFlowStepIndex(booking.status);
  const isTerminal = booking.status === 'COMPLETED' || booking.status === 'CANCELLED';
  const canCancel = canCustomerCancelBooking(booking, []);
  const vehicleText = [
    booking.vehicleBrand,
    booking.vehicleModel,
    booking.vehicleLicensePlate,
  ]
    .filter(Boolean)
    .join(' · ');

  const handleConfirmCancel = async () => {
    try {
      await cancelBooking.mutateAsync(cancelReason);
      setCancelOpen(false);
      showToast('Đã hủy đơn cứu hộ.', 'success');
      void detailQuery.refetch();
    } catch (err) {
      const apiErr = normalizeApiError(err);
      setCancelOpen(false);
      showToast(apiErr.message || 'Không thể hủy đơn lúc này.', 'error');
    }
  };

  return (
    <Screen
      header={
        <Header
          title="Chi tiết đơn cứu hộ"
          subtitle="MotoFix · Khách hàng"
          showBack
          onBack={() => router.replace('/customer/bookings')}
          rightSlot={
            <Image
              source={require('../../../../assets/images/logo-mark.png')}
              style={styles.headerBrandMark}
              resizeMode="contain"
              accessibilityLabel="MotoFix"
            />
          }
        />
      }
      scrollProps={{
        refreshControl: (
          <RefreshControl
            refreshing={detailQuery.isFetching && !detailQuery.isLoading}
            onRefresh={() => {
              void detailQuery.refetch();
            }}
            tintColor={theme.colors.primary}
            colors={[theme.colors.primary]}
          />
        ),
      }}
    >
      <View style={styles.container}>
        {!isTerminal ? (
          <View
            style={[
              styles.flowStepBar,
              {
                backgroundColor: theme.colors.white,
                borderColor: theme.colors.border,
                borderRadius: theme.radii.default,
              },
            ]}
          >
            {FLOW_STEPS.map((label, idx) => {
              const active = idx <= stepIndex;
              const isCurrent = idx === stepIndex;
              return (
                <View key={label} style={styles.stepItem}>
                  <View
                    style={[
                      styles.stepNode,
                      {
                        backgroundColor: active ? theme.colors.primary : theme.colors.gray,
                        borderColor: active ? theme.colors.primary : theme.colors.border,
                      },
                    ]}
                  >
                    <AppText
                      variant="caption"
                      weight={theme.fontWeights.extrabold}
                      style={{
                        color: active ? theme.colors.white : theme.colors.subtext,
                        fontSize: 11,
                      }}
                    >
                      {idx + 1}
                    </AppText>
                  </View>
                  <AppText
                    variant="caption"
                    weight={isCurrent ? theme.fontWeights.extrabold : theme.fontWeights.semibold}
                    style={{
                      color: isCurrent ? theme.colors.primaryDark : theme.colors.subtext,
                      fontSize: 11,
                    }}
                    numberOfLines={1}
                  >
                    {label}
                  </AppText>
                </View>
              );
            })}
          </View>
        ) : null}

        <Card padding="md" style={styles.card}>
          <View style={styles.rowBetween}>
            <StatusBadge label={meta.label} tone={meta.tone} dot />
            <AppText variant="caption" tone="subtext">
              {formatBackendDateTime(booking.createdAt)}
            </AppText>
          </View>

          <AppText variant="bodyMedium" weight={theme.fontWeights.semibold}>
            {booking.problemDescription}
          </AppText>

          {booking.address ? (
            <View style={styles.metaRow}>
              <Feather name="map-pin" size={15} color={theme.colors.primary} />
              <AppText variant="caption" tone="subtext" style={styles.flex1}>
                {booking.address}
              </AppText>
            </View>
          ) : null}

          {vehicleText ? (
            <View style={styles.metaRow}>
              <Feather name="truck" size={15} color={theme.colors.subtext} />
              <AppText variant="caption" tone="subtext" style={styles.flex1}>
                {vehicleText}
              </AppText>
            </View>
          ) : null}

          {booking.totalAmount != null ? (
            <>
              <Divider />
              <View style={styles.rowBetween}>
                <AppText variant="body" tone="subtext">
                  Tổng chi phí
                </AppText>
                <AppText variant="h3" tone="primary">
                  {formatVnd(booking.totalAmount)}
                </AppText>
              </View>
            </>
          ) : null}
        </Card>

        {booking.providerId && providerProfileQuery.data ? (
          <Card padding="md" style={styles.card}>
            <AppText variant="label" tone="subtext">
              THỢ ĐƯỢC CHỌN
            </AppText>
            <AppText variant="h3">
              {providerProfileQuery.data.businessName || 'Cơ sở sửa xe MotoFix'}
            </AppText>
            {providerProfileQuery.data.address ? (
              <View style={styles.metaRow}>
                <Feather name="map-pin" size={14} color={theme.colors.subtext} />
                <AppText variant="caption" tone="subtext" style={styles.flex1}>
                  {providerProfileQuery.data.address}
                </AppText>
              </View>
            ) : null}
            <AppText variant="caption" tone="subtext">
              {providerProfileQuery.data.ratingCount > 0 &&
              providerProfileQuery.data.ratingAvg != null
                ? `★ ${providerProfileQuery.data.ratingAvg.toFixed(1)} (${providerProfileQuery.data.ratingCount} đánh giá)`
                : 'Chưa có đánh giá'}
            </AppText>
          </Card>
        ) : null}

        {booking.media && booking.media.length > 0 ? (
          <Card padding="md" style={styles.card}>
            <AppText variant="label" tone="subtext">
              HÌNH ẢNH / VIDEO ĐÍNH KÈM ({booking.media.length})
            </AppText>
            <View style={styles.mediaRow}>
              {booking.media.map((m, idx) => (
                <Image
                  key={`${m.url}_${idx}`}
                  source={{ uri: m.url }}
                  style={[styles.mediaThumb, { borderRadius: theme.radii.default }]}
                />
              ))}
            </View>
          </Card>
        ) : null}

        {canCancel ? (
          <Button
            title="Hủy đơn cứu hộ"
            variant="danger"
            onPress={() => setCancelOpen(true)}
            fullWidth
          />
        ) : null}

        <Button
          title="Về danh sách đơn của tôi"
          variant="secondary"
          onPress={() => router.replace('/customer/bookings')}
          fullWidth
        />
      </View>

      <Modal
        visible={cancelOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setCancelOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.colors.surface, borderRadius: theme.radii.lg },
            ]}
          >
            <AppText variant="h3">Hủy đơn cứu hộ?</AppText>
            <AppText variant="body" tone="subtext">
              Bạn có chắc chắn muốn hủy đơn cứu hộ này không?
            </AppText>
            <Input
              label="Lý do hủy (tùy chọn)"
              placeholder="Nhập lý do hủy đơn..."
              value={cancelReason}
              onChangeText={setCancelReason}
              maxLength={300}
            />
            <View style={styles.modalActions}>
              <Button
                title="Giữ lại"
                variant="secondary"
                onPress={() => setCancelOpen(false)}
                style={styles.flex1}
              />
              <Button
                title="Xác nhận hủy"
                variant="danger"
                loading={cancelBooking.isPending}
                onPress={() => {
                  void handleConfirmCancel();
                }}
                style={styles.flex1}
              />
            </View>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerBrandMark: {
    width: 32,
    height: 32,
  },
  container: {
    gap: 14,
    paddingBottom: 24,
  },
  flowStepBar: {
    flexDirection: 'row',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderWidth: 1,
  },
  stepItem: {
    flex: 1,
    gap: 4,
    alignItems: 'center',
  },
  stepNode: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    gap: 10,
  },
  rowBetween: {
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
  mediaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  mediaThumb: {
    width: 76,
    height: 76,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    padding: 16,
    gap: 12,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
  },
  flex1: {
    flex: 1,
  },
});
