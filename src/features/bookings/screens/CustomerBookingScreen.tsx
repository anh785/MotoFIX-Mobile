import { Feather } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Image, Modal, RefreshControl, StyleSheet, View } from 'react-native';
import { normalizeApiError } from '@/api/errorHandler';
import { Header, Screen } from '@/components/layout';
import { MotoFixMap } from '@/components/map/MotoFixMap';
import {
  AppText,
  Button,
  Card,
  Dialog,
  ErrorState,
  Input,
  LoadingScreen,
  StatusBadge,
  useToast,
} from '@/components/ui';
import {
  BookingFlowHeader,
  BookingTrackingPanel,
  QuoteCard,
  QuoteHistoryModal,
  ReviewBlock,
} from '@/features/bookings/components';
import {
  useAcceptQuoteMutation,
  useBookingDetail,
  useBookingProviderLocation,
  useBookingQuotes,
  useBookingRealtimeSync,
  useBookingRoute,
  useCancelBookingMutation,
  usePublicProviderProfile,
} from '@/features/bookings/hooks/useBookingFlow';
import { useRescueDraftStore } from '@/features/bookings/stores/rescueDraftStore';
import { FlowChatWidget } from '@/features/chat/components/FlowChatWidget';
import { useRealtimeNotifications } from '@/features/notifications/hooks/useRealtimeNotifications';
import { useAppTheme } from '@/theme';
import { BOOKING_STATUS_META, isProviderSelectedStatus, type QuoteResponse } from '@/types/booking';
import {
  canCustomerCancelBooking,
  canTrackProviderLocation,
  canViewBookingRoute,
  findAcceptedQuote,
  findPendingQuote,
} from '@/utils/bookingRules';
import { formatBackendDateTime, formatPaymentMethodLabel, formatVnd } from '@/utils/formatters';
import { BookingSearchingScreen } from './BookingSearchingScreen';

/**
 * Customer Booking Detail Screen (/customer/bookings/[bookingId]).
 * - Renders BookingSearchingScreen while status === 'SEARCHING'.
 * - Handles full post-selection rescue lifecycle: waiting departure, live tracking,
 *   quote approval/revision, payment waiting, completed review, and cancelled rebook.
 */
