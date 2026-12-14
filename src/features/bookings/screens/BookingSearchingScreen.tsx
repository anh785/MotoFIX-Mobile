import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { normalizeApiError } from '@/api/errorHandler';
import { Header, Screen } from '@/components/layout';
import { MotoFixMap } from '@/components/map/MotoFixMap';
import {
  AppText,
  Avatar,
  Button,
  Card,
  Dialog,
  Divider,
  ErrorState,
  Input,
  LoadingIndicator,
  StatusBadge,
  useToast,
} from '@/components/ui';
import {
  useBookingOffers,
  useCancelBookingMutation,
  usePublicProviderProfile,
  useSelectOfferMutation,
  useTriggerSearchRoundMutation,
} from '@/features/bookings/hooks/useBookingFlow';
import { useWebSocketStatus } from '@/hooks/useWebSocket';
import { useAppTheme } from '@/theme';
import type { ActiveBooking, BookingOfferSummary } from '@/types/booking';
import {
  formatCountdownSeconds,
  formatDistanceMeters,
  formatRouteDuration,
  formatShortBookingCode,
  formatVnd,
  parseBackendDateTime,
} from '@/utils/formatters';

const FLOW_STEPS = ['Tìm thợ', 'Thợ đến', 'Kiểm tra', 'Sửa chữa', 'Thanh toán'] as const;

function OfferDetailModal({
  offer,
  onClose,
  onSelect,
  selecting,
}: {
  offer: BookingOfferSummary | null;
  onClose: () => void;
  onSelect: (offer: BookingOfferSummary) => void;
  selecting: boolean;
}) {
  const { theme } = useAppTheme();
  const { data: publicProfile } = usePublicProviderProfile(offer?.providerId);

  if (!offer) return null;

  const displayName =
    offer.businessName || publicProfile?.businessName || offer.fullName || 'Thợ sửa xe MotoFix';
  const distanceLabel = formatDistanceMeters(offer.distanceM);
  const routeLabel = formatRouteDuration(offer.routeDurationSeconds);

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <View
          style={[
            styles.modalCard,
            {
              backgroundColor: theme.colors.surface,
              borderRadius: theme.radii.lg,
            },
          ]}
        >
          <View style={styles.modalHeader}>
            <AppText variant="h3">Chi tiết báo giá</AppText>
            <Pressable onPress={onClose} hitSlop={8} accessibilityRole="button">
              <Feather name="x" size={22} color={theme.colors.text} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.modalBody} showsVerticalScrollIndicator={false}>
            <View style={styles.providerHeadRow}>
              <Avatar name={displayName} src={offer.avatarUrl} size="lg" />
              <View style={styles.flex1}>
                <AppText variant="h3" numberOfLines={2}>
                  {displayName}
                </AppText>
                {offer.fullName && offer.businessName ? (
                  <AppText variant="caption" tone="subtext">
                    Thợ: {offer.fullName}
                  </AppText>
                ) : null}
                <AppText variant="caption" tone="subtext">
                  {offer.ratingCount > 0 && offer.ratingAvg != null
                    ? `★ ${offer.ratingAvg.toFixed(1)} (${offer.ratingCount} đánh giá)`
                    : 'Chưa có đánh giá'}
                </AppText>
              </View>
            </View>

            {publicProfile?.address ? (
              <View style={styles.metaRow}>
                <Feather name="map-pin" size={14} color={theme.colors.subtext} />
                <AppText variant="caption" tone="subtext" style={styles.flex1}>
                  {publicProfile.address}
                </AppText>
              </View>
            ) : null}

            <Divider />

            <View style={styles.detailGrid}>
              <View style={styles.detailCell}>
                <AppText variant="caption" tone="subtext">
                  Chi phí dự kiến
                </AppText>
                <AppText variant="bodyMedium" tone="primary" weight={theme.fontWeights.bold}>
                  {offer.estimatedMin != null && offer.estimatedMax != null
                    ? `${formatVnd(offer.estimatedMin)} – ${formatVnd(offer.estimatedMax)}`
                    : offer.estimatedMin != null
                      ? formatVnd(offer.estimatedMin)
                      : 'Thương lượng trực tiếp'}
                </AppText>
              </View>

              <View style={styles.detailCell}>
                <AppText variant="caption" tone="subtext">
                  Thời gian đến dự kiến
                </AppText>
                <AppText variant="bodyMedium" weight={theme.fontWeights.semibold}>
                  {offer.estimatedArrivalMinutes != null
                    ? `Khoảng ${offer.estimatedArrivalMinutes} phút`
                    : routeLabel || 'Chưa xác định'}
                </AppText>
              </View>

              {distanceLabel ? (
                <View style={styles.detailCell}>
                  <AppText variant="caption" tone="subtext">
                    Khoảng cách
                  </AppText>
                  <AppText variant="bodyMedium" weight={theme.fontWeights.semibold}>
                    {distanceLabel}
                    {routeLabel ? ` (${routeLabel})` : ''}
                  </AppText>
                </View>
              ) : null}
            </View>

            {offer.note ? (
              <View
                style={[
                  styles.noteBox,
                  {
                    backgroundColor: theme.colors.gray,
                    borderRadius: theme.radii.default,
                  },
                ]}
              >
                <AppText variant="label" tone="subtext">
                  GHI CHÚ TỪ THỢ
                </AppText>
                <AppText variant="body">{offer.note}</AppText>
              </View>
            ) : null}
          </ScrollView>

          <View style={styles.modalActions}>
            <Button title="Đóng" variant="secondary" onPress={onClose} style={styles.flex1} />
            <Button
              title="Chọn thợ này"
              loading={selecting}
              onPress={() => onSelect(offer)}
              style={styles.flex1}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

