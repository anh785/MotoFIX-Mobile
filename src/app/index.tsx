import { Feather } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { normalizeApiError } from '@/api/errorHandler';
import { checkBackendHealth } from '@/api/healthApi';
import { queryKeys } from '@/api/queryKeys';
import { Header, Screen } from '@/components/layout';
import {
  AppText,
  BrandLogo,
  Button,
  Card,
  Divider,
  ErrorState,
  LoadingIndicator,
  StatusBadge,
} from '@/components/ui';
import { env } from '@/config/env';
import { DevDiagnosticsModal } from '@/features/diagnostics/DevDiagnosticsModal';
import { useAuthStore } from '@/stores/authStore';
import { useAppTheme } from '@/theme';

const HERO_IMAGE = require('@/assets/images/rescue-rider.webp');

export default function EntryScreen() {
  const { theme } = useAppTheme();
  const router = useRouter();
  const authStatus = useAuthStore((state) => state.status);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);

  const healthQuery = useQuery({
    queryKey: queryKeys.health.check,
    queryFn: ({ signal }) => checkBackendHealth(signal),
    retry: false,
    staleTime: 0,
  });

  const normalizedHealthError = healthQuery.error ? normalizeApiError(healthQuery.error) : null;
  const isHealthy = healthQuery.data?.status === 'UP';

  const statusBadge = healthQuery.isFetching
    ? { label: 'Đang kiểm tra kết nối', tone: 'warning' as const }
    : isHealthy
      ? { label: 'Máy chủ sẵn sàng', tone: 'success' as const }
      : { label: 'Chưa kết nối máy chủ', tone: 'danger' as const };

  return (
    <Screen header={<Header showBrand subtitle="CỨU HỘ XE MÁY" />}>
      <View style={styles.content}>
        <Card padding="md" elevated style={styles.heroCard}>
          <View style={styles.heroHeader}>
            <BrandLogo size="large" theme="customer" subtitle="CỨU HỘ XE MÁY LƯU ĐỘNG" />
            <StatusBadge label="Nền tảng di động · Đợt 1" tone="primary" dot />
          </View>

          <Image
            source={HERO_IMAGE}
            resizeMode="contain"
            style={[
              styles.heroImage,
              {
                backgroundColor: theme.colors.gray,
                borderRadius: theme.radii.md,
              },
            ]}
            accessibilityLabel="Cứu hộ xe máy lưu động MotoFix"
          />

          <AppText variant="h1">Hỗ trợ cứu hộ xe máy nhanh chóng, minh bạch</AppText>
          <AppText variant="body" tone="subtext">
            Kết nối khách hàng gặp sự cố trên đường với đối tác thợ sửa xe gần nhất — theo dõi hành
            trình và xác nhận báo giá rõ ràng ngay trên ứng dụng di động.
          </AppText>

          <View style={styles.roleBadges}>
            <StatusBadge label="Khách hàng" tone="primary" />
            <StatusBadge label="Đối tác thợ" tone="info" />
            <StatusBadge label="Quản trị viên" tone="neutral" />
          </View>

          <Button
            title="Đăng nhập tài khoản"
            size="lg"
            fullWidth
            leftIcon={<Feather name="log-in" size={18} color={theme.colors.white} />}
            onPress={() => router.push('/(auth)/login')}
          />
        </Card>

        <Card padding="md" style={styles.statusCard}>
          <View style={styles.statusHeader}>
            <View style={styles.statusTitleWrap}>
              <Feather name="activity" size={18} color={theme.colors.primary} />
              <AppText variant="h3">Kết nối hệ thống MotoFix</AppText>
            </View>
            <StatusBadge label={statusBadge.label} tone={statusBadge.tone} dot />
          </View>

          <Divider spacing={12} />

          {healthQuery.isPending || healthQuery.isFetching ? (
            <LoadingIndicator message="Đang kiểm tra trạng thái máy chủ (/health)..." />
          ) : isHealthy && healthQuery.data ? (
            <View style={styles.healthDetails}>
              <View style={styles.metricRow}>
                <AppText variant="label" tone="subtext">
                  Trạng thái API
                </AppText>
                <AppText variant="label" tone="success">
                  {healthQuery.data.status} (HTTP 200)
                </AppText>
              </View>
              <View style={styles.metricRow}>
                <AppText variant="label" tone="subtext">
                  Độ trễ phản hồi
                </AppText>
                <AppText variant="label">{healthQuery.data.latencyMs} ms</AppText>
              </View>
              <View style={styles.metricRow}>
                <AppText variant="label" tone="subtext">
                  Máy chủ
                </AppText>
                <AppText variant="mono" numberOfLines={1} style={styles.hostValue}>
                  {env.apiOrigin}
                </AppText>
              </View>
              <View style={styles.metricRow}>
                <AppText variant="label" tone="subtext">
                  Phiên đăng nhập
                </AppText>
                <AppText variant="label">
                  {authStatus === 'authenticated' ? 'Đã đăng nhập' : 'Chưa đăng nhập'}
                </AppText>
              </View>
            </View>
          ) : (
            <ErrorState
              title="Không thể kết nối máy chủ"
              description={
                normalizedHealthError?.message ??
                'Vui lòng kiểm tra kết nối mạng hoặc thử lại sau giây lát.'
              }
              retryLabel="Kiểm tra lại"
              retrying={healthQuery.isFetching}
              onRetry={() => {
                void healthQuery.refetch();
              }}
            />
          )}

          {isHealthy ? (
            <View style={styles.refreshRow}>
              <Button
                title="Kiểm tra lại kết nối"
                variant="secondary"
                size="sm"
                fullWidth
                leftIcon={<Feather name="refresh-cw" size={14} color={theme.colors.primaryDark} />}
                onPress={() => {
                  void healthQuery.refetch();
                }}
              />
            </View>
          ) : null}
        </Card>

        {__DEV__ ? (
          <Button
            title="Chẩn đoán phát triển (DEV)"
            variant="ghost"
            size="sm"
            fullWidth
            leftIcon={<Feather name="sliders" size={14} color={theme.colors.subtext} />}
            onPress={() => setDiagnosticsOpen(true)}
            accessibilityLabel="Mở chẩn đoán phát triển"
          />
        ) : null}
      </View>

      {__DEV__ ? (
        <DevDiagnosticsModal
          visible={diagnosticsOpen}
          onClose={() => setDiagnosticsOpen(false)}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: 16,
    paddingBottom: 16,
  },
  heroCard: {
    gap: 14,
  },
  heroHeader: {
    gap: 10,
  },
  heroImage: {
    width: '100%',
    height: 176,
  },
  roleBadges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  statusCard: {
    gap: 4,
  },
  statusHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  statusTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  healthDetails: {
    gap: 10,
  },
  metricRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  hostValue: {
    flexShrink: 1,
    textAlign: 'right',
  },
  refreshRow: {
    marginTop: 14,
  },
});
