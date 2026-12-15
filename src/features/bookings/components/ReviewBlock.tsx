import { Feather, Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { normalizeApiError } from '@/api/errorHandler';
import { AppText, Button, Card, Input, useToast } from '@/components/ui';
import { useAppTheme } from '@/theme';
import type { ActiveBooking } from '@/types/booking';
import { getReviewEligibility } from '@/utils/formatters';
import { useSubmitReviewMutation } from '../hooks/useBookingFlow';

const RATING_LABELS: Record<number, string> = {
  1: '1/5 · Chưa hài lòng',
  2: '2/5 · Cần cải thiện',
  3: '3/5 · Bình thường',
  4: '4/5 · Hài lòng',
  5: '5/5 · Rất hài lòng',
};

export interface ReviewBlockProps {
  booking: ActiveBooking;
}

export function ReviewBlock({ booking }: ReviewBlockProps) {
  const { theme } = useAppTheme();
  const { showToast } = useToast();
  const submitReview = useSubmitReviewMutation(booking.id, booking.providerId);

  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [submittedLocal, setSubmittedLocal] = useState(false);

  if (booking.status !== 'COMPLETED') return null;

  const eligibility = getReviewEligibility(booking);

  if (submittedLocal || eligibility.state === 'REVIEWED') {
    return (
      <Card padding="md" style={styles.card}>
        <View style={styles.statusRow}>
          <Feather name="check-circle" size={18} color={theme.colors.success} />
          <AppText variant="bodyMedium" weight={theme.fontWeights.bold} tone="success">
            Bạn đã gửi đánh giá cho thợ sửa xe
          </AppText>
        </View>
        {submittedLocal ? (
          <AppText variant="caption" tone="subtext">
            {RATING_LABELS[rating]}
            {comment.trim() ? ` — "${comment.trim()}"` : ''}
          </AppText>
        ) : null}
      </Card>
    );
  }

  if (eligibility.state === 'EXPIRED') {
    return (
      <Card padding="md" style={styles.card}>
        <AppText variant="bodyMedium" weight={theme.fontWeights.semibold}>
          Đánh giá thợ sửa xe
        </AppText>
        <AppText variant="caption" tone="subtext">
          Thời hạn đánh giá 168 giờ (7 ngày) sau khi hoàn thành đơn đã kết thúc.
        </AppText>
      </Card>
    );
  }

  const handleSubmit = async () => {
    try {
      await submitReview.mutateAsync({
        rating,
        comment: comment.trim() || undefined,
      });
      setSubmittedLocal(true);
      showToast('Cảm ơn bạn đã gửi đánh giá!', 'success');
    } catch (err) {
      showToast(normalizeApiError(err).message || 'Không thể gửi đánh giá lúc này.', 'error');
    }
  };

  return (
    <Card padding="md" style={styles.card}>
      <View style={styles.headerRow}>
        <AppText variant="h3">Đánh giá thợ sửa xe</AppText>
        <AppText variant="caption" tone="primaryDark" weight={theme.fontWeights.semibold}>
          {eligibility.remainingText}
        </AppText>
      </View>

      <View style={styles.starsRow}>
        {[1, 2, 3, 4, 5].map((star) => {
          const filled = star <= rating;
          return (
            <Pressable
              key={star}
              onPress={() => setRating(star)}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={`Đánh giá ${star} sao`}
              style={styles.starBtn}
            >
              <Ionicons
                name={filled ? 'star' : 'star-outline'}
                size={30}
                color={filled ? '#F59E0B' : theme.colors.border}
              />
            </Pressable>
          );
        })}
      </View>

      <AppText variant="caption" weight={theme.fontWeights.semibold} tone="subtext">
        {RATING_LABELS[rating]}
      </AppText>

      <Input
        label="Nhận xét (không bắt buộc)"
        placeholder="Chia sẻ trải nghiệm sửa chữa của bạn..."
        value={comment}
        onChangeText={setComment}
        multiline
        numberOfLines={3}
        maxLength={1000}
        style={styles.textarea}
      />

      <Button
        title="Gửi đánh giá"
        loading={submitReview.isPending}
        onPress={() => {
          void handleSubmit();
        }}
        fullWidth
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    alignSelf: 'stretch',
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  starsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 4,
  },
  starBtn: {
    padding: 4,
  },
  textarea: {
    minHeight: 72,
    textAlignVertical: 'top',
  },
});
