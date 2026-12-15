import { Feather } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Image, Modal, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { normalizeApiError } from '@/api/errorHandler';
import { Header, Screen } from '@/components/layout';
import {
  AppText,
  Button,
  Card,
  Dialog,
  ErrorState,
  Input,
  LoadingScreen,
  useToast,
} from '@/components/ui';
import {
  BookingFlowHeader,
  BookingTrackingPanel,
  QuoteCard,
  QuoteEditorForm,
  QuoteHistoryModal,
} from '@/features/bookings/components';
import {
  useBookingDetail,
  useBookingProviderLocation,
  useBookingQuotes,
  useBookingRealtimeSync,
  useBookingRoute,
  useCancelBookingMutation,
  useCompleteRepairMutation,
  useConfirmPaymentMutation,
  useCreateQuoteMutation,
  useMarkArrivedMutation,
  useMarkEnRouteMutation,
  useReviseQuoteMutation,
  useRollbackQuoteMutation,
} from '@/features/bookings/hooks/useBookingFlow';
import { FlowChatWidget } from '@/features/chat/components/FlowChatWidget';
import { useAppTheme } from '@/theme';
import { isProviderSelectedStatus, type PaymentMethod } from '@/types/booking';
import {
  canProviderCancelBooking,
  canProviderCompleteBooking,
  canProviderRollbackQuote,
  canTrackProviderLocation,
  canViewBookingRoute,
  findAcceptedQuote,
  findPendingQuote,
} from '@/utils/bookingRules';
import { formatBackendDateTime, formatPaymentMethodLabel, formatVnd } from '@/utils/formatters';

