import { Feather } from '@expo/vector-icons';
import { RefreshControl, StyleSheet, View } from 'react-native';
import { normalizeApiError } from '@/api/errorHandler';
import { Header, Screen } from '@/components/layout';
import {
  AppText,
  Avatar,
  Card,
  EmptyState,
  ErrorState,
  LoadingIndicator,
} from '@/components/ui';
import { useAppTheme } from '@/theme';
import { formatBackendDateTime } from '@/utils/formatters';
import { useProviderProfile, useProviderReviews } from '../hooks/useProviderData';

export function ProviderReviewsScreen() {
  const { theme } = useAppTheme();
  const profileQuery = useProviderProfile();
  const profile = profileQuery.data;
  const reviewsQuery = useProviderReviews(profile?.id);
  const reviews = reviewsQuery.data ?? [];

  const avgScore = profile?.ratingAvg ?? 0;
  const ratingCount = profile?.ratingCount ?? reviews.length;

  return (
    <Screen
      header={<Header title="Đánh giá khách hàng" subtitle="MotoFix · Đối tác thợ" showBack />}
      scrollProps={{
        refreshControl: (
          <RefreshControl
            refreshing={reviewsQuery.isFetching && !reviewsQuery.isLoading}
            onRefresh={() => {
              void profileQuery.refetch();
              void reviewsQuery.refetch();
            }}
            tintColor={theme.colors.primary}
            colors={[theme.colors.primary]}
          />
        ),
      }}
    >
      <View style={styles.container}>
        {profileQuery.isLoading || reviewsQuery.isLoading ? (
          <Card padding="md">
            <LoadingIndicator message="Đang tải đánh giá từ khách hàng..." />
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
        ) : reviewsQuery.isError ? (
          <Card padding="md">
            <ErrorState
              title="Không thể tải đánh giá"
              description={normalizeApiError(reviewsQuery.error).message}
              onRetry={() => {
                void reviewsQuery.refetch();
              }}
            />
          </Card>
        ) : (
          <>
            <Card padding="md" style={styles.overviewCard}>
              <AppText variant="hero" tone="primary">
                {ratingCount > 0 ? avgScore.toFixed(1) : '0.0'}
              </AppText>
              <View style={styles.starsRow}>
                {[1, 2, 3, 4, 5].map((star) => (
                  <Feather
                    key={star}
                    name="star"
                    size={18}
                    color={
                      star <= Math.round(avgScore) ? theme.colors.warning : theme.colors.border
                    }
                  />
                ))}
              </View>
              <AppText variant="caption" tone="subtext">
                {ratingCount} lượt đánh giá từ khách hàng
              </AppText>
            </Card>

            {reviews.length === 0 ? (
              <Card padding="md">
                <EmptyState
                  icon={<Feather name="star" size={28} color={theme.colors.subtext} />}
                  title="Chưa có đánh giá nào"
                  description="Đánh giá của khách hàng sau mỗi đơn cứu hộ hoàn thành sẽ hiển thị tại đây."
                />
              </Card>
            ) : (
              reviews.map((review) => (
                <Card key={review.id} padding="md" style={styles.reviewCard}>
                  <View style={styles.reviewHead}>
                    <Avatar
                      name={review.customerName || 'Khách hàng MotoFix'}
                      size="sm"
                    />
                    <View style={styles.flex1}>
                      <AppText variant="bodyMedium" weight={theme.fontWeights.bold}>
                        {review.customerName || 'Khách hàng MotoFix'}
                      </AppText>
                      <AppText variant="caption" tone="subtext">
                        {formatBackendDateTime(review.createdAt)}
                      </AppText>
                    </View>
                    <View style={styles.starsRow}>
                      {[1, 2, 3, 4, 5].map((star) => (
                        <Feather
                          key={star}
                          name="star"
                          size={14}
                          color={
                            star <= review.rating ? theme.colors.warning : theme.colors.border
                          }
                        />
                      ))}
                    </View>
                  </View>

                  <AppText variant="body" tone={review.comment ? 'default' : 'subtext'}>
                    {review.comment || 'Khách hàng không để lại nhận xét chi tiết.'}
                  </AppText>
                </Card>
              ))
            )}
          </>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
    paddingBottom: 24,
  },
  overviewCard: {
    alignItems: 'center',
    gap: 6,
  },
  starsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  reviewCard: {
    gap: 8,
  },
  reviewHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  flex1: {
    flex: 1,
  },
});
