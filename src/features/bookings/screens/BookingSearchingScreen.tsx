import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { normalizeApiError } from '@/api/errorHandler';
import { Header, Screen } from '@/components/layout';
import { MotoFixMap } from '@/components/map/MotoFixMap';
import {
  MediaGallery,
  MediaLightboxOverlay,
} from '@/features/media/components/MediaGallery';
import { normalizeMediaItems } from '@/features/media/utils/mediaUtils';
import { shareRescueLocation } from '@/features/bookings/utils/navigationLinks';
import { resolveSearchRoundUiState } from '@/features/chat/utils/chatMessages';
import {
  AppText,
  Avatar,
  Button,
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
  formatVnd,
  parseBackendDateTime,
} from '@/utils/formatters';

const FLOW_STEPS = ['Tìm thợ', 'Thợ đến', 'Khám xe', 'Sửa xe', 'Thanh toán'] as const;

function getRadiusForRound(
  round: number | null | undefined,
  serverRadius: number | null | undefined,
): number {
  if (typeof serverRadius === 'number' && serverRadius > 0) return serverRadius;
  switch (round) {
    case 2:
      return 6;
    case 3:
      return 10;
    default:
      return 3;
  }
}

function getNextRoundRadius(currentRound: number): number | null {
  if (currentRound === 1) return 6;
  if (currentRound === 2) return 10;
  return null;
}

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
  const insets = useSafeAreaInsets();
  const { data: publicProfile } = usePublicProviderProfile(offer?.providerId);

  if (!offer) return null;

  const displayName =
    offer.businessName || publicProfile?.businessName || offer.fullName || 'Thợ sửa xe MotoFix';
  const distanceLabel = formatDistanceMeters(offer.distanceM) ?? 'Chưa có';

  return (
    <Modal
      visible
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.modalBackdrop,
          {
            paddingTop: Math.max(14, insets.top + 12),
            paddingBottom: insets.bottom + 14,
            paddingLeft: Math.max(14, insets.left + 14),
            paddingRight: Math.max(14, insets.right + 14),
          },
        ]}
      >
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
            <AppText variant="h3" weight={theme.fontWeights.extrabold}>
              Chi tiết thợ sửa xe
            </AppText>
            <Pressable onPress={onClose} hitSlop={8} accessibilityRole="button">
              <Feather name="x" size={22} color={theme.colors.text} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.modalBody} showsVerticalScrollIndicator={false}>
            <View style={styles.providerHeadRow}>
              <Avatar name={displayName} src={offer.avatarUrl} size="lg" />
              <View style={styles.flex1}>
                <AppText variant="h3" weight={theme.fontWeights.extrabold} numberOfLines={2}>
                  {displayName}
                </AppText>
                <AppText variant="caption" tone="subtext">
                  {offer.ratingCount > 0 && offer.ratingAvg != null
                    ? `★ ${offer.ratingAvg.toFixed(1)} · ${offer.ratingCount} đánh giá`
                    : 'Mới · 0 đánh giá'}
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
                  Thời gian dự kiến đến
                </AppText>
                <AppText variant="bodyMedium" weight={theme.fontWeights.semibold}>
                  {offer.estimatedArrivalMinutes != null
                    ? `${offer.estimatedArrivalMinutes} phút`
                    : 'Chưa báo'}
                </AppText>
              </View>

              <View style={styles.detailCell}>
                <AppText variant="caption" tone="subtext">
                  Khoảng cách đường bộ
                </AppText>
                <AppText variant="bodyMedium" weight={theme.fontWeights.semibold}>
                  {distanceLabel}
                </AppText>
              </View>

              <View style={styles.detailCell}>
                <AppText variant="caption" tone="subtext">
                  Khoảng giá dự kiến
                </AppText>
                <AppText variant="bodyMedium" tone="primary" weight={theme.fontWeights.extrabold}>
                  {offer.estimatedMin != null && offer.estimatedMax != null
                    ? `${formatVnd(offer.estimatedMin)} – ${formatVnd(offer.estimatedMax)}`
                    : offer.estimatedMin != null
                      ? formatVnd(offer.estimatedMin)
                      : 'Chưa báo'}
                </AppText>
              </View>
            </View>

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
                DỰ ĐOÁN SỰ CỐ VÀ GHI CHÚ CỦA THỢ
              </AppText>
              <AppText variant="body">{offer.note || 'Thợ chưa thêm ghi chú.'}</AppText>
            </View>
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
 * Mirrors MotoFIX-Frontend BookingSearchingPage.tsx responsive mobile layout:
 * - FlowLayout header ("Đang tìm thợ" + MotoFix logo mark)
 * - Numbered 1..5 flowStepBar ("Tìm thợ", "Thợ đến", "Khám xe", "Sửa xe", "Thanh toán")
 * - Mapbox map with dynamic radius circle + floating searchBanner
 * - Sheet card: title + compact Hủy đơn, "Yêu cầu của bạn" strip, 2-col stats,
 *   searchRoundBox with countdown + auto-refetch, offer cards, waiting state, footer link.
 */
