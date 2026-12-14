import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { type ComponentProps } from 'react';
import { Image, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { normalizeApiError } from '@/api/errorHandler';
import { Header, Screen } from '@/components/layout';
import {
  AppText,
  Button,
  Card,
  ErrorState,
  LoadingIndicator,
  StatusBadge,
  useToast,
} from '@/components/ui';
import { useActiveBooking, useActiveBookingSync } from '@/features/bookings/hooks/useActiveBooking';
import { useRescueDraftStore } from '@/features/bookings/stores/rescueDraftStore';
import { useAuthStore } from '@/stores/authStore';
import { useAppTheme } from '@/theme';
import { BOOKING_STATUS_META } from '@/types/booking';
import { formatShortBookingCode } from '@/utils/formatters';

type FeatherIconName = ComponentProps<typeof Feather>['name'];

interface CommonIssueItem {
  id: string;
  label: string;
  description: string;
  icon: FeatherIconName;
}

const COMMON_ISSUES: CommonIssueItem[] = [
  {
    id: 'flat-tire',
    label: 'Thủng lốp / xì hơi',
    description: 'Xe bị thủng lốp hoặc xì hơi giữa đường, cần vá hoặc thay ruột/lốp.',
    icon: 'disc',
  },
  {
    id: 'engine-dead',
    label: 'Chết máy giữa đường',
    description: 'Xe đang chạy thì chết máy đột ngột, đề không nổ.',
    icon: 'alert-triangle',
  },
  {
    id: 'dead-battery',
    label: 'Hết bình ắc quy',
    description: 'Xe hết bình ắc quy, không đề được, cần kích bình hoặc thay bình.',
    icon: 'battery',
  },
  {
    id: 'broken-cable',
    label: 'Đứt dây ga / đứt xích',
    description: 'Xe bị đứt dây ga, dây côn hoặc đứt/tuột xích giữa đường.',
    icon: 'tool',
  },
];

const HOW_IT_WORKS = [
  {
    step: '1',
    title: 'Xác định vị trí',
    description: 'Dùng GPS hoặc ghim trực tiếp vị trí xe gặp sự cố trên bản đồ.',
  },
  {
    step: '2',
    title: 'Mô tả sự cố',
    description: 'Chọn xe đã lưu, mô tả tình trạng và đính kèm ảnh hoặc video.',
  },
  {
    step: '3',
    title: 'Chọn thợ phù hợp',
    description: 'So sánh khoảng cách, thời gian đến và báo giá dự kiến từ các thợ gần bạn.',
  },
];

function extractShortName(fullName?: string | null): string {
  const trimmed = fullName?.trim();
  if (!trimmed) return 'bạn';
  const parts = trimmed.split(/\s+/);
  return parts[parts.length - 1] || trimmed;
}

/**
 * Customer Home Screen — mirrors MotoFIX-Frontend CustomerHomePage.tsx responsive mobile layout.
 * No Footer, no invented stats/banners/shortcuts.
 */
export function CustomerHomeScreen() {
  const { theme } = useAppTheme();
  const { showToast } = useToast();
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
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

  const shortName = extractShortName(user?.fullName);

  const handleStartRescue = (presetDescription?: string) => {
    if (activeBooking) {
      showToast('Bạn đang có một yêu cầu cứu hộ chưa hoàn tất.', 'info');
      router.push(`/customer/bookings/${activeBooking.id}`);
      return;
    }
    if (presetDescription) {
      setProblemDescription(presetDescription);
    }
    router.push('/customer/rescue');
  };

  return (
    <Screen
      edges={['top', 'left', 'right']}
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
      <View style={styles.container}>
        {/* Hero Greeting Card */}
        <Card padding="md" style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <View style={styles.heroTextCol}>
              <AppText variant="h1">Chào {shortName}.</AppText>
              <AppText variant="body" tone="subtext">
                Gặp sự cố giữa đường? Thợ gần bạn sẵn sàng hỗ trợ nhanh chóng.
              </AppText>
            </View>
            <Image
              source={require('../../../../assets/images/rescue-rider.webp')}
              style={styles.heroImage}
              resizeMode="contain"
              accessibilityLabel="Minh họa cứu hộ xe máy MotoFix"
            />
          </View>

          {isLoading ? (
            <LoadingIndicator message="Đang kiểm tra yêu cầu cứu hộ hiện tại..." />
          ) : isError ? (
            <ErrorState
              title="Không thể kiểm tra trạng thái đơn"
              description={normalizeApiError(error).message}
              onRetry={() => {
                void refetch();
              }}
            />
          ) : activeBooking ? (
            <View
              style={[
                styles.activeBanner,
                {
                  backgroundColor: theme.colors.primaryLight,
                  borderColor: theme.colors.primary,
                  borderRadius: theme.radii.md,
                },
              ]}
            >
              <View style={styles.activeBannerHead}>
                <StatusBadge
                  label={BOOKING_STATUS_META[activeBooking.status]?.label ?? activeBooking.status}
                  tone={BOOKING_STATUS_META[activeBooking.status]?.tone ?? 'info'}
                  dot
                />
                <AppText variant="caption" tone="subtext" weight={theme.fontWeights.semibold}>
                  {formatShortBookingCode(activeBooking.id)}
                </AppText>
              </View>

              <AppText variant="bodyMedium" weight={theme.fontWeights.semibold} numberOfLines={2}>
                {activeBooking.problemDescription}
              </AppText>

              {activeBooking.address ? (
                <View style={styles.metaRow}>
                  <Feather name="map-pin" size={14} color={theme.colors.subtext} />
                  <AppText variant="caption" tone="subtext" numberOfLines={1} style={styles.flex1}>
                    {activeBooking.address}
                  </AppText>
                </View>
              ) : null}

              <Button
                title="Xem yêu cầu đang xử lý"
                onPress={() => router.push(`/customer/bookings/${activeBooking.id}`)}
                fullWidth
              />
            </View>
          ) : (
            <Button
              title="Yêu cầu cứu hộ"
              onPress={() => handleStartRescue()}
              fullWidth
              size="lg"
            />
          )}
        </Card>

        {/* Common Issues Presets */}
        <View style={styles.section}>
          <View style={styles.sectionHead}>
            <AppText variant="h3">Sự cố thường gặp</AppText>
            <AppText variant="caption" tone="subtext">
              Chọn nhanh để điền sẵn mô tả khi gửi yêu cầu cứu hộ
            </AppText>
          </View>

          <View style={styles.issuesGrid}>
            {COMMON_ISSUES.map((issue) => (
              <Pressable
                key={issue.id}
                onPress={() => handleStartRescue(issue.description)}
                accessibilityRole="button"
                accessibilityLabel={issue.label}
                style={({ pressed }) => [
                  styles.issueCard,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.border,
                    borderRadius: theme.radii.md,
                    opacity: pressed ? 0.85 : 1,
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
                  <Feather name={issue.icon} size={18} color={theme.colors.primary} />
                </View>
                <AppText variant="bodyMedium" weight={theme.fontWeights.semibold} numberOfLines={2}>
                  {issue.label}
                </AppText>
              </Pressable>
            ))}
          </View>
        </View>

        {/* How It Works */}
        <Card padding="md" style={styles.howCard}>
          <View style={styles.howHead}>
            <View style={styles.flex1}>
              <AppText variant="h3">Cứu hộ cùng MotoFix</AppText>
              <AppText variant="caption" tone="subtext">
                3 bước đơn giản để gọi thợ đến tận nơi
              </AppText>
            </View>
            <Image
              source={require('../../../../assets/images/rescue-repair.webp')}
              style={styles.howImage}
              resizeMode="contain"
              accessibilityLabel="Minh họa thợ sửa xe MotoFix"
            />
          </View>

          <View style={styles.stepsList}>
            {HOW_IT_WORKS.map((item) => (
              <View key={item.step} style={styles.stepRow}>
                <View
                  style={[
                    styles.stepBadge,
                    {
                      backgroundColor: theme.colors.primaryLight,
                    },
                  ]}
                >
                  <AppText
                    variant="caption"
                    tone="primary"
                    weight={theme.fontWeights.bold}
                  >
                    {item.step}
                  </AppText>
                </View>
                <View style={styles.flex1}>
                  <AppText variant="bodyMedium" weight={theme.fontWeights.semibold}>
                    {item.title}
                  </AppText>
                  <AppText variant="caption" tone="subtext">
                    {item.description}
                  </AppText>
                </View>
              </View>
            ))}
          </View>
        </Card>

        {/* Support Card */}
        <Pressable
          onPress={() =>
            router.push({ pathname: '/customer/info/[topic]', params: { topic: 'contact' } })
          }
          accessibilityRole="button"
          accessibilityLabel="Liên hệ hỗ trợ MotoFix"
          style={({ pressed }) => [
            styles.supportCard,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
              borderRadius: theme.radii.md,
              opacity: pressed ? 0.9 : 1,
            },
          ]}
        >
          <View
            style={[
              styles.supportIconBox,
              {
                backgroundColor: theme.colors.primaryLight,
                borderRadius: theme.radii.default,
              },
            ]}
          >
            <Feather name="phone-call" size={18} color={theme.colors.primary} />
          </View>
          <View style={styles.flex1}>
            <AppText variant="bodyMedium" weight={theme.fontWeights.semibold}>
              Cần hỗ trợ thêm?
            </AppText>
            <AppText variant="caption" tone="subtext">
              Xem hotline 24/7, email và hướng dẫn liên hệ MotoFix.
            </AppText>
          </View>
          <Feather name="chevron-right" size={18} color={theme.colors.subtext} />
        </Pressable>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 18,
    paddingBottom: 16,
  },
  heroCard: {
    gap: 14,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  heroTextCol: {
    flex: 1,
    gap: 6,
  },
  heroImage: {
    width: 96,
    height: 96,
  },
  activeBanner: {
    borderWidth: 1,
    padding: 12,
    gap: 8,
  },
  activeBannerHead: {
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
  flex1: {
    flex: 1,
  },
  section: {
    gap: 10,
  },
  sectionHead: {
    gap: 2,
  },
  issuesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  issueCard: {
    width: '48.4%',
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
  issueIconBox: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  howCard: {
    gap: 14,
  },
  howHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  howImage: {
    width: 72,
    height: 72,
  },
  stepsList: {
    gap: 12,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  stepBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  supportCard: {
    borderWidth: 1,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  supportIconBox: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
