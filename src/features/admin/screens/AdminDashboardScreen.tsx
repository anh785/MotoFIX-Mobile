import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Linking, RefreshControl, StyleSheet, View } from 'react-native';
import { normalizeApiError } from '@/api/errorHandler';
import { env } from '@/config/env';
import { Header, Screen, type ScreenScrollRef } from '@/components/layout';
import {
  AppText,
  Avatar,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingIndicator,
  StatusBadge,
  useToast,
} from '@/components/ui';
import { useCurrentUserProfile } from '@/features/auth/hooks/useCurrentUserProfile';
import { useAuthStore } from '@/stores/authStore';
import { useAppTheme } from '@/theme';
import type { ProviderProfileResponse } from '@/types/provider';
import { formatBackendDateTime } from '@/utils/formatters';
import { useTabDoubleTapRefresh } from '@/utils/tabRefreshBus';
import { ProviderReviewModal } from '../components/ProviderReviewModal';
import { usePendingProviders } from '../hooks/useAdminProviders';

export function AdminDashboardScreen() {
  const { theme } = useAppTheme();
  const router = useRouter();
  const { showToast } = useToast();
  const scrollRef = useRef<ScreenScrollRef | null>(null);
  const sessionUser = useAuthStore((s) => s.user);
  const { data: meProfile } = useCurrentUserProfile();
  const pendingQuery = usePendingProviders(0, 5);

  const [selectedProvider, setSelectedProvider] = useState<ProviderProfileResponse | null>(null);
  const [reconcileNotice, setReconcileNotice] = useState<string | null>(null);

  const adminName = meProfile?.fullName || sessionUser?.fullName || 'Quản trị viên MotoFix';
  const adminEmail = meProfile?.email || sessionUser?.email || '';
  const pendingList = pendingQuery.data?.content ?? [];
  const totalPending = pendingQuery.data?.totalElements ?? 0;

  const handleDoubleTapRefresh = useCallback(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: true });
    setReconcileNotice(null);
    void pendingQuery.refetch();
  }, [pendingQuery]);

  useTabDoubleTapRefresh('admin:index', handleDoubleTapRefresh);

  return (
    <Screen
      edges={['top', 'left', 'right']}
      scrollRef={scrollRef}
      header={
        <Header
          showBrand
          brandTheme="admin"
          subtitle="QUẢN TRỊ VIÊN"
          showNotifications={false}
        />
      }
      scrollProps={{
        refreshControl: (
          <RefreshControl
            refreshing={pendingQuery.isFetching && !pendingQuery.isLoading}
            onRefresh={() => {
              setReconcileNotice(null);
              void pendingQuery.refetch();
            }}
            tintColor={theme.colors.primary}
            colors={[theme.colors.primary]}
          />
        ),
      }}
    >
      <View testID="admin-dashboard-screen" style={styles.container}>
        <View style={styles.pageHead}>
          <AppText variant="h1">Tổng quan quản trị</AppText>
          <AppText variant="body" tone="subtext">
            Hệ thống xét duyệt đối tác MotoFix.
          </AppText>
        </View>

        <Card padding="md" style={styles.identityCard}>
          <View style={styles.identityRow}>
            <Avatar name={adminName} src={meProfile?.avatarUrl} size="lg" />
            <View style={styles.flex1}>
              <StatusBadge label="Quản trị viên" tone="primary" dot />
              <AppText variant="h3" numberOfLines={1} style={styles.nameGap}>
                {adminName}
              </AppText>
              <AppText variant="caption" tone="subtext" numberOfLines={1}>
                {adminEmail}
              </AppText>
            </View>
          </View>
          <Button
            title="Quản lý tài khoản"
            variant="secondary"
            size="sm"
            onPress={() => router.push('/admin/account')}
            fullWidth
          />
        </Card>

        <Card padding="md" style={styles.identityCard}>
          <View style={styles.kpiRow}>
            <View style={styles.flex1}>
              <AppText variant="bodyMedium" weight={theme.fontWeights.semibold}>
                Quản trị nâng cao trên Web
              </AppText>
              <AppText variant="caption" tone="subtext">
                Phiên bản Web hỗ trợ thống kê chi tiết, biểu đồ đơn cứu hộ, quản lý đơn và người dùng.
              </AppText>
            </View>
            <Feather name="external-link" size={18} color={theme.colors.primary} />
          </View>
          <Button
            testID="admin-open-web-btn"
            title="Mở trang quản trị Web"
            variant="secondary"
            size="sm"
            fullWidth
            onPress={() => {
              const targetUrl = env.webAdminUrl;
              if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) {
                showToast('Chưa cấu hình URL trang quản trị Web (EXPO_PUBLIC_WEB_ADMIN_URL).', 'info');
                return;
              }
              void Linking.openURL(targetUrl).catch(() => {
                showToast('Không thể mở trình duyệt cho trang quản trị Web.', 'error');
              });
            }}
          />
        </Card>

        <Card
          padding="md"
          style={[
            styles.kpiCard,
            { borderLeftColor: theme.colors.primary, borderLeftWidth: 4 },
          ]}
        >
          <View style={styles.kpiRow}>
            <View style={styles.flex1}>
              <AppText variant="bodyMedium" weight={theme.fontWeights.semibold} tone="subtext">
                Hồ sơ thợ chờ xét duyệt
              </AppText>
              <AppText variant="hero" tone="primary">
                {totalPending}
              </AppText>
              <AppText variant="caption" tone="subtext">
                Tổng số hồ sơ đang ở trạng thái PENDING từ hệ thống
              </AppText>
            </View>
            <View
              style={[
                styles.kpiIconBox,
                { backgroundColor: theme.colors.primaryLight, borderRadius: theme.radii.default },
              ]}
            >
              <Feather name="clock" size={20} color={theme.colors.primary} />
            </View>
          </View>
        </Card>

        {reconcileNotice ? (
          <View
            style={[
              styles.noticeBox,
              {
                backgroundColor: theme.colors.warningLight,
                borderColor: theme.colors.warningBorder,
                borderRadius: theme.radii.default,
              },
            ]}
          >
            <AppText variant="caption" style={{ color: theme.colors.warningText }}>
              {reconcileNotice}
            </AppText>
          </View>
        ) : null}

        <View style={styles.sectionHeader}>
          <View style={styles.flex1}>
            <AppText variant="h3">Hồ sơ thợ chờ duyệt gần đây</AppText>
            <AppText variant="caption" tone="subtext">
              Hiển thị tối đa 5 hồ sơ. Nhấn Xem chi tiết để kiểm tra giấy tờ.
            </AppText>
          </View>
        </View>

        <View style={styles.actionRow}>
          <Button
            title="Làm mới"
            variant="secondary"
            size="sm"
            loading={pendingQuery.isFetching}
            onPress={() => {
              setReconcileNotice(null);
              void pendingQuery.refetch();
            }}
            style={styles.flex1}
          />
          <Button
            title="Đến trang xét duyệt"
            size="sm"
            onPress={() => router.push('/admin/providers')}
            style={styles.flex1}
          />
        </View>

        {pendingQuery.isLoading ? (
          <Card padding="md">
            <LoadingIndicator message="Đang tải danh sách hồ sơ chờ duyệt..." />
          </Card>
        ) : pendingQuery.isError ? (
          <Card padding="md">
            <ErrorState
              title="Không thể tải danh sách hồ sơ"
              description={normalizeApiError(pendingQuery.error).message}
              onRetry={() => {
                void pendingQuery.refetch();
              }}
            />
          </Card>
        ) : pendingList.length === 0 ? (
          <Card padding="md">
            <EmptyState
              icon={<Feather name="shield" size={28} color={theme.colors.subtext} />}
              title="Không có hồ sơ nào đang chờ xét duyệt"
              description="Các hồ sơ đăng ký làm thợ mới sẽ xuất hiện tại đây."
            />
          </Card>
        ) : (
          pendingList.map((item) => (
            <Card key={item.id} padding="md" style={styles.providerCard}>
              <View style={styles.rowBetween}>
                <AppText variant="h3" style={styles.flex1} numberOfLines={1}>
                  {item.businessName || 'Chưa đặt tên cơ sở'}
                </AppText>
                <StatusBadge label="Chờ duyệt" tone="warning" />
              </View>
              <AppText variant="caption" tone="subtext" numberOfLines={2}>
                {item.address || 'Chưa có địa chỉ văn bản'}
              </AppText>
              <AppText variant="caption" tone="subtext">
                Bán kính {item.serviceRadiusKm ?? 5} km ·{' '}
                {item.businessLicenseUrl ? 'CCCD + Giấy phép' : 'Chỉ CCCD'} · Cập nhật{' '}
                {formatBackendDateTime(item.updatedAt || item.createdAt)}
              </AppText>
              <Button
                title="Xem chi tiết"
                variant="secondary"
                size="sm"
                onPress={() => setSelectedProvider(item)}
                fullWidth
              />
            </Card>
          ))
        )}
      </View>

      <ProviderReviewModal
        provider={selectedProvider}
        onClose={() => setSelectedProvider(null)}
        onRefreshPending={() => {
          void pendingQuery.refetch();
        }}
        onReconcileNotice={(msg) => setReconcileNotice(msg)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
    paddingBottom: 24,
  },
  pageHead: {
    gap: 4,
  },
  identityCard: {
    gap: 12,
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  nameGap: {
    marginTop: 4,
  },
  kpiCard: {
    gap: 6,
  },
  kpiRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  kpiIconBox: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  noticeBox: {
    borderWidth: 1,
    padding: 10,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  providerCard: {
    gap: 8,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  flex1: {
    flex: 1,
  },
});