export function ProviderJobDetailScreen() {
  const { bookingId, chat } = useLocalSearchParams<{ bookingId: string; chat?: string }>();
  const { theme } = useAppTheme();
  const { showToast } = useToast();
  const router = useRouter();

  const detailQuery = useBookingDetail(bookingId);
  useBookingRealtimeSync(bookingId);
  const booking = detailQuery.data;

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
  const viewRoute = canViewBookingRoute(booking, 'PROVIDER');
  const locationQuery = useBookingProviderLocation(bookingId, trackLocation);
  const routeQuery = useBookingRoute(bookingId, viewRoute);

  const markEnRoute = useMarkEnRouteMutation(bookingId);
  const markArrived = useMarkArrivedMutation(bookingId);
  const createQuote = useCreateQuoteMutation(bookingId);
  const reviseQuote = useReviseQuoteMutation(bookingId);
  const rollbackQuote = useRollbackQuoteMutation(bookingId);
  const completeRepair = useCompleteRepairMutation(bookingId);
  const confirmPayment = useConfirmPaymentMutation(bookingId);
  const cancelBooking = useCancelBookingMutation(bookingId);

  const [reviseOpen, setReviseOpen] = useState(false);
  const [quoteHistoryOpen, setQuoteHistoryOpen] = useState(false);
  const [rollbackOpen, setRollbackOpen] = useState(false);
  const [checklistOpen, setChecklistOpen] = useState(false);
  const [checkedItemIds, setCheckedItemIds] = useState<Record<string, boolean>>({});
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [paymentConfirmOpen, setPaymentConfirmOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [quoteServerError, setQuoteServerError] = useState<string | null>(null);

  if (detailQuery.isLoading) {
    return <LoadingScreen message="Đang tải thông tin công việc cứu hộ..." />;
  }

  if (detailQuery.isError || !booking) {
    return (
      <Screen header={<Header title="Chi tiết đơn cứu hộ" showBack />}>
        <ErrorState
          title="Không thể tải thông tin đơn"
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

  const canCancel = canProviderCancelBooking(booking);
  const canRollback = canProviderRollbackQuote(booking, quotes);
  const canComplete = canProviderCompleteBooking(booking, quotes);
  const activeTotalAmount = booking.totalAmount ?? acceptedQuote?.totalAmount ?? 0;

  const handleEnRoute = async () => {
    try {
      await markEnRoute.mutateAsync();
      showToast('Đã chuyển sang trạng thái đang di chuyển.', 'success');
    } catch (err) {
      showToast(normalizeApiError(err).message || 'Không thể cập nhật trạng thái.', 'error');
    }
  };

  const handleArrived = async () => {
    try {
      await markArrived.mutateAsync();
      showToast('Đã xác nhận tới nơi. Bắt đầu kiểm tra xe.', 'success');
    } catch (err) {
      showToast(normalizeApiError(err).message || 'Không thể xác nhận đã đến nơi.', 'error');
    }
  };

  const handleSubmitInitialQuote = async (payload: Parameters<typeof createQuote.mutateAsync>[0]) => {
    setQuoteServerError(null);
    try {
      await createQuote.mutateAsync(payload);
      showToast('Đã gửi báo giá tới khách hàng!', 'success');
    } catch (err) {
      setQuoteServerError(normalizeApiError(err).message || 'Không thể gửi báo giá.');
    }
  };

  const handleSubmitReviseQuote = async (payload: Parameters<typeof reviseQuote.mutateAsync>[0]) => {
    setQuoteServerError(null);
    try {
      await reviseQuote.mutateAsync(payload);
      setReviseOpen(false);
      showToast('Đã gửi báo giá điều chỉnh cho khách hàng!', 'success');
    } catch (err) {
      setQuoteServerError(normalizeApiError(err).message || 'Không thể điều chỉnh báo giá.');
    }
  };

  const handleConfirmRollback = async () => {
    try {
      await rollbackQuote.mutateAsync();
      setRollbackOpen(false);
      showToast('Đã quay về báo giá đã duyệt trước đó.', 'success');
    } catch (err) {
      setRollbackOpen(false);
      showToast(normalizeApiError(err).message || 'Không thể quay về báo giá cũ.', 'error');
    }
  };

  const openCompletionChecklist = () => {
    setCheckedItemIds({});
    setChecklistOpen(true);
  };

  const allChecklistChecked =
    acceptedQuote != null &&
    acceptedQuote.items.length > 0 &&
    acceptedQuote.items.every((item, idx) => Boolean(checkedItemIds[item.id || String(idx)]));

  const handleConfirmComplete = async () => {
    try {
      await completeRepair.mutateAsync();
      setChecklistOpen(false);
      showToast('Đã xác nhận hoàn thành sửa chữa!', 'success');
    } catch (err) {
      setChecklistOpen(false);
      showToast(normalizeApiError(err).message || 'Không thể hoàn thành sửa chữa.', 'error');
    }
  };

  const handleConfirmPayment = async () => {
    try {
      await confirmPayment.mutateAsync({ method: paymentMethod });
      setPaymentConfirmOpen(false);
      showToast('Đã xác nhận thanh toán và hoàn tất đơn cứu hộ!', 'success');
    } catch (err) {
      setPaymentConfirmOpen(false);
      showToast(normalizeApiError(err).message || 'Không thể xác nhận thanh toán.', 'error');
    }
  };

  const handleConfirmCancel = async () => {
    try {
      await cancelBooking.mutateAsync(cancelReason);
      setCancelOpen(false);
      showToast('Đã hủy đơn cứu hộ.', 'info');
    } catch (err) {
      setCancelOpen(false);
      showToast(normalizeApiError(err).message || 'Không thể hủy đơn.', 'error');
    }
  };

  return (
    <Screen
      header={
        <Header
          title="Chi tiết đơn cứu hộ"
          subtitle="MotoFix · Đối tác thợ"
          showBack
          onBack={() => router.replace('/provider/bookings')}
          rightSlot={
            <Image
              source={require('../../../../assets/images/logo-mark-blue.png')}
              style={styles.headerBrandMark}
              resizeMode="contain"
              accessibilityLabel="MotoFix"
            />
          }
        />
      }
      overlay={<FlowChatWidget booking={booking} role="PROVIDER" initialOpen={chat === '1'} />}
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
        <BookingFlowHeader booking={booking} role="PROVIDER" />

        {isProviderSelectedStatus(booking.status) ? (
          <>
            <Card padding="md" style={styles.card}>
              <AppText variant="h3">Nhận đơn thành công – Chuẩn bị xuất phát</AppText>
              <AppText variant="body" tone="subtext">
                Khách hàng đã chọn bạn. Hãy bấm “Tôi đang đến” khi bắt đầu di chuyển tới vị trí xe gặp sự cố.
              </AppText>
              <Button
                title="Tôi đang đến"
                loading={markEnRoute.isPending}
                onPress={() => {
                  void handleEnRoute();
                }}
                fullWidth
              />
            </Card>

            <BookingTrackingPanel
              customerCoord={{ latitude: booking.latitude, longitude: booking.longitude }}
              routeData={routeQuery.data}
              routeLoading={routeQuery.isFetching}
              routeError={routeQuery.error}
              cooldownSecondsLeft={routeQuery.cooldownSecondsLeft}
              rateLimitNotice={routeQuery.rateLimitNotice}
              onRefreshRoute={() => {
                void routeQuery.refreshRoute();
              }}
              title="Xem trước tuyến đường"
            />
          </>
        ) : null}

        {booking.status === 'PROVIDER_EN_ROUTE' ? (
          <>
            <Card padding="md" style={styles.card}>
              <AppText variant="h3">Đang trên đường đến khách</AppText>
              <AppText variant="body" tone="subtext">
                Vị trí GPS của bạn đang được chia sẻ trực tiếp cho khách hàng. Khi tới điểm hẹn, hãy xác nhận để bắt đầu khám xe.
              </AppText>
              <Button
                title="Đã đến nơi"
                loading={markArrived.isPending}
                onPress={() => {
                  void handleArrived();
                }}
                fullWidth
              />
            </Card>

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
            />
          </>
        ) : null}

        {booking.status === 'INSPECTING' || booking.status === 'AWAITING_QUOTE_APPROVAL' ? (
          <View style={styles.stack}>
            <Card padding="md" style={styles.card}>
              <AppText variant="h3">Kiểm tra xe và gửi báo giá</AppText>
              <AppText variant="body" tone="subtext">
                {pendingQuote
                  ? 'Báo giá đã gửi đang chờ khách hàng phê duyệt. Bạn có thể điều chỉnh lại nếu cần.'
                  : 'Hãy kiểm tra hư hỏng thực tế và lập báo giá chi tiết gửi khách hàng duyệt trước khi sửa chữa.'}
              </AppText>
            </Card>

            {!pendingQuote ? (
              <QuoteEditorForm
                mode="initial"
                submitting={createQuote.isPending}
                serverError={quoteServerError}
                onSubmit={handleSubmitInitialQuote}
              />
            ) : reviseOpen ? (
              <QuoteEditorForm
                mode="revise"
                baseQuote={pendingQuote}
                submitting={reviseQuote.isPending}
                serverError={quoteServerError}
                onSubmit={handleSubmitReviseQuote}
                onCancel={() => setReviseOpen(false)}
              />
            ) : (
              <QuoteCard
                quote={pendingQuote}
                footerAction={
                  <Button
                    title="Điều chỉnh báo giá"
                    variant="secondary"
                    onPress={() => setReviseOpen(true)}
                    fullWidth
                  />
                }
              />
            )}

            {quotes.length > 0 ? (
              <Button
                title={`Lịch sử báo giá (${quotes.length})`}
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
              <AppText variant="h3">Đang thực hiện sửa chữa</AppText>
              <AppText variant="body" tone="subtext">
                {pendingQuote
                  ? 'Bạn đã gửi bản điều chỉnh báo giá. Vui lòng chờ khách hàng duyệt hoặc quay về báo giá đã duyệt.'
                  : 'Thực hiện các hạng mục trong báo giá đã duyệt và xác nhận hoàn thành sau khi xong.'}
              </AppText>
            </Card>

            {pendingQuote ? (
              <QuoteCard
                quote={pendingQuote}
                title={`Báo giá điều chỉnh v${pendingQuote.version}`}
                comparedAcceptedQuote={acceptedQuote}
              />
            ) : null}

            {acceptedQuote ? (
              <QuoteCard quote={acceptedQuote} title={`Báo giá đang áp dụng v${acceptedQuote.version}`} />
            ) : null}

            {reviseOpen ? (
              <QuoteEditorForm
                mode="revise"
                baseQuote={pendingQuote ?? acceptedQuote}
                submitting={reviseQuote.isPending}
                serverError={quoteServerError}
                onSubmit={handleSubmitReviseQuote}
                onCancel={() => setReviseOpen(false)}
              />
            ) : (
              <View style={styles.stack}>
                <Button
                  title="Điều chỉnh báo giá"
                  variant="secondary"
                  onPress={() => setReviseOpen(true)}
                  fullWidth
                />
                {canRollback ? (
                  <Button
                    title="Quay về báo giá đã duyệt"
                    variant="secondary"
                    onPress={() => setRollbackOpen(true)}
                    fullWidth
                  />
                ) : null}
                <Button
                  title="Hoàn thành sửa chữa"
                  disabled={!canComplete}
                  onPress={openCompletionChecklist}
                  fullWidth
                />
              </View>
            )}

            {quotes.length > 0 ? (
              <Button
                title={`Lịch sử báo giá (${quotes.length})`}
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
              <AppText variant="h3">Đã hoàn thành công việc – Chờ xác nhận thanh toán</AppText>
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
                  Số tiền cần thu
                </AppText>
                <AppText variant="hero" tone="primary">
                  {formatVnd(activeTotalAmount)}
                </AppText>
              </View>

              <AppText variant="label" tone="subtext">
                PHƯƠNG THỨC NHẬN TIỀN
              </AppText>
              <View style={styles.methodRow}>
                {(['CASH', 'BANK_TRANSFER'] as PaymentMethod[]).map((method) => {
                  const active = paymentMethod === method;
                  return (
                    <Pressable
                      key={method}
                      onPress={() => setPaymentMethod(method)}
                      style={[
                        styles.methodBtn,
                        {
                          borderColor: active ? theme.colors.primary : theme.colors.border,
                          backgroundColor: active ? theme.colors.primaryLight : theme.colors.white,
                          borderRadius: theme.radii.default,
                        },
                      ]}
                    >
                      <AppText
                        variant="bodyMedium"
                        weight={theme.fontWeights.bold}
                        style={{ color: active ? theme.colors.primaryDark : theme.colors.text }}
                      >
                        {formatPaymentMethodLabel(method)}
                      </AppText>
                    </Pressable>
                  );
                })}
              </View>

              <Button
                title="Xác nhận đã nhận tiền"
                onPress={() => setPaymentConfirmOpen(true)}
                fullWidth
              />
            </Card>

            {acceptedQuote ? <QuoteCard quote={acceptedQuote} /> : null}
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
                Đơn cứu hộ đã xác nhận thanh toán và hoàn tất.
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
                    Tổng tiền đã nhận
                  </AppText>
                  <AppText variant="h3" tone="success">
                    {formatVnd(activeTotalAmount)}
                  </AppText>
                </View>
                <View style={styles.rowBetween}>
                  <AppText variant="body" tone="subtext">
                    Phương thức nhận tiền
                  </AppText>
                  <AppText variant="bodyMedium" weight={theme.fontWeights.semibold}>
                    {formatPaymentMethodLabel(booking.paymentMethod)}
                  </AppText>
                </View>
                <View style={styles.rowBetween}>
                  <AppText variant="body" tone="subtext">
                    Thời điểm xác nhận
                  </AppText>
                  <AppText variant="caption" tone="subtext">
                    {formatBackendDateTime(booking.completedAt ?? booking.updatedAt)}
                  </AppText>
                </View>
              </View>

              <Button
                title="Xem doanh thu"
                onPress={() => router.replace('/provider/revenue')}
                fullWidth
              />
            </Card>
            {quotes.length > 0 ? (
              <Button
                title={`Lịch sử báo giá (${quotes.length})`}
                variant="secondary"
                size="sm"
                leftIcon={<Feather name="clock" size={14} color={theme.colors.primaryDark} />}
                onPress={() => setQuoteHistoryOpen(true)}
                fullWidth
              />
            ) : null}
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
                Công việc đã hủy
              </AppText>
              <AppText variant="body" tone="subtext" align="center">
                Đơn cứu hộ này đã được hủy và kết thúc.
              </AppText>
              {quotes.length > 0 ? (
                <Button
                  title={`Lịch sử báo giá (${quotes.length})`}
                  variant="secondary"
                  size="sm"
                  leftIcon={<Feather name="clock" size={14} color={theme.colors.primaryDark} />}
                  onPress={() => setQuoteHistoryOpen(true)}
                  fullWidth
                />
              ) : null}
            </View>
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
          title="Về Đơn của tôi"
          variant="secondary"
          onPress={() => router.replace('/provider/bookings')}
          fullWidth
        />
      </View>

      <QuoteHistoryModal
        visible={quoteHistoryOpen}
        quotes={quotes}
        onClose={() => setQuoteHistoryOpen(false)}
      />

      <Dialog
        visible={rollbackOpen}
        title="Quay về báo giá đã duyệt?"
        description="Thao tác này sẽ hủy báo giá điều chỉnh đang chờ duyệt và giữ nguyên báo giá đã được khách chấp nhận trước đó."
        confirmLabel="Xác nhận quay về"
        cancelLabel="Đóng"
        loading={rollbackQuote.isPending}
        onConfirm={() => {
          void handleConfirmRollback();
        }}
        onClose={() => setRollbackOpen(false)}
      />

      <Dialog
        visible={paymentConfirmOpen}
        title="Xác nhận đã nhận tiền?"
        description={`Xác nhận bạn đã nhận đủ ${formatVnd(activeTotalAmount)} bằng ${formatPaymentMethodLabel(paymentMethod)}. Đơn sẽ chuyển sang trạng thái Hoàn thành.`}
        confirmLabel="Xác nhận đã nhận tiền"
        cancelLabel="Kiểm tra lại"
        loading={confirmPayment.isPending}
        onConfirm={() => {
          void handleConfirmPayment();
        }}
        onClose={() => setPaymentConfirmOpen(false)}
      />

      <Modal
        visible={checklistOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setChecklistOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.colors.surface, borderRadius: theme.radii.lg },
            ]}
          >
            <AppText variant="h3">Kiểm tra hạng mục trước khi hoàn thành</AppText>
            <AppText variant="caption" tone="subtext">
              Đánh dấu xác nhận bạn đã thực hiện đầy đủ các hạng mục trong báo giá đã duyệt:
            </AppText>
            <View style={styles.checklist}>
              {(acceptedQuote?.items ?? []).map((item, idx) => {
                const key = item.id || String(idx);
                const checked = Boolean(checkedItemIds[key]);
                return (
                  <Pressable
                    key={key}
                    onPress={() =>
                      setCheckedItemIds((prev) => ({ ...prev, [key]: !prev[key] }))
                    }
                    style={[
                      styles.checkItem,
                      {
                        borderColor: checked ? theme.colors.success : theme.colors.border,
                        backgroundColor: checked ? theme.colors.successLight : theme.colors.gray,
                        borderRadius: theme.radii.default,
                      },
                    ]}
                  >
                    <Feather
                      name={checked ? 'check-square' : 'square'}
                      size={18}
                      color={checked ? theme.colors.success : theme.colors.subtext}
                    />
                    <AppText variant="bodyMedium" style={styles.flex1}>
                      {item.name} ({item.quantity} × {formatVnd(item.unitPrice)})
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.modalActions}>
              <Button
                title="Đóng"
                variant="secondary"
                onPress={() => setChecklistOpen(false)}
                style={styles.flex1}
              />
              <Button
                title="Xác nhận hoàn thành"
                disabled={!allChecklistChecked}
                loading={completeRepair.isPending}
                onPress={() => {
                  void handleConfirmComplete();
                }}
                style={styles.flex1}
              />
            </View>
          </View>
        </View>
      </Modal>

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
  paymentBox: {
    borderWidth: 1,
    padding: 12,
    alignItems: 'center',
    gap: 4,
  },
  methodRow: {
    flexDirection: 'row',
    gap: 10,
  },
  methodBtn: {
    flex: 1,
    borderWidth: 1.5,
    paddingVertical: 12,
    alignItems: 'center',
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
  checklist: {
    gap: 8,
  },
  checkItem: {
    borderWidth: 1,
    padding: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
  },
  flex1: {
    flex: 1,
  },
});
