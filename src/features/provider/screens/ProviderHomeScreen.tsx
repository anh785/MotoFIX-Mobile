import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { normalizeApiError } from '@/api/errorHandler';
import { Header, Screen, type ScreenScrollRef } from '@/components/layout';
import {
  AppText,
  Avatar,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingIndicator,
  Skeleton,
  StatusBadge,
  useToast,
} from '@/components/ui';
import { useActiveBooking } from '@/features/bookings/hooks/useActiveBooking';
import { useAppTheme } from '@/theme';
import {
  formatCountdownSeconds,
  formatDateTimeShort,
  formatDistanceMeters,
  formatRouteDuration,
  formatTimeClock,
  formatVnd,
  parseBackendDateTime,
} from '@/utils/formatters';
import { useTabDoubleTapRefresh } from '@/utils/tabRefreshBus';
import { ProviderOnlineSwitch } from '../components/ProviderOnlineSwitch';
import {
  isNonTerminalActiveBooking,
  useAcceptedOffers,
  useIncomingOffers,
  useProviderProfile,
  useToggleProviderActiveMutation,
} from '../hooks/useProviderData';
import {
  getBackgroundLocationStatus,
  requestBackgroundLocationPermission,
  startBackgroundLocationTask,
  type BackgroundLocationPermissionStatus,
} from '../services/providerBackgroundLocation';
import {
  providerLocationService,
  useProviderLocationState,
} from '../services/providerLocationService';