/**
 * Customer Searching & Offer Selection Screen.
 * Mirrors MotoFIX-Frontend BookingSearchingPage.tsx using native Mapbox + STOMP + TanStack Query.
 */
export function BookingSearchingScreen({ booking }: { booking: ActiveBooking }) {
  const { theme } = useAppTheme();
  const { showToast } = useToast();
  const router = useRouter();
  const wsStatus = useWebSocketStatus();

  const offersQuery = useBookingOffers(booking.id, booking.status === 'SEARCHING');
  const selectOffer = useSelectOfferMutation(booking.id);
  const triggerSearchRound = useTriggerSearchRoundMutation(booking.id);
  const cancelBooking = useCancelBookingMutation(booking.id);

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [detailOffer, setDetailOffer] = useState<BookingOfferSummary | null>(null);
  const [confirmOffer, setConfirmOffer] = useState<BookingOfferSummary | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  // Tick every 1s for search round cooldown & offer expiry countdowns
  useEffect(() => {
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, []);

  const nextSearchMs = useMemo(
    () => parseBackendDateTime(booking.nextSearchAvailableAt),
    [booking.nextSearchAvailableAt],
  );
  const remainingSearchSec =
    nextSearchMs != null ? Math.max(0, Math.ceil((nextSearchMs - nowMs) / 1000)) : 0;

  const searchRound = booking.searchRound ?? 1;
  const searchRadiusKm = booking.searchRadiusKm;
  const totalProviders = booking.totalProviders ?? 0;

  const canExpandNow =
    Boolean(booking.canSearchAgain) ||
    (searchRound < 3 && nextSearchMs != null && remainingSearchSec <= 0);
  const isMaxRound = searchRound >= 3 && !booking.canSearchAgain;

  const acceptedOffers = useMemo(() => {
    const list = offersQuery.data ?? [];
    return list.filter((offer) => {
      if (offer.status !== 'ACCEPTED') return false;
      const expMs = parseBackendDateTime(offer.expiresAt);
      if (expMs != null && expMs <= nowMs) return false;
      return true;
    });
  }, [offersQuery.data, nowMs]);

  const handleExpandSearch = async () => {
    try {
      const res = await triggerSearchRound.mutateAsync();
      showToast(
        res.message ||
          `Đã mở rộng tìm kiếm sang vòng ${res.searchRound ?? res.round} (${res.searchRadiusKm ?? res.radiusKm} km).`,
        'success',
      );
    } catch (err) {
      const apiErr = normalizeApiError(err);
      showToast(apiErr.message || 'Chưa thể mở rộng bán kính tìm kiếm lúc này.', 'error');
    }
  };

  const handleConfirmSelectOffer = async () => {
    if (!confirmOffer) return;
    try {
      await selectOffer.mutateAsync(confirmOffer.offerId || confirmOffer.id);
      setConfirmOffer(null);
      setDetailOffer(null);
      showToast('Đã chọn thợ thành công!', 'success');
    } catch (err) {
      const apiErr = normalizeApiError(err);
      setConfirmOffer(null);
      void offersQuery.refetch();
      showToast(
        apiErr.message || 'Báo giá không còn khả dụng hoặc đã hết hạn. Vui lòng chọn thợ khác.',
        'error',
      );
    }
  };

  const handleConfirmCancel = async () => {
    try {
      await cancelBooking.mutateAsync(cancelReason);
      setCancelOpen(false);
      showToast('Đã hủy yêu cầu cứu hộ.', 'success');
      router.replace('/customer');
    } catch (err) {
      const apiErr = normalizeApiError(err);
      setCancelOpen(false);
      showToast(apiErr.message || 'Không thể hủy yêu cầu cứu hộ lúc này.', 'error');
    }
  };

  const vehicleText = [
    booking.vehicleBrand,
    booking.vehicleModel,
    booking.vehicleLicensePlate,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Screen
      header={
        <Header
          title="Đang tìm thợ gần bạn"
          subtitle={formatShortBookingCode(booking.id)}
          showBack
          onBack={() => router.replace('/customer')}
          rightSlot={
            <Pressable
              onPress={() => setSummaryOpen(true)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Xem chi tiết yêu cầu"
            >
              <Feather name="file-text" size={20} color={theme.colors.text} />
            </Pressable>
          }
        />
      }
    >
      <View style={styles.container}>
        {/* 5-step Progress Bar */}
        <View style={styles.stepsRow}>
          {FLOW_STEPS.map((label, idx) => {
            const active = idx === 0;
            return (
              <View key={label} style={styles.stepItem}>
                <View
                  style={[
                    styles.stepBar,
                    {
                      backgroundColor: active ? theme.colors.primary : theme.colors.border,
                    },
                  ]}
                />
                <AppText
                  variant="caption"
                  tone={active ? 'primary' : 'subtext'}
                  weight={active ? theme.fontWeights.semibold : theme.fontWeights.regular}
                  numberOfLines={1}
                >
                  {label}
                </AppText>
              </View>
            );
          })}
        </View>

        {wsStatus === 'reconnecting' ? (
          <View
            style={[
              styles.wsBanner,
              {
                backgroundColor: theme.colors.warningLight,
                borderRadius: theme.radii.default,
              },
            ]}
          >
            <Feather name="wifi-off" size={14} color={theme.colors.warning} />
            <AppText variant="caption" tone="warning" style={styles.flex1}>
              Kết nối realtime đang được khôi phục. Dữ liệu vẫn tự động cập nhật định kỳ.
            </AppText>
          </View>
        ) : null}

        {/* Mapbox Map with Dynamic Search Radius Circle */}
        <View
          style={[
            styles.mapCard,
            {
              borderColor: theme.colors.border,
              borderRadius: theme.radii.md,
            },
          ]}
        >
          <MotoFixMap
            marker={{ latitude: booking.latitude, longitude: booking.longitude }}
            radiusKm={searchRadiusKm}
            interactiveMarker={false}
            style={styles.mapHeight}
          />
        </View>

        {/* Search Round & Stats Card */}
        <Card padding="md" style={styles.statusCard}>
          <View style={styles.statusHead}>
            <StatusBadge label="Đang tìm thợ" tone="info" dot />
            <AppText variant="caption" tone="subtext" weight={theme.fontWeights.semibold}>
              Vòng {searchRound}/3
              {searchRadiusKm != null ? ` · Bán kính ${searchRadiusKm} km` : ''}
            </AppText>
          </View>

          <View style={styles.statsRow}>
            <View style={[styles.statBox, { backgroundColor: theme.colors.gray }]}>
              <AppText variant="h2" tone="primary">
                {totalProviders}
              </AppText>
              <AppText variant="caption" tone="subtext">
                Thợ đã nhận thông báo
              </AppText>
            </View>
            <View style={[styles.statBox, { backgroundColor: theme.colors.gray }]}>
              <AppText variant="h2" tone="success">
                {acceptedOffers.length}
              </AppText>
              <AppText variant="caption" tone="subtext">
                Thợ đã gửi báo giá
              </AppText>
            </View>
          </View>

          {canExpandNow ? (
            <Button
              title={
                triggerSearchRound.isPending
                  ? 'Đang mở rộng bán kính...'
                  : 'Mở rộng bán kính tìm kiếm'
              }
              variant="secondary"
              loading={triggerSearchRound.isPending}
              onPress={() => {
                void handleExpandSearch();
              }}
              fullWidth
            />
          ) : isMaxRound ? (
            <View
              style={[
                styles.infoBox,
                {
                  backgroundColor: theme.colors.warningLight,
                  borderRadius: theme.radii.default,
                },
              ]}
            >
              <Feather name="info" size={16} color={theme.colors.warning} />
              <AppText variant="caption" tone="warning" style={styles.flex1}>
                {acceptedOffers.length === 0
                  ? 'Đã mở rộng bán kính tìm kiếm tối đa nhưng chưa có thợ nhận đơn. Bạn có thể tiếp tục chờ thêm hoặc hủy yêu cầu.'
                  : 'Đã mở rộng đến bán kính tìm kiếm tối đa. Hãy chọn một thợ phù hợp bên dưới.'}
              </AppText>
            </View>
          ) : remainingSearchSec > 0 ? (
            <AppText variant="caption" tone="subtext" align="center">
              Có thể mở rộng bán kính tìm kiếm sau {formatCountdownSeconds(remainingSearchSec)}
            </AppText>
          ) : null}
        </Card>

        {/* Offers Section */}
        <View style={styles.offersSection}>
          <View style={styles.offersHead}>
            <AppText variant="h3">Báo giá từ thợ ({acceptedOffers.length})</AppText>
            <Pressable
              onPress={() => {
                void offersQuery.refetch();
              }}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Làm mới danh sách báo giá"
            >
              <AppText variant="caption" tone="primary" weight={theme.fontWeights.semibold}>
                Làm mới
              </AppText>
            </Pressable>
          </View>

          {offersQuery.isLoading ? (
            <Card padding="md">
              <LoadingIndicator message="Đang tải danh sách báo giá..." />
            </Card>
          ) : offersQuery.isError ? (
            <Card padding="md">
              <ErrorState
                title="Không thể tải danh sách báo giá"
                description={normalizeApiError(offersQuery.error).message}
                onRetry={() => {
                  void offersQuery.refetch();
                }}
              />
            </Card>
          ) : acceptedOffers.length === 0 ? (
            <Card padding="md" style={styles.waitingCard}>
              <LoadingIndicator
                message={
                  totalProviders > 0
                    ? 'Đang chờ thợ phản hồi báo giá. Danh sách sẽ tự động cập nhật ngay khi có thợ nhận đơn...'
                    : 'Chưa tìm thấy thợ sẵn sàng trong bán kính hiện tại...'
                }
              />
            </Card>
          ) : (
            <View style={styles.offersList}>
              {acceptedOffers.map((offer) => {
                const displayName =
                  offer.businessName || offer.fullName || 'Thợ sửa xe MotoFix';
                const distanceLabel = formatDistanceMeters(offer.distanceM);
                const routeLabel = formatRouteDuration(offer.routeDurationSeconds);
                const expMs = parseBackendDateTime(offer.expiresAt);
                const expSec =
                  expMs != null ? Math.max(0, Math.ceil((expMs - nowMs) / 1000)) : null;

                return (
                  <Card key={offer.offerId || offer.id} padding="md" style={styles.offerCard}>
                    <View style={styles.providerHeadRow}>
                      <Avatar name={displayName} src={offer.avatarUrl} size="md" />
                      <View style={styles.flex1}>
                        <AppText
                          variant="bodyMedium"
                          weight={theme.fontWeights.semibold}
                          numberOfLines={1}
                        >
                          {displayName}
                        </AppText>
                        <AppText variant="caption" tone="subtext">
                          {offer.ratingCount > 0 && offer.ratingAvg != null
                            ? `★ ${offer.ratingAvg.toFixed(1)} (${offer.ratingCount})`
                            : 'Chưa có đánh giá'}
                          {distanceLabel ? ` · ${distanceLabel}` : ''}
                        </AppText>
                      </View>
                      {expSec != null ? (
                        <StatusBadge
                          label={`Còn ${formatCountdownSeconds(expSec)}`}
                          tone="warning"
                        />
                      ) : null}
                    </View>

                    <View style={styles.offerMetricsRow}>
                      <View style={styles.flex1}>
                        <AppText variant="caption" tone="subtext">
                          Giá dự kiến
                        </AppText>
                        <AppText
                          variant="bodyMedium"
                          tone="primary"
                          weight={theme.fontWeights.bold}
                        >
                          {offer.estimatedMin != null && offer.estimatedMax != null
                            ? `${formatVnd(offer.estimatedMin)} – ${formatVnd(offer.estimatedMax)}`
                            : offer.estimatedMin != null
                              ? formatVnd(offer.estimatedMin)
                              : 'Liên hệ'}
                        </AppText>
                      </View>
                      <View style={styles.etaCol}>
                        <AppText variant="caption" tone="subtext">
                          Dự kiến đến
                        </AppText>
                        <AppText variant="bodyMedium" weight={theme.fontWeights.semibold}>
                          {offer.estimatedArrivalMinutes != null
                            ? `${offer.estimatedArrivalMinutes} phút`
                            : routeLabel || '—'}
                        </AppText>
                      </View>
                    </View>

                    {offer.note ? (
                      <AppText variant="caption" tone="subtext" numberOfLines={2}>
                        “{offer.note}”
                      </AppText>
                    ) : null}

                    <View style={styles.offerBtnsRow}>
                      <Button
                        title="Chi tiết"
                        variant="secondary"
                        size="sm"
                        onPress={() => setDetailOffer(offer)}
                        style={styles.flex1}
                      />
                      <Button
                        title="Chọn thợ này"
                        size="sm"
                        onPress={() => setConfirmOffer(offer)}
                        style={styles.flex1}
                      />
                    </View>
                  </Card>
                );
              })}
            </View>
          )}
        </View>

        {/* Cancel Rescue Request */}
        <Button
          title="Hủy yêu cầu cứu hộ"
          variant="danger"
          onPress={() => setCancelOpen(true)}
          fullWidth
        />
      </View>

      {/* Request Summary Modal */}
      <Modal
        visible={summaryOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setSummaryOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.colors.surface, borderRadius: theme.radii.lg },
            ]}
          >
            <View style={styles.modalHeader}>
              <AppText variant="h3">Thông tin yêu cầu cứu hộ</AppText>
              <Pressable onPress={() => setSummaryOpen(false)} hitSlop={8}>
                <Feather name="x" size={22} color={theme.colors.text} />
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={styles.modalBody}>
              <View style={styles.summaryRow}>
                <AppText variant="label" tone="subtext">
                  VỊ TRÍ
                </AppText>
                <AppText variant="body">{booking.address || '—'}</AppText>
              </View>
              <View style={styles.summaryRow}>
                <AppText variant="label" tone="subtext">
                  PHƯƠNG TIỆN
                </AppText>
                <AppText variant="body">{vehicleText || '—'}</AppText>
              </View>
              <View style={styles.summaryRow}>
                <AppText variant="label" tone="subtext">
                  MÔ TẢ SỰ CỐ
                </AppText>
                <AppText variant="body">{booking.problemDescription}</AppText>
              </View>
              {booking.media && booking.media.length > 0 ? (
                <View style={styles.summaryRow}>
                  <AppText variant="label" tone="subtext">
                    HÌNH ẢNH / VIDEO ({booking.media.length})
                  </AppText>
                  <View style={styles.summaryMediaRow}>
                    {booking.media.map((m, idx) => (
                      <Image
                        key={`${m.url}_${idx}`}
                        source={{ uri: m.url }}
                        style={[styles.summaryMediaThumb, { borderRadius: theme.radii.default }]}
                      />
                    ))}
                  </View>
                </View>
              ) : null}
            </ScrollView>
            <Button title="Đóng" onPress={() => setSummaryOpen(false)} fullWidth />
          </View>
        </View>
      </Modal>

      {/* Offer Detail Modal */}
      <OfferDetailModal
        offer={detailOffer}
        onClose={() => setDetailOffer(null)}
        onSelect={(offer) => setConfirmOffer(offer)}
        selecting={selectOffer.isPending}
      />

      {/* Confirm Select Offer Dialog */}
      <Dialog
        visible={Boolean(confirmOffer)}
        title="Xác nhận chọn thợ"
        description={
          confirmOffer
            ? `Bạn muốn chọn ${confirmOffer.businessName || confirmOffer.fullName || 'thợ này'} cho yêu cầu cứu hộ? Các báo giá khác sẽ tự động được đóng lại.`
            : ''
        }
        confirmLabel="Xác nhận chọn"
        cancelLabel="Quay lại"
        loading={selectOffer.isPending}
        onConfirm={() => {
          void handleConfirmSelectOffer();
        }}
        onClose={() => setConfirmOffer(null)}
      />

      {/* Cancel Booking Modal with Optional Reason */}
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
            <AppText variant="h3">Hủy yêu cầu cứu hộ?</AppText>
            <AppText variant="body" tone="subtext">
              Yêu cầu tìm thợ hiện tại sẽ dừng lại. Bạn có thể nhập lý do hủy (không bắt buộc).
            </AppText>
            <Input
              label="Lý do hủy (tùy chọn)"
              placeholder="Ví dụ: Đã tự khắc phục được, đợi lâu..."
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
  container: {
    gap: 14,
    paddingBottom: 24,
  },
  stepsRow: {
    flexDirection: 'row',
    gap: 6,
  },
  stepItem: {
    flex: 1,
    gap: 4,
    alignItems: 'center',
  },
  stepBar: {
    width: '100%',
    height: 4,
    borderRadius: 2,
  },
  wsBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  mapCard: {
    borderWidth: 1,
    overflow: 'hidden',
  },
  mapHeight: {
    height: 220,
  },
  statusCard: {
    gap: 12,
  },
  statusHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  statBox: {
    flex: 1,
    padding: 12,
    borderRadius: 10,
    alignItems: 'center',
    gap: 2,
  },
  infoBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 10,
  },
  offersSection: {
    gap: 10,
  },
  offersHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  waitingCard: {
    paddingVertical: 18,
  },
  offersList: {
    gap: 12,
  },
  offerCard: {
    gap: 10,
  },
  providerHeadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  offerMetricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  etaCol: {
    alignItems: 'flex-end',
  },
  offerBtnsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 2,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
    padding: 14,
  },
  modalCard: {
    padding: 16,
    gap: 12,
    maxHeight: '85%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalBody: {
    gap: 12,
    paddingVertical: 4,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  detailGrid: {
    gap: 10,
  },
  detailCell: {
    gap: 2,
  },
  noteBox: {
    padding: 12,
    gap: 4,
  },
  summaryRow: {
    gap: 4,
  },
  summaryMediaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  summaryMediaThumb: {
    width: 72,
    height: 72,
  },
  flex1: {
    flex: 1,
  },
});