export function BookingSearchingScreen({
  booking,
  onRefetchBooking,
}: {
  booking: ActiveBooking;
  onRefetchBooking?: () => void | Promise<unknown>;
}) {
  const { theme } = useAppTheme();
  const { showToast } = useToast();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const wsStatus = useWebSocketStatus();

  const offersQuery = useBookingOffers(booking.id, booking.status === 'SEARCHING');
  const selectOffer = useSelectOfferMutation(booking.id);
  const triggerSearchRound = useTriggerSearchRoundMutation(booking.id);
  const cancelBooking = useCancelBookingMutation(booking.id);

  const { height: windowHeight } = useWindowDimensions();
  const [layoutHeight, setLayoutHeight] = useState(() => Math.max(460, windowHeight - 160));
  const [sheetExpanded, setSheetExpanded] = useState(false);
  const [summaryLightboxIndex, setSummaryLightboxIndex] = useState<number | null>(null);
  const normalizedBookingMedia = normalizeMediaItems(booking.media);

  const collapsedHeight = Math.round(layoutHeight * 0.48);
  const expandedHeight = Math.round(layoutHeight * 0.94);
  const [sheetHeightAnim] = useState(
    () => new Animated.Value(Math.round((windowHeight - 160) * 0.48)),
  );
  const dragStartHeightRef = useRef(collapsedHeight);
  const currentSheetHeightRef = useRef(collapsedHeight);
  const touchStartYRef = useRef(0);

  useEffect(() => {
    const target = sheetExpanded ? expandedHeight : collapsedHeight;
    currentSheetHeightRef.current = target;
    sheetHeightAnim.setValue(target);
  }, [collapsedHeight, expandedHeight, sheetExpanded, sheetHeightAnim]);

  const onSheetHandleGrant = (event: { nativeEvent: { pageY: number } }) => {
    dragStartHeightRef.current = currentSheetHeightRef.current;
    touchStartYRef.current = event.nativeEvent.pageY;
  };

  const onSheetHandleMove = (event: { nativeEvent: { pageY: number } }) => {
    const dy = event.nativeEvent.pageY - touchStartYRef.current;
    const next = Math.min(
      expandedHeight,
      Math.max(Math.round(layoutHeight * 0.34), dragStartHeightRef.current - dy),
    );
    currentSheetHeightRef.current = next;
    sheetHeightAnim.setValue(next);
  };

  const onSheetHandleRelease = (event: { nativeEvent: { pageY: number } }) => {
    const dy = event.nativeEvent.pageY - touchStartYRef.current;
    const nextExp =
      Math.abs(dy) < 8
        ? !sheetExpanded
        : Math.abs(dy) >= 28
          ? dy < 0
          : sheetExpanded;
    const target = nextExp ? expandedHeight : collapsedHeight;
    setSheetExpanded(nextExp);
    currentSheetHeightRef.current = target;
    Animated.spring(sheetHeightAnim, {
      toValue: target,
      useNativeDriver: false,
      bounciness: 3,
      speed: 14,
    }).start();
  };

  const onSheetHandleTerminate = () => {
    const target = sheetExpanded ? expandedHeight : collapsedHeight;
    currentSheetHeightRef.current = target;
    Animated.spring(sheetHeightAnim, {
      toValue: target,
      useNativeDriver: false,
      bounciness: 3,
      speed: 14,
    }).start();
  };

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [detailOffer, setDetailOffer] = useState<BookingOfferSummary | null>(null);
  const [confirmOffer, setConfirmOffer] = useState<BookingOfferSummary | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelKeyboardVisible, setCancelKeyboardVisible] = useState(false);
  const countdownVerifiedForRef = useRef<string | null>(null);
  const searchLockRef = useRef(false);

  useEffect(() => {
    if (!cancelOpen) return;
    const showSub = Keyboard.addListener('keyboardDidShow', () =>
      setCancelKeyboardVisible(true),
    );
    const hideSub = Keyboard.addListener('keyboardDidHide', () =>
      setCancelKeyboardVisible(false),
    );
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [cancelOpen]);

  const modalBackdropInsetsStyle = {
    paddingTop: Math.max(14, insets.top + 12),
    paddingBottom: insets.bottom + 14,
    paddingLeft: Math.max(14, insets.left + 14),
    paddingRight: Math.max(14, insets.right + 14),
  };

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
  const remainingWaitSec =
    nextSearchMs != null && Number.isFinite(nextSearchMs)
      ? Math.max(0, Math.ceil((nextSearchMs - nowMs) / 1000))
      : null;

  // When countdown reaches 0, ask Backend to confirm real canSearchAgain eligibility (matches FE)
  useEffect(() => {
    if (
      booking.status !== 'SEARCHING' ||
      !booking.nextSearchAvailableAt ||
      booking.canSearchAgain ||
      remainingWaitSec !== 0
    ) {
      return;
    }
    const tokenKey = `${booking.id}:${booking.searchRound}:${booking.nextSearchAvailableAt}`;
    if (countdownVerifiedForRef.current === tokenKey) return;
    countdownVerifiedForRef.current = tokenKey;
    void onRefetchBooking?.();
  }, [booking, remainingWaitSec, onRefetchBooking]);

  const currentRound = booking.searchRound ?? 1;
  const currentRadiusKm = getRadiusForRound(currentRound, booking.searchRadiusKm);
  const nextRadiusKm = getNextRoundRadius(currentRound);
  const totalProviders = booking.totalProviders ?? 0;

  const acceptedOffers = useMemo(() => {
    const list = offersQuery.data ?? [];
    return list.filter((offer) => offer.status === 'ACCEPTED');
  }, [offersQuery.data]);

  const searchUi = resolveSearchRoundUiState({
    searchRound: currentRound,
    currentRoundCandidatesCount: booking.currentRoundCandidatesCount,
    canSearchAgain: Boolean(booking.canSearchAgain),
    remainingWaitSec,
    acceptedOffersCount: acceptedOffers.length,
  });

  const handleExpandSearch = async () => {
    if (
      searchLockRef.current ||
      !booking.canSearchAgain ||
      nextRadiusKm == null ||
      triggerSearchRound.isPending
    ) {
      return;
    }
    searchLockRef.current = true;
    try {
      const res = await triggerSearchRound.mutateAsync(currentRound);
      showToast(
        res.message || `Đã mở rộng tìm kiếm lên ${res.searchRadiusKm ?? res.radiusKm} km`,
        'success',
      );
    } catch (err) {
      const apiErr = normalizeApiError(err);
      showToast(apiErr.message || 'Chưa thể mở rộng bán kính tìm kiếm lúc này.', 'error');
      if (apiErr.status === 400 || apiErr.status === 409) {
        void onRefetchBooking?.();
        void offersQuery.refetch();
      }
    } finally {
      searchLockRef.current = false;
    }
  };

  const handleConfirmSelectOffer = async () => {
    if (!confirmOffer || selectOffer.isPending) return;
    try {
      await selectOffer.mutateAsync(confirmOffer.offerId || confirmOffer.id);
      setConfirmOffer(null);
      setDetailOffer(null);
      showToast('Đã chọn thợ thành công! Đang chuyển sang theo dõi đơn.', 'success');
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
      showToast('Đã hủy đơn cứu hộ', 'success');
      void onRefetchBooking?.();
    } catch (err) {
      const apiErr = normalizeApiError(err);
      setCancelOpen(false);
      showToast(apiErr.message || 'Không thể hủy đơn cứu hộ lúc này.', 'error');
    }
  };

  const vehicleTitle =
    [booking.vehicleBrand, booking.vehicleModel].filter(Boolean).join(' ').trim() ||
    'Xe máy cứu hộ';
  const vehicleText = [
    booking.vehicleBrand,
    booking.vehicleModel,
    booking.vehicleLicensePlate,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Screen
      scroll={false}
      padded={false}
      header={
        <Header
          title="Đang tìm thợ"
          subtitle="MotoFix · Khách hàng"
          showBack
          onBack={() => (router.canGoBack() ? router.back() : router.replace('/customer/bookings'))}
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
    >
      <View style={styles.screenRoot}>
        {/* Numbered 5-step Progress Bar (matches FE .flowStepBar) */}
        <View
          style={[
            styles.flowStepBar,
            {
              backgroundColor: theme.colors.white,
              borderBottomColor: theme.colors.border,
            },
          ]}
        >
          {FLOW_STEPS.map((label, idx) => {
            const active = idx === 0;
            return (
              <View key={label} style={styles.flowStep}>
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
                  weight={active ? theme.fontWeights.extrabold : theme.fontWeights.semibold}
                  style={{
                    color: active ? theme.colors.primaryDark : theme.colors.subtext,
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

        {/* Full-bleed Map + Draggable Bottom Sheet (matches FE .searchLayout) */}
        <View
          style={styles.searchLayout}
          onLayout={(evt) => {
            const h = Math.round(evt.nativeEvent.layout.height);
            if (h > 200 && Math.abs(h - layoutHeight) > 8) {
              setLayoutHeight(h);
            }
          }}
        >
          <MotoFixMap
            marker={{ latitude: booking.latitude, longitude: booking.longitude }}
            radiusKm={currentRadiusKm}
            interactiveMarker={false}
            style={styles.fullMap}
          />

          <View
            style={[
              styles.searchBanner,
              theme.shadows.md,
              {
                backgroundColor: theme.colors.white,
                borderColor: theme.colors.primaryBorder,
                borderRadius: theme.radii.default,
              },
            ]}
          >
            <Feather
              name={acceptedOffers.length > 0 ? 'check-circle' : 'search'}
              size={18}
              color={acceptedOffers.length > 0 ? theme.colors.success : theme.colors.primary}
            />
            <View style={styles.flex1}>
              <AppText variant="body" weight={theme.fontWeights.extrabold} numberOfLines={1}>
                {acceptedOffers.length > 0 ? 'Đã có thợ phản hồi' : 'Đang kết nối thợ sửa xe'}
              </AppText>
              <AppText variant="caption" tone="subtext" numberOfLines={1}>
                Vòng {currentRound}/3 · Phạm vi {currentRadiusKm} km
                {wsStatus === 'reconnecting' ? ' · Đang đồng bộ dự phòng' : ''}
              </AppText>
            </View>
          </View>

          <Animated.View
            style={[
              styles.draggableSheet,
              theme.shadows.lg,
              {
                height: sheetHeightAnim,
                backgroundColor: theme.colors.white,
                borderColor: theme.colors.border,
              },
            ]}
          >
            {/* 44px Drag Handle matching FE .sheetHandle */}
            <View
              onStartShouldSetResponder={() => true}
              onMoveShouldSetResponder={() => true}
              onResponderGrant={onSheetHandleGrant}
              onResponderMove={onSheetHandleMove}
              onResponderRelease={onSheetHandleRelease}
              onResponderTerminate={onSheetHandleTerminate}
              accessibilityRole="adjustable"
              accessibilityLabel="Kéo để mở rộng hoặc thu gọn bảng tìm thợ"
              style={styles.sheetHandle}
            >
              <View
                style={[styles.handlePill, { backgroundColor: theme.colors.primaryBorder }]}
              />
              <Feather
                name={sheetExpanded ? 'chevron-down' : 'chevron-up'}
                size={15}
                color={theme.colors.subtext}
              />
            </View>

            <View style={[styles.sheetHeader, { borderBottomColor: theme.colors.borderSubtle }]}>
              <View style={styles.flex1}>
                <AppText variant="h3" weight={theme.fontWeights.extrabold}>
                  {acceptedOffers.length > 0 ? 'Thợ đã đồng ý' : 'Đang tìm thợ...'}
                </AppText>
                <AppText variant="caption" tone="subtext" numberOfLines={1}>
                  {vehicleTitle} · {booking.address || 'Theo tọa độ GPS'}
                </AppText>
              </View>
              <Button
                title="Hủy đơn"
                variant="danger"
                size="sm"
                onPress={() => setCancelOpen(true)}
              />
            </View>

            <ScrollView
              style={styles.sheetScroll}
              contentContainerStyle={styles.sheetScrollContent}
              nestedScrollEnabled
              showsVerticalScrollIndicator={false}
            >

          {/* Request Summary Strip */}
          <View
            style={[
              styles.sheetBooking,
              {
                backgroundColor: theme.colors.primaryLight,
                borderColor: theme.colors.primaryBorder,
                borderRadius: theme.radii.default,
              },
            ]}
          >
            <View style={styles.sheetBookingHead}>
              <View style={styles.inlineIconTitle}>
                <Feather name="clipboard" size={14} color={theme.colors.text} />
                <AppText variant="caption" weight={theme.fontWeights.extrabold}>
                  Yêu cầu của bạn
                </AppText>
              </View>
              <View style={styles.inlineIconTitle}>
                <Pressable
                  onPress={() => {
                    void shareRescueLocation({
                      address: booking.address,
                      latitude: booking.latitude,
                      longitude: booking.longitude,
                    });
                  }}
                  hitSlop={8}
                  accessibilityRole="button"
                  style={styles.inlineBtnLink}
                >
                  <Feather name="share-2" size={13} color={theme.colors.primary} />
                  <AppText variant="caption" tone="primary" weight={theme.fontWeights.bold}>
                    Chia sẻ
                  </AppText>
                </Pressable>
                <Pressable
                  onPress={() => setSummaryOpen(true)}
                  hitSlop={8}
                  accessibilityRole="button"
                  style={styles.inlineBtnLink}
                >
                  <AppText variant="caption" tone="primary" weight={theme.fontWeights.bold}>
                    Xem lại
                  </AppText>
                  <Feather name="chevron-right" size={14} color={theme.colors.primary} />
                </Pressable>
              </View>
            </View>
            <AppText variant="caption" tone="subtext" numberOfLines={2}>
              {vehicleTitle} · {booking.problemDescription}
            </AppText>
          </View>

          {/* 2-Column Stats */}
          <View style={styles.statsRow}>
            <View
              style={[
                styles.statBox,
                {
                  backgroundColor: theme.colors.gray,
                  borderRadius: theme.radii.default,
                },
              ]}
            >
              <AppText variant="h2" weight={theme.fontWeights.extrabold}>
                {totalProviders}
              </AppText>
              <AppText variant="caption" tone="subtext" align="center">
                Thợ đã được gửi yêu cầu
              </AppText>
            </View>
            <View
              style={[
                styles.statBox,
                {
                  backgroundColor:
                    acceptedOffers.length > 0 ? theme.colors.successLight : theme.colors.gray,
                  borderRadius: theme.radii.default,
                },
              ]}
            >
              <AppText
                variant="h2"
                weight={theme.fontWeights.extrabold}
                tone={acceptedOffers.length > 0 ? 'success' : 'default'}
              >
                {acceptedOffers.length}
              </AppText>
              <AppText variant="caption" tone="subtext" align="center">
                Thợ đã đồng ý
              </AppText>
            </View>
          </View>

          {/* Search Round & Expand Box */}
          <View
            style={[
              styles.searchRoundBox,
              {
                backgroundColor: theme.colors.gray,
                borderColor: theme.colors.border,
                borderRadius: theme.radii.default,
              },
            ]}
          >
            <View style={styles.roundRow}>
              <View style={styles.inlineIconTitle}>
                <Feather name="radio" size={15} color={theme.colors.primary} />
                <AppText variant="caption" weight={theme.fontWeights.bold}>
                  Vòng {currentRound}/3 ({currentRadiusKm} km)
                  {booking.currentRoundCandidatesCount != null
                    ? ` · Lượt này: ${booking.currentRoundCandidatesCount} thợ`
                    : ''}
                </AppText>
              </View>
              {searchUi.showCountdown && remainingWaitSec != null ? (
                <View
                  style={[
                    styles.countdownBadge,
                    { backgroundColor: theme.colors.white, borderColor: theme.colors.border },
                  ]}
                >
                  <Feather name="clock" size={12} color={theme.colors.subtext} />
                  <AppText variant="caption" tone="subtext" weight={theme.fontWeights.semibold}>
                    Mở rộng sau {formatCountdownSeconds(remainingWaitSec)}
                  </AppText>
                </View>
              ) : searchUi.isInstantEligible ? (
                <View
                  style={[
                    styles.countdownBadge,
                    {
                      backgroundColor: theme.colors.primaryLight,
                      borderColor: theme.colors.primaryBorder,
                    },
                  ]}
                >
                  <AppText
                    variant="caption"
                    style={{ color: theme.colors.primaryDark }}
                    weight={theme.fontWeights.bold}
                  >
                    Dưới 5 thợ · Mở rộng ngay
                  </AppText>
                </View>
              ) : null}
            </View>

            {searchUi.showExpandButton && nextRadiusKm != null ? (
              <Button
                title={
                  searchUi.buttonEnabled
                    ? `Mở rộng bán kính lên ${nextRadiusKm} km`
                    : `Chờ hết thời gian để mở rộng lên ${nextRadiusKm} km`
                }
                variant="secondary"
                size="sm"
                fullWidth
                disabled={!searchUi.buttonEnabled || triggerSearchRound.isPending}
                loading={triggerSearchRound.isPending}
                onPress={() => {
                  void handleExpandSearch();
                }}
              />
            ) : null}

            {acceptedOffers.length === 0 && nextRadiusKm == null ? (
              <View style={styles.maxRoundNotice}>
                <AppText variant="caption" tone="subtext">
                  Đã quét tới bán kính tối đa 10 km nhưng chưa có thợ đồng ý. Bạn có thể tiếp tục
                  chờ phản hồi hoặc hủy đơn.
                </AppText>
                <Button
                  title="Hủy đơn cứu hộ"
                  variant="danger"
                  size="sm"
                  fullWidth
                  onPress={() => setCancelOpen(true)}
                />
              </View>
            ) : null}
          </View>

          {/* Offers List / Waiting State */}
          {offersQuery.isLoading ? (
            <LoadingIndicator message="Đang tải danh sách báo giá..." />
          ) : offersQuery.isError ? (
            <ErrorState
              title="Không thể tải danh sách báo giá"
              description={normalizeApiError(offersQuery.error).message}
              onRetry={() => {
                void offersQuery.refetch();
              }}
            />
          ) : acceptedOffers.length > 0 ? (
            <View style={styles.offersSection}>
              <View style={styles.sheetSubhead}>
                <AppText variant="body" weight={theme.fontWeights.extrabold}>
                  Danh sách thợ đã đồng ý
                </AppText>
                <StatusBadge label={`${acceptedOffers.length} thợ`} tone="info" />
              </View>

              <View style={styles.offersList}>
                {acceptedOffers.map((offer) => {
                  const providerName = offer.businessName || offer.fullName || 'Thợ MotoFix';
                  const distanceLabel = formatDistanceMeters(offer.distanceM) ?? 'Chưa có';
                  const routeMinutes =
                    offer.routeDurationSeconds != null
                      ? Math.max(1, Math.round(offer.routeDurationSeconds / 60))
                      : null;

                  return (
                    <View
                      key={offer.offerId || offer.id}
                      style={[
                        styles.offerCard,
                        {
                          backgroundColor: theme.colors.white,
                          borderColor: theme.colors.border,
                          borderRadius: theme.radii.default,
                        },
                      ]}
                    >
                      <View style={styles.providerHeadRow}>
                        <Avatar name={providerName} src={offer.avatarUrl} size="md" />
                        <View style={styles.flex1}>
                          <AppText
                            variant="bodyMedium"
                            weight={theme.fontWeights.extrabold}
                            numberOfLines={1}
                          >
                            {providerName}
                          </AppText>
                          <AppText variant="caption" tone="subtext" numberOfLines={1}>
                            {offer.ratingAvg != null ? `★ ${offer.ratingAvg.toFixed(1)}` : '★ Mới'} ·{' '}
                            {offer.ratingCount} đánh giá · {distanceLabel}
                          </AppText>
                        </View>
                        <StatusBadge label="Đồng ý" tone="success" />
                      </View>

                      <View style={styles.offerMetricsRow}>
                        <View style={styles.etaColumn}>
                          {offer.estimatedArrivalMinutes != null ? (
                            <View style={styles.metricLine}>
                              <Feather name="clock" size={13} color={theme.colors.subtext} />
                              <AppText variant="caption" tone="subtext">
                                Thợ dự kiến: {offer.estimatedArrivalMinutes} phút
                              </AppText>
                            </View>
                          ) : null}
                          {routeMinutes != null ? (
                            <View style={styles.metricLine}>
                              <Feather name="navigation" size={13} color={theme.colors.subtext} />
                              <AppText variant="caption" tone="subtext">
                                Lộ trình Mapbox: ~{routeMinutes} phút
                              </AppText>
                            </View>
                          ) : null}
                        </View>

                        <AppText
                          variant="bodyMedium"
                          tone="primary"
                          weight={theme.fontWeights.extrabold}
                        >
                          {offer.estimatedMin != null && offer.estimatedMax != null
                            ? `${formatVnd(offer.estimatedMin)} – ${formatVnd(offer.estimatedMax)}`
                            : offer.estimatedMin != null
                              ? formatVnd(offer.estimatedMin)
                              : 'Chưa báo'}
                        </AppText>
                      </View>

                      {offer.note ? (
                        <AppText variant="caption" tone="subtext" numberOfLines={2}>
                          Ghi chú: {offer.note}
                        </AppText>
                      ) : null}

                      <View style={styles.offerBtnsRow}>
                        <Button
                          title="Xem chi tiết"
                          variant="secondary"
                          size="sm"
                          onPress={() => setDetailOffer(offer)}
                          style={styles.flex1}
                        />
                        <Button
                          title="Chọn thợ"
                          size="sm"
                          disabled={selectOffer.isPending}
                          onPress={() => setConfirmOffer(offer)}
                          style={styles.flex1}
                        />
                      </View>
                    </View>
                  );
                })}
              </View>
            </View>
          ) : (
            <View
              style={[
                styles.waitingOffers,
                {
                  backgroundColor: theme.colors.gray,
                  borderRadius: theme.radii.default,
                },
              ]}
            >
              <View
                style={[
                  styles.waitingRing,
                  { backgroundColor: theme.colors.primaryLight },
                ]}
              >
                <Feather name="tool" size={20} color={theme.colors.primary} />
              </View>
              <View style={styles.flex1}>
                <AppText variant="bodyMedium" weight={theme.fontWeights.bold}>
                  Đang chờ thợ phản hồi
                </AppText>
                <AppText variant="caption" tone="subtext">
                  {totalProviders > 0
                    ? `Yêu cầu đã được gửi đến ${totalProviders} thợ phù hợp trong bán kính ${currentRadiusKm} km.`
                    : `Hiện chưa có thợ trực tuyến khả dụng trong bán kính ${currentRadiusKm} km.`}
                </AppText>
              </View>
            </View>
          )}

          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/customer/bookings'))}
            accessibilityRole="button"
            style={styles.sheetFooterLink}
          >
              <AppText variant="caption" tone="primary" weight={theme.fontWeights.bold}>
                Về trang Đơn của tôi
              </AppText>
            </Pressable>
            </ScrollView>
          </Animated.View>
        </View>
      </View>

      {/* Request Summary Modal */}
      <Modal
        visible={summaryOpen}
        transparent
        statusBarTranslucent
        navigationBarTranslucent
        animationType="slide"
        onRequestClose={() => {
          if (summaryLightboxIndex !== null) {
            setSummaryLightboxIndex(null);
          } else {
            setSummaryOpen(false);
          }
        }}
      >
        <View style={[styles.modalBackdrop, modalBackdropInsetsStyle]}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.colors.surface, borderRadius: theme.radii.lg },
            ]}
          >
            <View style={styles.modalHeader}>
              <AppText variant="h3" weight={theme.fontWeights.extrabold}>
                Thông tin yêu cầu cứu hộ
              </AppText>
              <Pressable onPress={() => setSummaryOpen(false)} hitSlop={8}>
                <Feather name="x" size={22} color={theme.colors.text} />
              </Pressable>
            </View>
            <ScrollView
              contentContainerStyle={styles.modalBody}
              showsVerticalScrollIndicator={false}
            >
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
              {normalizedBookingMedia.length > 0 ? (
                <View style={styles.summaryRow}>
                  <AppText variant="label" tone="subtext">
                    HÌNH ẢNH / VIDEO ({normalizedBookingMedia.length})
                  </AppText>
                  <MediaGallery
                    items={normalizedBookingMedia}
                    onSelectIndex={setSummaryLightboxIndex}
                  />
                </View>
              ) : null}
            </ScrollView>
            <Button title="Đóng" onPress={() => setSummaryOpen(false)} fullWidth />
          </View>
          {summaryLightboxIndex !== null ? (
            <MediaLightboxOverlay
              items={normalizedBookingMedia}
              index={summaryLightboxIndex}
              onChangeIndex={setSummaryLightboxIndex}
              onClose={() => setSummaryLightboxIndex(null)}
            />
          ) : null}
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
            ? `Bạn muốn chọn ${confirmOffer.businessName || confirmOffer.fullName || 'thợ này'} thực hiện đơn cứu hộ? Sau khi xác nhận, hệ thống sẽ kết nối trực tiếp hai bên.`
            : ''
        }
        confirmLabel="Xác nhận chọn thợ"
        cancelLabel="Xem lại danh sách"
        loading={selectOffer.isPending}
        onConfirm={() => {
          void handleConfirmSelectOffer();
        }}
        onClose={() => setConfirmOffer(null)}
      />

      {/* Cancel Booking Modal */}
      <Modal
        visible={cancelOpen}
        transparent
        statusBarTranslucent
        navigationBarTranslucent
        animationType="fade"
        onRequestClose={() => {
          setCancelOpen(false);
          setCancelKeyboardVisible(false);
          setCancelReason('');
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={[
            styles.modalBackdrop,
            modalBackdropInsetsStyle,
            {
              paddingBottom:
                cancelOpen && cancelKeyboardVisible ? 14 : insets.bottom + 14,
            },
          ]}
        >
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.colors.surface, borderRadius: theme.radii.lg },
            ]}
          >
            <AppText variant="h3" weight={theme.fontWeights.extrabold}>
              Hủy đơn cứu hộ
            </AppText>
            <ScrollView
              contentContainerStyle={styles.modalBody}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <AppText variant="body" tone="subtext">
                Bạn có chắc chắn muốn hủy yêu cầu cứu hộ đang tìm thợ này không?
              </AppText>
              <Input
                label="Lý do hủy đơn (không bắt buộc)"
                placeholder="Ví dụ: Đã tự xử lý được sự cố"
                value={cancelReason}
                onChangeText={setCancelReason}
                maxLength={300}
                returnKeyType="done"
              />
            </ScrollView>
            <View style={styles.modalActions}>
              <Button
                title="Tiếp tục tìm thợ"
                variant="secondary"
                onPress={() => {
                  setCancelOpen(false);
                  setCancelKeyboardVisible(false);
                  setCancelReason('');
                }}
                style={styles.flex1}
              />
              <Button
                title="Xác nhận hủy đơn"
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
  screenRoot: {
    flex: 1,
  },
  flowStepBar: {
    flexDirection: 'row',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  flowStep: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
  },
  stepNode: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchLayout: {
    flex: 1,
    position: 'relative',
  },
  fullMap: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    height: undefined,
  },
  searchBanner: {
    position: 'absolute',
    top: 12,
    left: 12,
    right: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    zIndex: 8,
  },
  draggableSheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
    borderTopWidth: 1,
    zIndex: 12,
    overflow: 'hidden',
  },
  sheetHandle: {
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingTop: 6,
  },
  handlePill: {
    width: 44,
    height: 4,
    borderRadius: 99,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 14,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sheetScroll: {
    flex: 1,
  },
  sheetScrollContent: {
    padding: 14,
    gap: 12,
    paddingBottom: 24,
  },
  sheetBooking: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 4,
  },
  sheetBookingHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  inlineIconTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  inlineBtnLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  statBox: {
    flex: 1,
    padding: 12,
    alignItems: 'center',
    gap: 2,
  },
  searchRoundBox: {
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
  roundRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  countdownBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
  },
  maxRoundNotice: {
    gap: 8,
  },
  offersSection: {
    gap: 10,
  },
  sheetSubhead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  offersList: {
    gap: 10,
  },
  offerCard: {
    borderWidth: 1,
    padding: 14,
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
    gap: 10,
    flexWrap: 'wrap',
  },
  etaColumn: {
    gap: 3,
  },
  metricLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  offerBtnsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  waitingOffers: {
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  waitingRing: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetFooterLink: {
    alignSelf: 'center',
    paddingVertical: 4,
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