export function CustomerBookingScreen() {
  const { bookingId, chat } = useLocalSearchParams<{ bookingId: string; chat?: string }>();
  const { theme } = useAppTheme();
  const { showToast } = useToast();
  const router = useRouter();

  const detailQuery = useBookingDetail(bookingId);
  useBookingRealtimeSync(bookingId);

  const booking = detailQuery.data;
  useRealtimeNotifications({ booking });
  const providerProfileQuery = usePublicProviderProfile(booking?.providerId);

  const isQuoteStage =
    booking != null &&
    (booking.status === 'INSPECTING' ||
      booking.status === 'AWAITING_QUOTE_APPROVAL' ||
      booking.status === 'IN_PROGRESS' ||
      booking.status === 'WAITING_PAYMENT' ||
      booking.status === 'COMPLETED' ||
      booking.status === 'CANCELLED');

  const quotesQuery = useBookingQuotes(bookingId, isQuoteStage);
  const quotes = quotesQuery.data ?? [];
  const pendingQuote = findPendingQuote(quotes);
  const acceptedQuote = findAcceptedQuote(quotes);

  const trackLocation = canTrackProviderLocation(booking);
  const viewRoute = canViewBookingRoute(booking, 'CUSTOMER');
  const locationQuery = useBookingProviderLocation(bookingId, trackLocation);
  const routeQuery = useBookingRoute(bookingId, viewRoute);

  const acceptQuote = useAcceptQuoteMutation(bookingId);
  const cancelBooking = useCancelBookingMutation(bookingId);

  const [quoteToAccept, setQuoteToAccept] = useState<QuoteResponse | null>(null);
  const [quoteHistoryOpen, setQuoteHistoryOpen] = useState(false);
  const [completedQuoteOpen, setCompletedQuoteOpen] = useState(false);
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
  const canCancel = canCustomerCancelBooking(booking, quotes);
  const activeTotalAmount = booking.totalAmount ?? acceptedQuote?.totalAmount ?? null;

  const handleConfirmAcceptQuote = async () => {
    if (!quoteToAccept) return;
    try {
      await acceptQuote.mutateAsync(quoteToAccept.id);
      setQuoteToAccept(null);
      showToast('Đã chấp nhận báo giá! Thợ sẽ tiến hành sửa chữa.', 'success');
    } catch (err) {
      setQuoteToAccept(null);
      showToast(normalizeApiError(err).message || 'Không thể chấp nhận báo giá.', 'error');
    }
  };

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

  const handleRebook = () => {
    const store = useRescueDraftStore.getState();
    store.setConfirmedLocation({
      address: booking.address || '',
      latitude: booking.latitude,
      longitude: booking.longitude,
    });
    store.setVehicleFields({
      selectedVehicleId: null,
      vehicleBrand: booking.vehicleBrand || '',
      vehicleModel: booking.vehicleModel || '',
      vehicleLicensePlate: booking.vehicleLicensePlate || '',
    });
    store.setProblemDescription(booking.problemDescription || '');
    router.push('/customer/rescue/details');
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
      overlay={
        <FlowChatWidget
          booking={booking}
          role="CUSTOMER"
          counterpartLabel={providerProfileQuery.data?.businessName ?? undefined}
          initialOpen={chat === '1'}
        />
      }
      scrollProps={{
        refreshControl: (
          <RefreshControl
            refreshing={detailQuery.isFetching && !detailQuery.isLoading}
            onRefresh={() => {
              void detailQuery.refetch();
              if (isQuoteStage) void quotesQuery.refetch();
            }}
            tintColor={theme.colors.primary}
            colors={[theme.colors.primary]}
          />
        ),
      }}
    >
      <View style={styles.container}>
        <BookingFlowHeader
          booking={booking}
          role="CUSTOMER"
          providerProfile={providerProfileQuery.data}
        />

        {booking.providerId && providerProfileQuery.data ? (
          <Card padding="md" style={styles.card}>
            <View style={styles.rowBetween}>
              <AppText variant="label" tone="subtext">
                THỢ ĐƯỢC CHỌN
              </AppText>
              <StatusBadge label={meta.label} tone={meta.tone} dot />
            </View>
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

        {isProviderSelectedStatus(booking.status) ? (
          <Card padding="md" style={styles.card}>
            <AppText variant="h3">Đang chờ thợ xuất phát</AppText>
            <AppText variant="body" tone="subtext">
              Thợ đã nhận đơn và đang chuẩn bị di chuyển tới vị trí của bạn.
            </AppText>
            <View
              style={[
                styles.mapWrap,
                { borderColor: theme.colors.border, borderRadius: theme.radii.default },
              ]}
            >
              <MotoFixMap
                marker={{ latitude: booking.latitude, longitude: booking.longitude }}
                style={styles.map}
              />
            </View>
          </Card>
        ) : null}

        {booking.status === 'PROVIDER_EN_ROUTE' ? (
          <BookingTrackingPanel
            customerCoord={{ latitude: booking.latitude, longitude: booking.longitude }}
            providerLocation={locationQuery.data}
            isLocationStale={locationQuery.isLocationStale}
            locationLoading={locationQuery.isFetching}
            locationError={locationQuery.error}
            onRefreshLocation={() => {
              void locationQuery.refetch();
            }}
            routeData={routeQuery.data}
            routeLoading={routeQuery.isFetching}
            routeError={routeQuery.error}
            cooldownSecondsLeft={routeQuery.cooldownSecondsLeft}
            rateLimitNotice={routeQuery.rateLimitNotice}
            onRefreshRoute={() => {
              void routeQuery.refreshRoute();
            }}
            title="Thợ đang trên đường đến"
          />
        ) : null}

        {booking.status === 'INSPECTING' || booking.status === 'AWAITING_QUOTE_APPROVAL' ? (
          <View style={styles.stack}>
            <Card padding="md" style={styles.card}>
              <AppText variant="h3">Thợ đang kiểm tra xe</AppText>
              <AppText variant="body" tone="subtext">
                {pendingQuote
                  ? 'Thợ đã gửi báo giá chi tiết. Vui lòng kiểm tra và chấp nhận báo giá để bắt đầu sửa chữa.'
                  : 'Đang đợi thợ khám xe và lập báo giá chi tiết.'}
              </AppText>
            </Card>

            {pendingQuote ? (
              <QuoteCard
                quote={pendingQuote}
                footerAction={
                  <Button
                    title={`Chấp nhận báo giá v${pendingQuote.version}`}
                    onPress={() => setQuoteToAccept(pendingQuote)}
                    fullWidth
                  />
                }
              />
            ) : null}

            {quotes.length > 0 ? (
              <Button
                title={`Xem lịch sử báo giá (${quotes.length})`}
                variant="secondary"
                size="sm"
                leftIcon={<Feather name="clock" size={14} color={theme.colors.primaryDark} />}
                onPress={() => setQuoteHistoryOpen(true)}
                fullWidth
              />
            ) : null}
          </View>
        ) : null}

        {booking.status === 'IN_PROGRESS' ? (
          <View style={styles.stack}>
            <Card padding="md" style={styles.card}>
              <AppText variant="h3">Đang tiến hành sửa chữa</AppText>
              <AppText variant="body" tone="subtext">
                {pendingQuote
                  ? 'Thợ vừa gửi bản điều chỉnh báo giá. Vui lòng xem xét và xác nhận.'
                  : 'Thợ đang sửa chữa theo báo giá bạn đã phê duyệt.'}
              </AppText>
            </Card>

            {pendingQuote ? (
              <QuoteCard
                quote={pendingQuote}
                title={`Báo giá điều chỉnh v${pendingQuote.version}`}
                comparedAcceptedQuote={acceptedQuote}
                footerAction={
                  <Button
                    title={`Chấp nhận báo giá v${pendingQuote.version}`}
                    onPress={() => setQuoteToAccept(pendingQuote)}
                    fullWidth
                  />
                }
              />
            ) : null}

            {acceptedQuote ? (
              <QuoteCard quote={acceptedQuote} title={`Báo giá đã duyệt v${acceptedQuote.version}`} />
            ) : null}

            {quotes.length > 0 ? (
              <Button
                title={`Xem lịch sử báo giá (${quotes.length})`}
                variant="secondary"
                size="sm"
                leftIcon={<Feather name="clock" size={14} color={theme.colors.primaryDark} />}
                onPress={() => setQuoteHistoryOpen(true)}
                fullWidth
              />
            ) : null}
          </View>
        ) : null}

        {booking.status === 'WAITING_PAYMENT' ? (
          <View style={styles.stack}>
            <Card padding="md" style={styles.card}>
              <AppText variant="h3">Thợ đã sửa xong – Chờ thanh toán</AppText>
              <View
                style={[
                  styles.paymentBox,
                  {
                    backgroundColor: theme.colors.primaryLight,
                    borderColor: theme.colors.primaryBorder,
                    borderRadius: theme.radii.default,
                  },
                ]}
              >
                <AppText variant="caption" tone="primaryDark">
                  Tổng chi phí cần thanh toán
                </AppText>
                <AppText variant="hero" tone="primary">
                  {formatVnd(activeTotalAmount)}
                </AppText>
              </View>
              <AppText variant="body" tone="subtext">
                Vui lòng thanh toán trực tiếp cho thợ bằng Tiền mặt hoặc Chuyển khoản và đợi thợ xác nhận đã nhận tiền để hoàn tất đơn.
              </AppText>
            </Card>

            {acceptedQuote ? <QuoteCard quote={acceptedQuote} /> : null}
            {quotes.length > 0 ? (
              <Button
                title={`Xem lịch sử báo giá (${quotes.length})`}
                variant="secondary"
                size="sm"
                leftIcon={<Feather name="clock" size={14} color={theme.colors.primaryDark} />}
                onPress={() => setQuoteHistoryOpen(true)}
                fullWidth
              />
            ) : null}
          </View>
        ) : null}

        {booking.status === 'COMPLETED' ? (
          <View style={styles.stack}>
            <Card padding="md" style={styles.doneStateCard}>
              <View
                style={[
                  styles.doneCircle,
                  { backgroundColor: theme.colors.successLight },
                ]}
              >
                <Feather name="check-circle" size={34} color={theme.colors.success} />
              </View>
              <AppText variant="h2" tone="success" align="center">
                Đã hoàn thành sửa chữa
              </AppText>
              <AppText variant="caption" tone="subtext" align="center">
                Đơn đã hoàn tất thanh toán. Cảm ơn bạn đã sử dụng dịch vụ MotoFix.
              </AppText>

              <View
                style={[
                  styles.doneSummaryBox,
                  {
                    backgroundColor: theme.colors.successLight,
                    borderColor: theme.colors.successBorder,
                    borderRadius: theme.radii.default,
                  },
                ]}
              >
                <View style={styles.rowBetween}>
                  <AppText variant="body" tone="subtext">
                    Tổng thanh toán
                  </AppText>
                  <AppText variant="h3" tone="success">
                    {formatVnd(activeTotalAmount)}
                  </AppText>
                </View>
                <View style={styles.rowBetween}>
                  <AppText variant="body" tone="subtext">
                    Phương thức
                  </AppText>
                  <AppText variant="bodyMedium" weight={theme.fontWeights.semibold}>
                    {formatPaymentMethodLabel(booking.paymentMethod)}
                  </AppText>
                </View>
                <View style={styles.rowBetween}>
                  <AppText variant="body" tone="subtext">
                    Thời điểm hoàn tất
                  </AppText>
                  <AppText variant="caption" tone="subtext">
                    {formatBackendDateTime(booking.completedAt ?? booking.updatedAt)}
                  </AppText>
                </View>
              </View>

              {acceptedQuote ? (
                <Button
                  title="Xem chi tiết báo giá"
                  variant="secondary"
                  size="sm"
                  onPress={() => setCompletedQuoteOpen(true)}
                  fullWidth
                />
              ) : null}
            </Card>

            <ReviewBlock booking={booking} />

            {quotes.length > 0 ? (
              <Button
                title={`Xem lịch sử báo giá (${quotes.length})`}
                variant="secondary"
                size="sm"
                leftIcon={<Feather name="clock" size={14} color={theme.colors.primaryDark} />}
                onPress={() => setQuoteHistoryOpen(true)}
                fullWidth
              />
            ) : null}

            <Button
              title="Tạo yêu cầu mới"
              onPress={() => router.replace('/customer/rescue')}
              fullWidth
            />
          </View>
        ) : null}

        {booking.status === 'CANCELLED' ? (
          <View style={styles.stack}>
            <View
              style={[
                styles.quietBox,
                {
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.white,
                  borderRadius: theme.radii.md,
                },
              ]}
            >
              <Feather name="x-circle" size={32} color={theme.colors.error} />
              <AppText variant="h3" tone="error" align="center">
                Đơn cứu hộ này đã được hủy
              </AppText>
              <AppText variant="body" tone="subtext" align="center">
                Yêu cầu cứu hộ đã kết thúc. Bạn có thể đặt lại đơn mới với thông tin vị trí và phương tiện của đơn này.
              </AppText>
              <Button title="Đặt lại đơn" onPress={handleRebook} fullWidth />
            </View>
            {quotes.length > 0 ? (
              <Button
                title={`Xem lịch sử báo giá (${quotes.length})`}
                variant="secondary"
                size="sm"
                leftIcon={<Feather name="clock" size={14} color={theme.colors.primaryDark} />}
                onPress={() => setQuoteHistoryOpen(true)}
                fullWidth
              />
            ) : null}
            {acceptedQuote ? <QuoteCard quote={acceptedQuote} /> : null}
          </View>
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
        visible={completedQuoteOpen && Boolean(acceptedQuote)}
        transparent
        animationType="slide"
        onRequestClose={() => setCompletedQuoteOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.colors.surface, borderRadius: theme.radii.lg },
            ]}
          >
            <AppText variant="h3">Chi tiết báo giá</AppText>
            {acceptedQuote ? <QuoteCard quote={acceptedQuote} /> : null}
            <Button
              title="Đóng"
              variant="secondary"
              onPress={() => setCompletedQuoteOpen(false)}
              fullWidth
            />
          </View>
        </View>
      </Modal>

      <QuoteHistoryModal
        visible={quoteHistoryOpen}
        quotes={quotes}
        onClose={() => setQuoteHistoryOpen(false)}
      />

      <Dialog
        visible={Boolean(quoteToAccept)}
        title={`Chấp nhận báo giá v${quoteToAccept?.version ?? ''}?`}
        description={`Tổng chi phí dự kiến: ${formatVnd(quoteToAccept?.totalAmount)}. Sau khi xác nhận, thợ sẽ tiến hành sửa chữa theo các hạng mục đã báo.`}
        confirmLabel="Xác nhận chấp nhận"
        cancelLabel="Xem lại"
        loading={acceptQuote.isPending}
        onConfirm={() => {
          void handleConfirmAcceptQuote();
        }}
        onClose={() => setQuoteToAccept(null)}
      />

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
    paddingBottom: 92,
  },
  doneStateCard: {
    alignItems: 'center',
    gap: 10,
  },
  doneCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneSummaryBox: {
    width: '100%',
    borderWidth: 1,
    padding: 12,
    gap: 8,
  },
  quietBox: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    padding: 16,
    alignItems: 'center',
    gap: 10,
  },
  stack: {
    gap: 12,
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
  mapWrap: {
    borderWidth: 1,
    overflow: 'hidden',
  },
  map: {
    height: 220,
  },
  paymentBox: {
    borderWidth: 1,
    padding: 12,
    alignItems: 'center',
    gap: 4,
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
