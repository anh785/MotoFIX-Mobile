import { Feather } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Image, KeyboardAvoidingView, Modal, Platform, RefreshControl, StyleSheet, View } from 'react-native';
import { normalizeApiError } from '@/api/errorHandler';
import { Header, Screen } from '@/components/layout';
import { MotoFixMap } from '@/components/map/MotoFixMap';
import { shareRescueLocation } from '@/features/bookings/utils/navigationLinks';
import {
  AppText,
  BookingFlowSkeleton,
  Button,
  Card,
  Dialog,
  ErrorState,
  Input,
  Skeleton,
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
import { isProviderSelectedStatus, type QuoteResponse } from '@/types/booking';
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
 * Mirrors MotoFIX-Frontend CustomerBookingPage & CustomerBookingDetailPage:
 * - Immediate Header + Skeleton while loading (no full-screen splash).
 * - Selected provider is inside BookingFlowHeader "Chi tiết yêu cầu" dialog (no duplicate card).
 * - Unified .flowPanel layout for Steps 2–5, COMPLETED, and CANCELLED.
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

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/customer/bookings');
    }
  };

  const customerHeader = (
    <Header
      title="Chi tiết đơn cứu hộ"
      subtitle="MotoFix · Khách hàng"
      showBack
      onBack={handleBack}
      rightSlot={
        <Image
          source={require('../../../../assets/images/logo-mark.png')}
          style={styles.headerBrandMark}
          resizeMode="contain"
          accessibilityLabel="MotoFix"
        />
      }
    />
  );

  if (detailQuery.isLoading) {
    return (
      <Screen header={customerHeader}>
        <BookingFlowSkeleton />
      </Screen>
    );
  }

  if (detailQuery.isError || !booking) {
    return (
      <Screen header={customerHeader}>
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
      header={customerHeader}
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

        <Card padding="md" style={styles.flowPanel}>
          {booking.status !== 'COMPLETED' && booking.status !== 'CANCELLED' ? (
            <View style={{ alignItems: 'flex-end', marginBottom: 8 }}>
              <Button
                title="Chia sẻ vị trí"
                variant="secondary"
                size="sm"
                leftIcon={<Feather name="share-2" size={14} color={theme.colors.primaryDark} />}
                onPress={() => {
                  void shareRescueLocation({
                    address: booking.address,
                    latitude: booking.latitude,
                    longitude: booking.longitude,
                  });
                }}
              />
            </View>
          ) : null}

          {isProviderSelectedStatus(booking.status) ? (
            <View style={styles.stack}>
              <View style={styles.panelHeading}>
                <AppText variant="h2" weight={theme.fontWeights.extrabold}>
                  Đang chờ thợ xuất phát
                </AppText>
                <AppText variant="body" tone="subtext">
                  Bạn đã chọn thợ thành công. Thợ đang chuẩn bị di chuyển tới điểm cứu hộ của bạn.
                </AppText>
              </View>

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

              <View
                style={[
                  styles.infoBanner,
                  {
                    backgroundColor: theme.colors.primaryLight,
                    borderColor: theme.colors.primaryBorder,
                    borderRadius: theme.radii.default,
                  },
                ]}
              >
                <Feather name="clock" size={16} color={theme.colors.primaryDark} />
                <AppText variant="caption" style={[styles.flex1, { color: theme.colors.primaryDark }]}>
                  Vị trí thợ và tuyến đường trực tiếp sẽ tự động hiển thị ngay khi thợ xác nhận bắt đầu di chuyển.
                </AppText>
              </View>
            </View>
          ) : null}

          {booking.status === 'PROVIDER_EN_ROUTE' ? (
            <View style={styles.stack}>
              <View style={styles.panelHeading}>
                <AppText variant="h2" weight={theme.fontWeights.extrabold}>
                  Thợ đang trên đường đến
                </AppText>
                <AppText variant="body" tone="subtext">
                  Theo dõi vị trí thực tế của thợ và lộ trình dự kiến đến điểm cứu hộ.
                </AppText>
              </View>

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
                title="Theo dõi trực tiếp"
              />
            </View>
          ) : null}

          {booking.status === 'INSPECTING' || booking.status === 'AWAITING_QUOTE_APPROVAL' ? (
            <View style={styles.stack}>
              <View style={styles.panelHeading}>
                <AppText variant="h2" weight={theme.fontWeights.extrabold}>
                  Thợ đang kiểm tra xe
                </AppText>
                <AppText variant="body" tone="subtext">
                  Sau khi kiểm tra, thợ sẽ gửi chẩn đoán và báo giá chính thức để bạn duyệt.
                </AppText>
              </View>

              {quotesQuery.isLoading ? (
                <Skeleton height={180} />
              ) : quotesQuery.isError ? (
                <ErrorState
                  title="Không thể tải báo giá"
                  description={normalizeApiError(quotesQuery.error).message}
                  onRetry={() => {
                    void quotesQuery.refetch();
                  }}
                />
              ) : pendingQuote ? (
                <QuoteCard
                  quote={pendingQuote}
                  footerAction={
                    <Button
                      title={`Chấp nhận báo giá v${pendingQuote.version}`}
                      leftIcon={<Feather name="check" size={16} color={theme.colors.white} />}
                      loading={acceptQuote.isPending}
                      onPress={() => setQuoteToAccept(pendingQuote)}
                      fullWidth
                    />
                  }
                />
              ) : (
                <View
                  style={[
                    styles.quietBox,
                    {
                      borderColor: theme.colors.border,
                      backgroundColor: theme.colors.gray,
                      borderRadius: theme.radii.default,
                    },
                  ]}
                >
                  <Feather name="clock" size={30} color={theme.colors.primary} />
                  <AppText variant="h3" align="center">
                    Đang đợi thợ khám xe
                  </AppText>
                  <AppText variant="body" tone="subtext" align="center">
                    Báo giá chi tiết từng hạng mục sẽ tự động xuất hiện tại đây ngay khi thợ gửi.
                  </AppText>
                </View>
              )}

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
              <View style={styles.panelHeading}>
                <AppText variant="h2" weight={theme.fontWeights.extrabold}>
                  Đang tiến hành sửa chữa
                </AppText>
                <AppText variant="body" tone="subtext">
                  Theo dõi báo giá đang áp dụng và các điều chỉnh phát sinh (nếu có).
                </AppText>
              </View>

              {quotesQuery.isLoading ? (
                <Skeleton height={180} />
              ) : quotesQuery.isError ? (
                <ErrorState
                  title="Không thể tải thông tin báo giá"
                  description={normalizeApiError(quotesQuery.error).message}
                  onRetry={() => {
                    void quotesQuery.refetch();
                  }}
                />
              ) : (
                <>
                  {pendingQuote ? (
                    <>
                      <View
                        style={[
                          styles.attentionBanner,
                          {
                            backgroundColor: theme.colors.warningLight,
                            borderColor: theme.colors.warningBorder,
                            borderRadius: theme.radii.default,
                          },
                        ]}
                      >
                        <Feather name="info" size={16} color={theme.colors.warningText} />
                        <AppText
                          variant="caption"
                          style={[styles.flex1, { color: theme.colors.warningText }]}
                        >
                          Thợ vừa gửi báo giá điều chỉnh{' '}
                          <AppText
                            variant="caption"
                            weight={theme.fontWeights.bold}
                            style={{ color: theme.colors.warningText }}
                          >
                            v{pendingQuote.version}
                          </AppText>
                          . Bản đã duyệt v{acceptedQuote?.version ?? 1} vẫn có hiệu lực cho đến khi
                          bạn chấp nhận bản mới (hoặc hủy đơn nếu không đồng ý phát sinh).
                        </AppText>
                      </View>

                      <QuoteCard
                        quote={pendingQuote}
                        comparedAcceptedQuote={acceptedQuote}
                        footerAction={
                          <Button
                            title={`Chấp nhận báo giá v${pendingQuote.version}`}
                            leftIcon={<Feather name="check" size={16} color={theme.colors.white} />}
                            loading={acceptQuote.isPending}
                            onPress={() => setQuoteToAccept(pendingQuote)}
                            fullWidth
                          />
                        }
                      />
                    </>
                  ) : null}

                  {acceptedQuote ? (
                    <>
                      {pendingQuote ? (
                        <AppText variant="bodyMedium" weight={theme.fontWeights.bold}>
                          Báo giá đang áp dụng hiện tại
                        </AppText>
                      ) : null}
                      <QuoteCard quote={acceptedQuote} />
                    </>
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
                </>
              )}
            </View>
          ) : null}

          {booking.status === 'WAITING_PAYMENT' ? (
            <View style={styles.stack}>
              <View style={styles.panelHeading}>
                <AppText variant="h2" weight={theme.fontWeights.extrabold}>
                  Thợ đã sửa xong – Chờ thanh toán
                </AppText>
                <AppText variant="body" tone="subtext">
                  Vui lòng kiểm tra xe và thanh toán trực tiếp cho thợ theo báo giá đã duyệt.
                </AppText>
              </View>

              {acceptedQuote && acceptedQuote.items.length > 0 ? (
                <View
                  style={[
                    styles.paidItemsBox,
                    {
                      borderTopColor: theme.colors.border,
                      borderBottomColor: theme.colors.border,
                    },
                  ]}
                >
                  {acceptedQuote.items.map((item, idx) => (
                    <View
                      key={item.id || `${item.name}_${idx}`}
                      style={[
                        styles.paidItemRow,
                        idx < acceptedQuote.items.length - 1 && {
                          borderBottomWidth: 1,
                          borderBottomColor: theme.colors.borderSubtle,
                        },
                      ]}
                    >
                      <Feather name="check-circle" size={16} color={theme.colors.success} />
                      <AppText variant="body" style={styles.flex1}>
                        {item.name} (SL {item.quantity})
                      </AppText>
                      <AppText variant="bodyMedium" weight={theme.fontWeights.bold}>
                        {formatVnd(item.amount)}
                      </AppText>
                    </View>
                  ))}
                </View>
              ) : null}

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
                <AppText
                  variant="caption"
                  weight={theme.fontWeights.bold}
                  style={{ color: theme.colors.primaryDark }}
                >
                  SỐ TIỀN CẦN THANH TOÁN
                </AppText>
                <AppText
                  variant="hero"
                  weight={theme.fontWeights.extrabold}
                  style={{ color: theme.colors.primaryDark }}
                >
                  {activeTotalAmount != null ? formatVnd(activeTotalAmount) : '—'}
                </AppText>
                <AppText variant="caption" tone="subtext">
                  Tiền mặt hoặc chuyển khoản trực tiếp cho thợ sửa xe. Đang chờ thợ xác nhận đã nhận tiền để hoàn tất đơn.
                </AppText>
              </View>

              {quotesQuery.isLoading ? (
                <Skeleton height={120} />
              ) : quotes.length > 0 ? (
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
            <View style={styles.doneStateWrap}>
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
                title="Về trang chủ"
                onPress={() => router.replace('/customer')}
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
                    backgroundColor: theme.colors.gray,
                    borderRadius: theme.radii.default,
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
                <Button
                  title="Về trang chủ"
                  variant="secondary"
                  onPress={() => router.replace('/customer')}
                  fullWidth
                />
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
            <View style={[styles.cancelZone, { borderTopColor: theme.colors.border }]}>
              <AppText variant="caption" tone="subtext">
                {booking.status === 'IN_PROGRESS'
                  ? 'Bạn có quyền hủy đơn khi đang thương lượng báo giá phát sinh chờ duyệt.'
                  : 'Bạn có thể hủy yêu cầu nếu không còn nhu cầu cứu hộ.'}
              </AppText>
              <Button
                title="Hủy đơn cứu hộ"
                variant="danger"
                onPress={() => setCancelOpen(true)}
                fullWidth
              />
            </View>
          ) : null}
        </Card>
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
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalBackdrop}
        >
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
              returnKeyType="done"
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
        </KeyboardAvoidingView>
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
    paddingBottom: 112,
  },
  flowPanel: {
    gap: 16,
  },
  panelHeading: {
    gap: 4,
  },
  infoBanner: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  attentionBanner: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  doneStateWrap: {
    alignItems: 'center',
    gap: 12,
    width: '100%',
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
    padding: 20,
    alignItems: 'center',
    gap: 10,
  },
  paidItemsBox: {
    borderTopWidth: 1,
    borderBottomWidth: 1,
  },
  paidItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 2,
  },
  cancelZone: {
    borderTopWidth: 1,
    paddingTop: 12,
    gap: 8,
  },
  stack: {
    gap: 12,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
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
    padding: 14,
    gap: 6,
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
