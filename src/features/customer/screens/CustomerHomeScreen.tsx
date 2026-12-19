import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback, useRef, type ComponentProps } from 'react';
import { Image, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { normalizeApiError } from '@/api/errorHandler';
import { Header, Screen, type ScreenScrollRef } from '@/components/layout';
import {
  AppText,
  Button,
  Card,
  ErrorState,
  LoadingIndicator,
  StatusBadge,
  useToast,
} from '@/components/ui';
import { useCurrentUserProfile } from '@/features/auth/hooks/useCurrentUserProfile';
import { useActiveBooking, useActiveBookingSync } from '@/features/bookings/hooks/useActiveBooking';
import { useRescueDraftStore } from '@/features/bookings/stores/rescueDraftStore';
import { useAuthStore } from '@/stores/authStore';
import { useAppTheme } from '@/theme';
import { BOOKING_STATUS_META } from '@/types/booking';
import { useTabDoubleTapRefresh } from '@/utils/tabRefreshBus';

type FeatherIconName = ComponentProps<typeof Feather>['name'];

interface CommonIssueItem {
  id: string;
  title: string;
  presetText: string;
  icon: FeatherIconName;
}

const COMMON_ISSUES: CommonIssueItem[] = [
  {
    id: 'flat-tire',
    title: 'Xẹp lốp',
    presetText: 'Xe bị xẹp lốp / thủng lốp, cần vá hoặc thay ruột tại chỗ.',
    icon: 'disc',
  },
  {
    id: 'wont-start',
    title: 'Đề không nổ',
    presetText: 'Xe đề không nổ, nghi hết ắc quy hoặc lỗi hệ thống đề.',
    icon: 'battery-charging',
  },
  {
    id: 'engine-stall',
    title: 'Chết máy',
    presetText: 'Xe bị chết máy giữa đường, không khởi động lại được.',
    icon: 'power',
  },
  {
    id: 'brake-issue',
    title: 'Phanh có vấn đề',
    presetText: 'Phanh xe gặp sự cố (kẹt phanh / mất phanh), không thể chạy tiếp.',
    icon: 'alert-circle',
  },
];

const PROCESS_STEPS: { title: string; desc: string; icon: FeatherIconName }[] = [
  {
    title: '01. Gửi yêu cầu',
    desc: 'Cung cấp vị trí và mô tả sự cố của xe.',
    icon: 'map-pin',
  },
  {
    title: '02. Chọn thợ sửa xe',
    desc: 'Lựa chọn thợ phù hợp với nhu cầu của bạn.',
    icon: 'users',
  },
  {
    title: '03. Sửa chữa và thanh toán',
    desc: 'Xác nhận báo giá, sửa chữa và hoàn tất đơn.',
    icon: 'tool',
  },
];

function extractShortName(fullName?: string | null): string {
  const trimmed = fullName?.trim();
  if (!trimmed) return 'bạn';
  return trimmed.split(/\s+/).slice(-2).join(' ');
}

/**
 * Customer Home Screen — mirrors MotoFIX-Frontend CustomerHomePage.tsx responsive mobile layout.
 * No Footer, no invented stats/banners/shortcuts.
 */
export function CustomerHomeScreen() {
  const { theme } = useAppTheme();
  const { showToast } = useToast();
  const router = useRouter();
  const scrollRef = useRef<ScreenScrollRef | null>(null);
  const sessionUser = useAuthStore((s) => s.user);
  const { data: profile } = useCurrentUserProfile();
  const setProblemDescription = useRescueDraftStore((s) => s.setProblemDescription);

  const {
    data: activeBooking,
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
  } = useActiveBooking(true);
  useActiveBookingSync();

  const fullName = profile?.fullName || sessionUser?.fullName || 'bạn';
  const shortName = extractShortName(fullName);
  const hasActiveBooking = Boolean(activeBooking);
  const statusMeta = activeBooking ? BOOKING_STATUS_META[activeBooking.status] : null;

  const handlePrimaryRescueClick = () => {
    if (activeBooking) {
      router.push(`/customer/bookings/${activeBooking.id}`);
      return;
    }
    setProblemDescription('');
    router.push('/customer/rescue');
  };

  const handleIssueClick = (issue: CommonIssueItem) => {
    if (activeBooking) {
      showToast('Bạn đang có một yêu cầu cứu hộ chưa hoàn tất.', 'info');
      router.push(`/customer/bookings/${activeBooking.id}`);
      return;
    }
    setProblemDescription(issue.presetText);
    router.push('/customer/rescue');
  };

  const handleDoubleTapRefresh = useCallback(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: true });
    void refetch();
  }, [refetch]);

  useTabDoubleTapRefresh('customer:index', handleDoubleTapRefresh);

  return (
    <Screen
      edges={['top', 'left', 'right']}
      scrollRef={scrollRef}
      header={<Header showBrand brandTheme="customer" subtitle="KHÁCH HÀNG" />}
      scrollProps={{
        refreshControl: (
          <RefreshControl
            refreshing={isFetching && !isLoading}
            onRefresh={() => {
              void refetch();
            }}
            tintColor={theme.colors.primary}
            colors={[theme.colors.primary]}
          />
        ),
      }}
    >
      <View testID="customer-home-screen" style={styles.container}>
        {/* Hero Greeting Card (matches FE .greeting) */}
        <Card padding="sm" style={styles.greetingCard}>
          <View style={styles.greetingRow}>
            <View style={styles.greetingCopy}>
              <AppText variant="h1" weight={theme.fontWeights.extrabold}>
                Chào {shortName}
                <AppText
                  variant="h1"
                  weight={theme.fontWeights.extrabold}
                  tone="primary"
                >
                  .
                </AppText>
              </AppText>
              <AppText variant="body" tone="subtext">
                Xe gặp vấn đề? MotoFix luôn sẵn sàng hỗ trợ bạn.
              </AppText>
            </View>
            <Image
              source={require('../../../../assets/images/rescue-rider.webp')}
              style={styles.heroImg}
              resizeMode="contain"
              accessibilityLabel="Minh họa cứu hộ xe máy MotoFix"
            />
          </View>
        </Card>

        {/* Active Booking Banner OR Primary Rescue CTA */}
        {isLoading ? (
          <Card padding="sm">
            <LoadingIndicator message="Đang kiểm tra đơn cứu hộ hiện tại..." />
          </Card>
        ) : isError ? (
          <Card padding="sm">
            <ErrorState
              title="Không thể kiểm tra đơn cứu hộ hiện tại"
              description={normalizeApiError(error).message}
              onRetry={() => {
                void refetch();
              }}
            />
          </Card>
        ) : activeBooking && statusMeta ? (
          <View
            style={[
              styles.activeCard,
              {
                backgroundColor: theme.colors.primaryLight,
                borderColor: theme.colors.primaryBorder,
                borderRadius: theme.radii.default,
              },
            ]}
          >
            <View style={styles.activeTop}>
              <AppText
                variant="caption"
                weight={theme.fontWeights.extrabold}
                style={[styles.activeLabel, { color: theme.colors.primaryDark }]}
              >
                ĐƠN CỨU HỘ ĐANG HOẠT ĐỘNG
              </AppText>
              <StatusBadge label={statusMeta.label} tone={statusMeta.tone} dot />
            </View>

            <AppText variant="bodyMedium" weight={theme.fontWeights.bold}>
              {activeBooking.vehicleBrand || activeBooking.vehicleModel
                ? `${activeBooking.vehicleBrand ?? ''} ${activeBooking.vehicleModel ?? ''}`.trim()
                : 'Yêu cầu cứu hộ xe máy'}
              {activeBooking.vehicleLicensePlate ? ` · ${activeBooking.vehicleLicensePlate}` : ''}
            </AppText>

            <AppText variant="caption" tone="subtext" numberOfLines={2}>
              {activeBooking.problemDescription}
              {activeBooking.address ? ` · ${activeBooking.address}` : ''}
            </AppText>

            <Button
              title="Theo dõi đơn cứu hộ"
              leftIcon={<Feather name="tool" size={16} color={theme.colors.white} />}
              onPress={() => router.push(`/customer/bookings/${activeBooking.id}`)}
              fullWidth
            />
          </View>
        ) : (
          <Button
            testID="customer-start-rescue-btn"
            title="Yêu cầu cứu hộ"
            size="lg"
            fullWidth
            leftIcon={<Feather name="tool" size={18} color={theme.colors.white} />}
            rightIcon={<Feather name="arrow-right" size={18} color={theme.colors.white} />}
            onPress={handlePrimaryRescueClick}
          />
        )}

        {/* Common Issues Presets (matches FE .sectionCard + .issueGrid) */}
        <Card padding="sm" style={styles.sectionCard}>
          <View style={styles.sectionHead}>
            <AppText variant="h3" weight={theme.fontWeights.extrabold}>
              Xe bạn gặp sự cố gì?
            </AppText>
            <AppText variant="body" tone="subtext">
              {hasActiveBooking
                ? 'Bạn đang có đơn cứu hộ hoạt động. Nhấn vào từng mục để theo dõi đơn hiện tại.'
                : 'Chọn nhóm sự cố thường gặp để xem mô tả gợi ý khi yêu cầu cứu hộ.'}
            </AppText>
          </View>

          <View style={styles.issueGrid}>
            {[COMMON_ISSUES.slice(0, 2), COMMON_ISSUES.slice(2, 4)].map((row, rowIdx) => (
              <View key={rowIdx} style={styles.issueRow}>
                {row.map((issue) => (
                  <Pressable
                    key={issue.id}
                    onPress={() => handleIssueClick(issue)}
                    disabled={isError}
                    accessibilityRole="button"
                    accessibilityLabel={issue.title}
                    style={({ pressed }) => [
                      styles.issueBtn,
                      {
                        backgroundColor: pressed ? theme.colors.primaryLight : theme.colors.white,
                        borderColor: pressed ? theme.colors.primary : theme.colors.border,
                        borderRadius: theme.radii.default,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.issueIconBox,
                        {
                          backgroundColor: theme.colors.primaryLight,
                          borderRadius: theme.radii.default,
                        },
                      ]}
                    >
                      <Feather name={issue.icon} size={19} color={theme.colors.primary} />
                    </View>
                    <AppText variant="bodyMedium" weight={theme.fontWeights.extrabold} numberOfLines={2}>
                      {issue.title}
                    </AppText>
                  </Pressable>
                ))}
              </View>
            ))}
          </View>
        </Card>

        {/* How It Works (matches FE .processBox) */}
        <Card padding="sm" style={styles.processCard}>
          <View style={styles.sectionHead}>
            <AppText variant="h3" weight={theme.fontWeights.extrabold}>
              Cứu hộ cùng Moto
              <AppText variant="h3" weight={theme.fontWeights.extrabold} tone="primary">
                Fix
              </AppText>
            </AppText>
            <AppText variant="body" tone="subtext">
              Chỉ với 3 bước đơn giản, bạn có thể kết nối với thợ sửa xe gần nhất.
            </AppText>
          </View>

          <View style={styles.stepsList}>
            {PROCESS_STEPS.map((step) => (
              <View key={step.title} style={styles.stepRow}>
                <View
                  style={[
                    styles.processIconBox,
                    {
                      backgroundColor: theme.colors.primaryLight,
                      borderRadius: theme.radii.default,
                    },
                  ]}
                >
                  <Feather name={step.icon} size={20} color={theme.colors.primary} />
                </View>
                <View style={styles.flex1}>
                  <AppText variant="bodyMedium" weight={theme.fontWeights.extrabold}>
                    {step.title}
                  </AppText>
                  <AppText variant="caption" tone="subtext">
                    {step.desc}
                  </AppText>
                </View>
              </View>
            ))}
          </View>

          <Image
            source={require('../../../../assets/images/rescue-repair.webp')}
            style={styles.processImg}
            resizeMode="contain"
            accessibilityLabel="Minh họa thợ sửa xe MotoFix"
          />
        </Card>

        {/* Support Box (matches FE .supportBox) */}
        <View
          style={[
            styles.supportBox,
            {
              backgroundColor: theme.colors.primaryLight,
              borderColor: theme.colors.primaryBorder,
              borderRadius: theme.radii.default,
            },
          ]}
        >
          <View style={styles.supportLeft}>
            <Feather name="headphones" size={30} color={theme.colors.primary} />
            <View style={styles.flex1}>
              <AppText variant="bodyMedium" weight={theme.fontWeights.extrabold}>
                Bạn cần thêm sự trợ giúp?
              </AppText>
              <AppText variant="caption" tone="subtext">
                Đội ngũ MotoFix luôn sẵn sàng lắng nghe và hỗ trợ bạn.
              </AppText>
            </View>
          </View>
          <Button
            title="Liên hệ hỗ trợ"
            variant="secondary"
            fullWidth
            onPress={() =>
              router.push({ pathname: '/customer/info/[topic]', params: { topic: 'contact' } })
            }
          />
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 16,
    paddingBottom: 16,
  },
  greetingCard: {},
  greetingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  greetingCopy: {
    flex: 1,
    gap: 6,
  },
  heroImg: {
    width: 112,
    height: 82,
  },
  activeCard: {
    borderWidth: 1,
    padding: 16,
    gap: 8,
  },
  activeTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  activeLabel: {
    fontSize: 11.5,
    letterSpacing: 0.7,
  },
  sectionCard: {
    gap: 14,
  },
  sectionHead: {
    gap: 4,
  },
  issueGrid: {
    gap: 10,
  },
  issueRow: {
    flexDirection: 'row',
    gap: 10,
  },
  issueBtn: {
    flex: 1,
    borderWidth: 1,
    padding: 14,
    gap: 9,
  },
  issueIconBox: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  processCard: {
    gap: 14,
  },
  stepsList: {
    gap: 12,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  processIconBox: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  processImg: {
    width: '68%',
    height: 150,
    alignSelf: 'center',
  },
  supportBox: {
    borderWidth: 1,
    padding: 16,
    gap: 14,
  },
  supportLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  flex1: {
    flex: 1,
  },
});
