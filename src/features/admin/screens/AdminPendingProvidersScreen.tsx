import { Feather } from '@expo/vector-icons';
import { useCallback, useRef, useState } from 'react';
import { RefreshControl, StyleSheet, View } from 'react-native';
import { normalizeApiError } from '@/api/errorHandler';
import { Header, Screen, type ScreenScrollRef } from '@/components/layout';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingIndicator,
  StatusBadge,
} from '@/components/ui';
import { useAppTheme } from '@/theme';
import type { ProviderProfileResponse } from '@/types/provider';
import { formatBackendDateTime } from '@/utils/formatters';
import { useTabDoubleTapRefresh } from '@/utils/tabRefreshBus';
import { ProviderReviewModal } from '../components/ProviderReviewModal';
import { usePendingProviders } from '../hooks/useAdminProviders';

const PAGE_SIZE = 10;

export function AdminPendingProvidersScreen() {
  const { theme } = useAppTheme();
  const scrollRef = useRef<ScreenScrollRef | null>(null);
  const [page, setPage] = useState(0);
  const [selectedProvider, setSelectedProvider] = useState<ProviderProfileResponse | null>(null);
  const [reconcileNotice, setReconcileNotice] = useState<string | null>(null);

  const pendingQuery = usePendingProviders(page, PAGE_SIZE);
  const pageData = pendingQuery.data;
  const list = pageData?.content ?? [];
  const totalElements = pageData?.totalElements ?? 0;

  if (page > 0 && pageData && !pendingQuery.isFetching && pageData.content.length === 0) {
    setPage((prev) => Math.max(0, prev - 1));
  }

  const handleDoubleTapRefresh = useCallback(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: true });
    setReconcileNotice(null);
    void pendingQuery.refetch();
  }, [pendingQuery]);

  useTabDoubleTapRefresh('admin:providers', handleDoubleTapRefresh);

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
      <View style={styles.container}>
        <View style={styles.headRow}>
          <View style={styles.flex1}>
            <AppText variant="h1">Xét duyệt hồ sơ thợ</AppText>
            <AppText variant="body" tone="subtext">
              Danh sách hồ sơ chờ xét duyệt từ hệ thống.
            </AppText>
          </View>
          <StatusBadge label={`${totalElements} hồ sơ PENDING`} tone="primary" />
        </View>

        <Button
          title="Làm mới dữ liệu"
          variant="secondary"
          size="sm"
          loading={pendingQuery.isFetching}
          onPress={() => {
            setReconcileNotice(null);
            void pendingQuery.refetch();
          }}
        />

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
        ) : list.length === 0 ? (
          <Card padding="md">
            <EmptyState
              icon={<Feather name="shield" size={30} color={theme.colors.subtext} />}
              title="Không có hồ sơ chờ xét duyệt"
              description="Tất cả hồ sơ đăng ký thợ hiện tại đã được xử lý."
            />
          </Card>
        ) : (
          <>
            {list.map((item) => (
              <Card key={item.id} padding="md" style={styles.providerCard}>
                <View style={styles.rowBetween}>
                  <AppText variant="h3" style={styles.flex1} numberOfLines={2}>
                    {item.businessName || 'Chưa đặt tên cơ sở'}
                  </AppText>
                  <StatusBadge label="PENDING" tone="warning" />
                </View>

                <AppText variant="caption" tone="subtext">
                  {item.address || 'Chưa có địa chỉ văn bản'}
                </AppText>

                <AppText variant="caption" tone="subtext">
                  Bán kính: {item.serviceRadiusKm ?? 5} km ·{' '}
                  {item.businessLicenseUrl
                    ? 'Đã nộp CCCD & Giấy phép'
                    : 'Đã nộp CCCD (chưa có giấy phép)'}
                </AppText>

                <AppText variant="caption" tone="subtext">
                  Tạo: {formatBackendDateTime(item.createdAt)} · Cập nhật:{' '}
                  {formatBackendDateTime(item.updatedAt)}
                </AppText>

                <Button
                  title="Xem chi tiết"
                  variant="secondary"
                  size="sm"
                  onPress={() => setSelectedProvider(item)}
                  fullWidth
                />
              </Card>
            ))}

            {pageData && pageData.totalPages > 1 ? (
              <View style={styles.paginationRow}>
                <Button
                  title="Trang trước"
                  variant="secondary"
                  size="sm"
                  disabled={pageData.first}
                  onPress={() => setPage((p) => Math.max(0, p - 1))}
                />
                <AppText variant="caption" tone="subtext">
                  Trang {pageData.page + 1} / {pageData.totalPages} ({pageData.totalElements} hồ sơ)
                </AppText>
                <Button
                  title="Trang sau"
                  variant="secondary"
                  size="sm"
                  disabled={pageData.last}
                  onPress={() => setPage((p) => p + 1)}
                />
              </View>
            ) : null}
          </>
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
  headRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  noticeBox: {
    borderWidth: 1,
    padding: 10,
  },
  providerCard: {
    gap: 8,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  paginationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  flex1: {
    flex: 1,
  },
});