export function ProviderHomeScreen() {
  const { theme } = useAppTheme();
  const { showToast } = useToast();
  const router = useRouter();

  const profileQuery = useProviderProfile();
  const activeBookingQuery = useActiveBooking();
  const profile = profileQuery.data;
  const activeBooking = activeBookingQuery.data;
  const hasActiveJob = isNonTerminalActiveBooking(activeBooking);

  const incomingQuery = useIncomingOffers(Boolean(profile));
  const acceptedQuery = useAcceptedOffers(Boolean(profile));
  const toggleActive = useToggleProviderActiveMutation();
  const gpsState = useProviderLocationState();

  const [toggleError, setToggleError] = useState<string | null>(null);
  const [pendingToggleTarget, setPendingToggleTarget] = useState<boolean | null>(null);
  const [bgPermStatus, setBgPermStatus] = useState<BackgroundLocationPermissionStatus | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const incomingOffers = incomingQuery.data ?? [];
  const acceptedOffers = acceptedQuery.data ?? [];

  useEffect(() => {
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, []);

  const validIncomingOffers = incomingOffers.filter((offer) => {
    const expMs = parseBackendDateTime(offer.expiresAt);
    if (!expMs) return true;
    return expMs > nowMs;
  });

  useEffect(() => {
    if (incomingOffers.length > 0 && validIncomingOffers.length < incomingOffers.length) {
      void incomingQuery.refetch();
      void acceptedQuery.refetch();
    }
  }, [incomingOffers.length, validIncomingOffers.length, incomingQuery, acceptedQuery]);

  const isApproved = profile?.approvalStatus === 'APPROVED';
  const isOnline = Boolean(profile?.isActive);

  useEffect(() => {
    if (!isOnline && !hasActiveJob) return;
    let active = true;
    void getBackgroundLocationStatus().then((status) => {
      if (active) setBgPermStatus(status);
    });
    return () => {
      active = false;
    };
  }, [isOnline, hasActiveJob]);

  const handleRequestBgLocation = async () => {
    const status = await requestBackgroundLocationPermission();
    setBgPermStatus(status);
    if (status.backgroundGranted) {
      await startBackgroundLocationTask(
        activeBooking?.status === 'PROVIDER_EN_ROUTE' ? 'EN_ROUTE' : 'IDLE_ONLINE',
      );
      showToast('Đã bật cập nhật vị trí GPS chạy nền', 'success');
    } else if (!status.canAskAgain) {
      void Linking.openSettings();
    }
  };

  const handleToggleOnline = async (nextVal: boolean) => {
    if (!profile) return;
    setToggleError(null);
    if (nextVal && !isApproved) {
      setToggleError(
        profile.approvalStatus === 'REJECTED'
          ? 'Hồ sơ thợ đã bị từ chối. Vui lòng cập nhật lại hồ sơ để được xét duyệt.'
          : 'Chỉ hồ sơ Đã phê duyệt (APPROVED) mới được phép bật nhận đơn.',
      );
      return;
    }

    setPendingToggleTarget(nextVal);
    try {
      await toggleActive.mutateAsync({
        nextActive: nextVal,
        hasActiveBooking: hasActiveJob,
      });
      if (nextVal) {
        const bgStatus = await requestBackgroundLocationPermission();
        setBgPermStatus(bgStatus);
        if (bgStatus.backgroundGranted) {
          void startBackgroundLocationTask(
            activeBooking?.status === 'PROVIDER_EN_ROUTE' ? 'EN_ROUTE' : 'IDLE_ONLINE',
          );
        }
      }
      showToast(
        nextVal ? 'Đã bật trạng thái sẵn sàng nhận đơn' : 'Đã tắt trạng thái nhận đơn',
        'success',
      );
    } catch (err) {
      const msg = normalizeApiError(err).message;
      setToggleError(msg || 'Không thể thay đổi trạng thái nhận đơn.');
    } finally {
      setPendingToggleTarget(null);
    }
  };

  const handleManualSyncGps = async () => {
    setToggleError(null);
    try {
      await providerLocationService.syncNow({ forceFresh: true });
      showToast('Đã cập nhật tọa độ GPS lên hệ thống', 'success');
    } catch (err) {
      const msg = normalizeApiError(err).message;
      setToggleError(msg || 'Không thể cập nhật GPS lúc này.');
    }
  };

  const scrollRef = useRef<ScreenScrollRef | null>(null);

  const handleRefreshAll = useCallback(() => {
    void profileQuery.refetch();
    void activeBookingQuery.refetch();
    void incomingQuery.refetch();
    void acceptedQuery.refetch();
  }, [profileQuery, activeBookingQuery, incomingQuery, acceptedQuery]);

  const handleDoubleTapRefresh = useCallback(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: true });
    handleRefreshAll();
  }, [handleRefreshAll]);

  useTabDoubleTapRefresh('provider:index', handleDoubleTapRefresh);

  return (
    <Screen
      edges={['top', 'left', 'right']}
      scrollRef={scrollRef}
      header={<Header showBrand brandTheme="provider" subtitle="ĐỐI TÁC THỢ" />}
      scrollProps={{
        refreshControl: (
          <RefreshControl
            refreshing={
              profileQuery.isFetching ||
              incomingQuery.isFetching ||
              acceptedQuery.isFetching
            }
            onRefresh={handleRefreshAll}
            tintColor={theme.colors.primary}
            colors={[theme.colors.primary]}
          />
        ),
      }}
    >
      <View testID="provider-home-screen" style={styles.container}>
        <View style={styles.pageHead}>
          <AppText variant="h1">Yêu cầu cứu hộ</AppText>
          <AppText variant="body" tone="subtext">
            Quản lý trạng thái sẵn sàng và phản hồi yêu cầu cứu hộ từ khách hàng.
          </AppText>
        </View>

        {profileQuery.isLoading ? (
          <Card padding="md" style={{ gap: 12 }}>
            <Skeleton width="55%" height={22} />
            <Skeleton width="100%" height={80} />
            <Skeleton width="100%" height={44} />
          </Card>
        ) : profileQuery.isError ? (
          <Card padding="md">
            <ErrorState
              title="Không thể tải hồ sơ thợ"
              description={normalizeApiError(profileQuery.error).message}
              onRetry={() => {
                void profileQuery.refetch();
              }}
            />
          </Card>
        ) : !profile ? (
          <Card padding="md">
            <EmptyState
              icon={<Feather name="tool" size={30} color={theme.colors.primary} />}
              title="Chưa có hồ sơ thợ sửa xe"
              description="Hoàn tất hồ sơ cơ sở và giấy tờ xác minh để bắt đầu nhận yêu cầu cứu hộ."
              actionLabel="Tạo hồ sơ thợ"
              onAction={() => router.push('/provider/provider-profile')}
            />
          </Card>
        ) : (
          <>
            <Card
              padding="md"
              style={[
                styles.availabilityCard,
                isOnline && {
                  borderColor: theme.colors.successBorder,
                },
              ]}
            >
              <View style={styles.switchRow}>
                <View
                  style={[
                    styles.statusCircle,
                    {
                      backgroundColor: isOnline
                        ? theme.colors.successLight
                        : theme.colors.gray,
                    },
                  ]}
                >
                  <Feather
                    name={isOnline ? 'check-circle' : 'clock'}
                    size={20}
                    color={isOnline ? theme.colors.success : theme.colors.subtext}
                  />
                </View>

                <View style={styles.flex1}>
                  <AppText variant="h3">
                    {pendingToggleTarget === true
                      ? 'Đang bật nhận đơn...'
                      : pendingToggleTarget === false
                        ? 'Đang tắt nhận đơn...'
                        : isOnline
                          ? 'Đang bật nhận đơn'
                          : 'Đang tắt nhận đơn'}
                  </AppText>
                  <AppText variant="caption" tone="subtext">
                    {pendingToggleTarget === true
                      ? 'Đang cập nhật vị trí GPS để kích hoạt nhận đơn...'
                      : pendingToggleTarget === false
                        ? 'Đang đồng bộ tắt trạng thái trực tuyến...'
                        : isOnline
                          ? 'Bạn đang trực tuyến và có thể nhận yêu cầu cứu hộ mới phù hợp bán kính.'
                          : isApproved
                            ? 'Bật công tắc bên cạnh để cập nhật GPS và bắt đầu nhận yêu cầu mới.'
                            : 'Chỉ hồ sơ Đã phê duyệt (APPROVED) mới được phép bật nhận đơn.'}
                  </AppText>
                </View>

                <ProviderOnlineSwitch
                  isOnline={isOnline}
                  pendingTarget={pendingToggleTarget}
                  disabled={!isOnline && !isApproved}
                  onToggle={(val) => {
                    void handleToggleOnline(val);
                  }}
                />
              </View>

              <View style={[styles.gpsBar, { borderTopColor: theme.colors.borderSubtle }]}>
                <View style={styles.gpsInfoRow}>
                  <Feather
                    name="crosshair"
                    size={15}
                    color={
                      isOnline
                        ? gpsState.isStale
                          ? theme.colors.warningText
                          : theme.colors.success
                        : theme.colors.subtext
                    }
                  />
                  <AppText
                    variant="caption"
                    weight={
                      isOnline && (gpsState.lastSyncedAtMs || gpsState.isStale)
                        ? theme.fontWeights.bold
                        : theme.fontWeights.regular
                    }
                    style={{
                      flex: 1,
                      color: isOnline
                        ? gpsState.lastSyncedAtMs && !gpsState.isStale
                          ? theme.colors.success
                          : theme.colors.warningText
                        : theme.colors.subtext,
                    }}
                  >
                    {isOnline
                      ? gpsState.syncing
                        ? 'Đang lấy mẫu GPS...'
                        : gpsState.lastSyncedAtMs
                          ? `GPS cập nhật lúc ${formatTimeClock(gpsState.lastSyncedAtMs)} · Sai số ~${Math.round(gpsState.accuracyM ?? 0)} m`
                          : 'Đang chờ tọa độ GPS hợp lệ...'
                      : 'GPS chỉ cập nhật khi bạn bật nhận đơn (độ chính xác ≤ 200 m).'}
                  </AppText>
                </View>

                {isOnline ? (
                  <Button
                    title="Cập nhật GPS ngay"
                    variant="secondary"
                    size="sm"
                    loading={gpsState.syncing}
                    onPress={() => {
                      void handleManualSyncGps();
                    }}
                  />
                ) : null}
              </View>

              {(isOnline || hasActiveJob) && bgPermStatus && !bgPermStatus.backgroundGranted ? (
                <View
                  style={[
                    styles.alertBox,
                    {
                      backgroundColor: theme.colors.warningLight,
                      borderColor: theme.colors.warningBorder,
                      borderRadius: theme.radii.default,
                    },
                  ]}
                >
                  <AppText variant="caption" style={{ color: theme.colors.warningText }}>
                    Cấp quyền vị trí chạy nền (&quot;Luôn cho phép&quot;) để tiếp tục cập nhật GPS khi khóa màn hình hoặc mở bản đồ dẫn đường.
                  </AppText>
                  <Pressable onPress={() => void handleRequestBgLocation()}>
                    <AppText variant="caption" weight={theme.fontWeights.bold} tone="primaryDark">
                      {bgPermStatus.canAskAgain ? 'Cấp quyền vị trí nền →' : 'Mở Cài đặt →'}
                    </AppText>
                  </Pressable>
                </View>
              ) : null}

              {!isApproved ? (
                <View
                  style={[
                    styles.alertBox,
                    {
                      backgroundColor:
                        profile.approvalStatus === 'REJECTED'
                          ? theme.colors.errorLight
                          : theme.colors.warningLight,
                      borderColor:
                        profile.approvalStatus === 'REJECTED'
                          ? theme.colors.errorBorder
                          : theme.colors.warningBorder,
                      borderRadius: theme.radii.default,
                    },
                  ]}
                >
                  <AppText
                    variant="caption"
                    style={{
                      color:
                        profile.approvalStatus === 'REJECTED'
                          ? theme.colors.error
                          : theme.colors.warningText,
                    }}
                  >
                    {profile.approvalStatus === 'REJECTED'
                      ? `Hồ sơ bị từ chối: ${profile.rejectionReason || 'Cần cập nhật lại thông tin.'}`
                      : 'Hồ sơ đang chờ Admin xét duyệt. Chỉ hồ sơ Đã phê duyệt (APPROVED) mới được phép bật nhận đơn.'}
                  </AppText>
                  <Pressable onPress={() => router.push('/provider/provider-profile')}>
                    <AppText variant="caption" weight={theme.fontWeights.bold} tone="primaryDark">
                      Xem / cập nhật hồ sơ thợ →
                    </AppText>
                  </Pressable>
                </View>
              ) : null}

              {toggleError || gpsState.errorMessage ? (
                <View
                  style={[
                    styles.alertBox,
                    {
                      backgroundColor: theme.colors.errorLight,
                      borderColor: theme.colors.errorBorder,
                      borderRadius: theme.radii.default,
                    },
                  ]}
                >
                  <AppText variant="caption" tone="error">
                    {toggleError || gpsState.errorMessage}
                  </AppText>
                  {gpsState.permissionDenied && !gpsState.canAskAgain ? (
                    <Pressable onPress={() => void Linking.openSettings()}>
                      <AppText variant="caption" weight={theme.fontWeights.bold} tone="primaryDark">
                        Mở cài đặt quyền vị trí
                      </AppText>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}

              {isOnline && gpsState.isStale && gpsState.lastSyncedAtMs ? (
                <View
                  style={[
                    styles.alertBox,
                    {
                      backgroundColor: theme.colors.warningLight,
                      borderColor: theme.colors.warningBorder,
                      borderRadius: theme.radii.default,
                    },
                  ]}
                >
                  <AppText variant="caption" style={{ color: theme.colors.warningText }}>
                    Tín hiệu GPS đã quá 2 phút chưa được làm mới. Hãy bấm “Cập nhật GPS ngay” để tiếp tục nhận đơn gần bạn.
                  </AppText>
                </View>
              ) : null}
            </Card>

            {activeBooking && hasActiveJob ? (
              <Card
                padding="md"
                style={[
                  styles.activeJobBanner,
                  {
                    backgroundColor: theme.colors.primaryLight,
                    borderColor: theme.colors.primaryBorder,
                  },
                ]}
              >
                <View style={styles.activeJobRow}>
                  <View
                    style={[
                      styles.statusIconBox,
                      {
                        backgroundColor: theme.colors.primary,
                        borderRadius: theme.radii.default,
                      },
                    ]}
                  >
                    <Feather name="tool" size={18} color={theme.colors.white} />
                  </View>
                  <View style={styles.flex1}>
                    <AppText variant="bodyMedium" weight={theme.fontWeights.bold} tone="primaryDark">
                      Công việc đang xử lý
                    </AppText>
                    <AppText variant="caption" tone="subtext">
                      {[activeBooking.vehicleBrand, activeBooking.vehicleModel]
                        .filter(Boolean)
                        .join(' ') || 'Xe máy cứu hộ'}
                    </AppText>
                  </View>
                  <Button
                    title="Vào công việc"
                    size="sm"
                    onPress={() =>
                      router.push({
                        pathname: '/provider/bookings/[bookingId]',
                        params: { bookingId: activeBooking.id },
                      })
                    }
                  />
                </View>
              </Card>
            ) : null}

            <View style={styles.statsRow}>
              <Card padding="md" style={styles.statCard}>
                <AppText variant="h2" tone="primary">
                  {validIncomingOffers.length}
                </AppText>
                <AppText variant="caption" tone="subtext">
                  Yêu cầu mới
                </AppText>
              </Card>
              <Card padding="md" style={styles.statCard}>
                <AppText variant="h2" tone="success">
                  {acceptedOffers.length}
                </AppText>
                <AppText variant="caption" tone="subtext">
                  Đã đồng ý
                </AppText>
              </Card>
            </View>

            <View style={styles.sectionHeader}>
              <AppText variant="h3">Yêu cầu cứu hộ mới</AppText>
              <StatusBadge label={`${validIncomingOffers.length} đang chờ`} tone="primary" />
            </View>

            {incomingQuery.isLoading ? (
              <Card padding="md">
                <LoadingIndicator message="Đang tải danh sách yêu cầu..." />
              </Card>
            ) : incomingQuery.isError ? (
              <Card padding="md">
                <ErrorState
                  title="Không thể tải yêu cầu mới"
                  description={normalizeApiError(incomingQuery.error).message}
                  onRetry={() => {
                    void incomingQuery.refetch();
                  }}
                />
              </Card>
            ) : validIncomingOffers.length === 0 ? (
              <Card padding="md">
                <EmptyState
                  icon={<Feather name="inbox" size={28} color={theme.colors.subtext} />}
                  title="Chưa có yêu cầu cứu hộ mới"
                  description={
                    isOnline
                      ? 'Hệ thống sẽ thông báo ngay khi có khách hàng gặp sự cố trong bán kính phục vụ.'
                      : 'Hãy bật trạng thái nhận đơn ở phía trên để nhận yêu cầu cứu hộ.'
                  }
                />
              </Card>
            ) : (
              validIncomingOffers.map((offer) => {
                const expMs = parseBackendDateTime(offer.expiresAt);
                const remSec = expMs ? Math.max(0, Math.ceil((expMs - nowMs) / 1000)) : null;
                const vehicle =
                  [offer.vehicleBrand, offer.vehicleModel].filter(Boolean).join(' ') ||
                  'Xe máy cứu hộ';
                const distance = formatDistanceMeters(offer.distanceM);
                const duration = formatRouteDuration(offer.routeDurationSeconds);

                return (
                  <Card key={offer.offerId} padding="md" style={styles.offerCard}>
                    <View style={styles.offerTop}>
                      <Avatar
                        name={offer.customerName || 'Khách hàng'}
                        src={offer.customerAvatarUrl}
                        size="md"
                      />
                      <View style={styles.flex1}>
                        <AppText variant="bodyMedium" weight={theme.fontWeights.bold}>
                          {vehicle}
                        </AppText>
                        <AppText variant="caption" tone="subtext">
                          {offer.customerName || 'Khách hàng MotoFix'} · Nhận lúc{' '}
                          {formatDateTimeShort(offer.sentAt)}
                        </AppText>
                      </View>
                      <StatusBadge label="Chờ phản hồi" tone="warning" />
                    </View>

                    <AppText variant="body" numberOfLines={2}>
                      {offer.problemDescription || 'Cần hỗ trợ cứu hộ xe máy'}
                    </AppText>

                    {offer.address ? (
                      <View style={styles.metaLine}>
                        <Feather name="map-pin" size={14} color={theme.colors.primary} />
                        <AppText variant="caption" tone="subtext" style={styles.flex1}>
                          {offer.address}
                        </AppText>
                      </View>
                    ) : null}

                    <View style={styles.offerMetaRow}>
                      <AppText variant="caption" tone="subtext">
                        {[distance, duration].filter(Boolean).join(' · ') || 'Đang tính khoảng cách'}
                      </AppText>
                      {remSec != null ? (
                        <AppText variant="caption" weight={theme.fontWeights.bold} tone="error">
                          Còn {formatCountdownSeconds(remSec)}
                        </AppText>
                      ) : null}
                    </View>

                    <Button
                      title="Xem chi tiết"
                      onPress={() =>
                        router.push({
                          pathname: '/provider/offers/[offerId]',
                          params: { offerId: offer.offerId },
                        })
                      }
                      fullWidth
                    />
                  </Card>
                );
              })
            )}

            {acceptedOffers.length > 0 ? (
              <>
                <View style={styles.sectionHeader}>
                  <AppText variant="h3">Đang chờ khách lựa chọn</AppText>
                  <StatusBadge label={`${acceptedOffers.length} đã đồng ý`} tone="success" />
                </View>

                {acceptedOffers.map((offer) => {
                  const vehicle =
                    [offer.vehicleBrand, offer.vehicleModel].filter(Boolean).join(' ') ||
                    'Xe máy cứu hộ';
                  return (
                    <Card key={offer.offerId} padding="md" style={styles.offerCard}>
                      <View style={styles.offerTop}>
                        <View
                          style={[
                            styles.statusIconBox,
                            {
                              backgroundColor: theme.colors.successLight,
                              borderRadius: theme.radii.default,
                            },
                          ]}
                        >
                          <Feather name="check" size={18} color={theme.colors.success} />
                        </View>
                        <View style={styles.flex1}>
                          <AppText variant="bodyMedium" weight={theme.fontWeights.bold}>
                            {vehicle}
                          </AppText>
                          <AppText variant="caption" tone="subtext">
                            {formatVnd(offer.estimatedMin)} – {formatVnd(offer.estimatedMax)} · Dự kiến{' '}
                            {offer.estimatedArrivalMinutes ?? '—'} phút
                          </AppText>
                        </View>
                        <StatusBadge label="Chờ khách chọn" tone="success" />
                      </View>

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
                  );
                })}
              </>
            ) : null}

            <Card padding="md" style={styles.eligibilityCard}>
              <AppText variant="h3">Điều kiện nhận đơn</AppText>
              <View style={styles.checkRow}>
                <Feather
                  name={isApproved && profile.businessName ? 'check-circle' : 'circle'}
                  size={16}
                  color={isApproved && profile.businessName ? theme.colors.success : theme.colors.subtext}
                />
                <AppText variant="caption" style={styles.flex1}>
                  Hồ sơ cơ sở được duyệt (APPROVED)
                </AppText>
              </View>
              <View style={styles.checkRow}>
                <Feather
                  name={isOnline && !hasActiveJob ? 'check-circle' : 'circle'}
                  size={16}
                  color={isOnline && !hasActiveJob ? theme.colors.success : theme.colors.subtext}
                />
                <AppText variant="caption" style={styles.flex1}>
                  Đang bật sẵn sàng nhận đơn và không có đơn đang xử lý
                </AppText>
              </View>
              <View style={styles.checkRow}>
                <Feather
                  name={isOnline && !gpsState.isStale ? 'check-circle' : 'circle'}
                  size={16}
                  color={isOnline && !gpsState.isStale ? theme.colors.success : theme.colors.subtext}
                />
                <AppText variant="caption" style={styles.flex1}>
                  GPS được làm mới trong 2 phút gần nhất (sai số ≤ 200 m)
                </AppText>
              </View>
            </Card>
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
  availabilityCard: {
    gap: 12,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  statusCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  statusIconBox: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  flex1: {
    flex: 1,
  },
  gpsBar: {
    borderTopWidth: 1,
    paddingTop: 10,
    gap: 8,
  },
  gpsInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  alertBox: {
    borderWidth: 1,
    padding: 10,
    gap: 6,
  },
  activeJobBanner: {
    borderWidth: 1,
  },
  activeJobRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  statCard: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 2,
  },
  offerCard: {
    gap: 10,
  },
  offerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  metaLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  offerMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  eligibilityCard: {
    gap: 8,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});
