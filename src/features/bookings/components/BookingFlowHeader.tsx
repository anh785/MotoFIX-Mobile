import { Feather } from '@expo/vector-icons';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppText, Avatar, Button, Divider, StatusBadge } from '@/components/ui';
import { useAppTheme } from '@/theme';
import {
  BOOKING_STATUS_META,
  getBookingFlowStepIndex,
  type ActiveBooking,
} from '@/types/booking';
import type { PublicProviderProfileResponse } from '@/types/provider';
import {
  formatBackendDateTime,
  formatPaymentMethodLabel,
  formatShortBookingCode,
} from '@/utils/formatters';

const FLOW_STEPS = ['Tìm thợ', 'Thợ đến', 'Khám xe', 'Sửa xe', 'Thanh toán'] as const;

function RequestVideoPreview({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = false;
  });
  return (
    <VideoView
      player={player}
      style={styles.lightboxVideo}
      nativeControls
      contentFit="contain"
    />
  );
}

export interface BookingFlowHeaderProps {
  booking: ActiveBooking;
  role?: 'CUSTOMER' | 'PROVIDER';
  providerProfile?: PublicProviderProfileResponse | null;
}

export function BookingFlowHeader({
  booking,
  role = 'CUSTOMER',
  providerProfile,
}: BookingFlowHeaderProps) {
  const { theme } = useAppTheme();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [lightboxMedia, setLightboxMedia] = useState<{ url: string; type: 'IMAGE' | 'VIDEO' } | null>(
    null,
  );

  const isCompleted = booking.status === 'COMPLETED';
  const isCancelled = booking.status === 'CANCELLED';
  const stepIndex = getBookingFlowStepIndex(booking.status);
  const statusMeta = BOOKING_STATUS_META[booking.status] ?? {
    label: booking.status,
    tone: 'neutral' as const,
  };
  const vehicleTitle =
    [booking.vehicleBrand, booking.vehicleModel].filter(Boolean).join(' ').trim() ||
    'Yêu cầu cứu hộ xe máy';
  const shortCode = formatShortBookingCode(booking.id);

  return (
    <View style={styles.wrap}>
      {!isCancelled ? (
        <View
          style={[
            styles.flowStepBar,
            {
              backgroundColor: theme.colors.white,
              borderColor: theme.colors.border,
              borderRadius: theme.radii.default,
            },
          ]}
        >
          {FLOW_STEPS.map((label, idx) => {
            const done = isCompleted || idx < stepIndex;
            const isCurrent = !isCompleted && idx === stepIndex;
            const active = done || isCurrent;
            return (
              <View key={label} style={styles.stepItem}>
                <View
                  style={[
                    styles.stepNode,
                    {
                      backgroundColor: done
                        ? theme.colors.success
                        : isCurrent
                          ? theme.colors.primary
                          : theme.colors.gray,
                      borderColor: done
                        ? theme.colors.success
                        : isCurrent
                          ? theme.colors.primary
                          : theme.colors.border,
                    },
                  ]}
                >
                  {done ? (
                    <Feather name="check" size={12} color={theme.colors.white} />
                  ) : (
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
                  )}
                </View>
                <AppText
                  variant="caption"
                  weight={isCurrent ? theme.fontWeights.extrabold : theme.fontWeights.semibold}
                  style={{
                    color: done
                      ? theme.colors.success
                      : isCurrent
                        ? theme.colors.primaryDark
                        : theme.colors.subtext,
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
      ) : null}

      <Pressable
        onPress={() => setDetailsOpen(true)}
        accessibilityRole="button"
        accessibilityLabel="Xem yêu cầu cứu hộ"
        style={[
          styles.peekButton,
          {
            backgroundColor: theme.colors.white,
            borderColor: theme.colors.primaryBorder,
            borderRadius: theme.radii.default,
          },
        ]}
      >
        <View style={styles.peekLeft}>
          <Feather name="clipboard" size={16} color={theme.colors.primary} />
          <View style={styles.flex1}>
            <AppText
              variant="bodyMedium"
              weight={theme.fontWeights.bold}
              tone="primaryDark"
              numberOfLines={1}
            >
              Chi tiết yêu cầu · {vehicleTitle}
            </AppText>
            <AppText variant="caption" tone="subtext" numberOfLines={1}>
              {shortCode} · {booking.problemDescription}
            </AppText>
          </View>
        </View>

        <View style={styles.peekRight}>
          <StatusBadge label={statusMeta.label} tone={statusMeta.tone} />
          <Feather name="chevron-right" size={16} color={theme.colors.primaryDark} />
        </View>
      </Pressable>

      <Modal
        visible={detailsOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setDetailsOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.colors.surface, borderRadius: theme.radii.lg },
            ]}
          >
            <View style={styles.modalHeader}>
              <View style={styles.flex1}>
                <AppText variant="caption" tone="subtext" weight={theme.fontWeights.bold}>
                  {shortCode} · {formatBackendDateTime(booking.createdAt)}
                </AppText>
                <AppText variant="h3">
                  {role === 'PROVIDER' ? 'Chi tiết yêu cầu cứu hộ' : 'Chi tiết yêu cầu'}
                </AppText>
              </View>
              <Pressable onPress={() => setDetailsOpen(false)} hitSlop={8}>
                <Feather name="x" size={20} color={theme.colors.text} />
              </Pressable>
            </View>

            <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalScrollInner}>
              <View style={styles.detailRow}>
                <AppText variant="caption" tone="subtext">
                  Mã đơn đầy đủ
                </AppText>
                <AppText variant="caption" weight={theme.fontWeights.semibold}>
                  {booking.id}
                </AppText>
              </View>

              <View style={styles.detailRow}>
                <AppText variant="caption" tone="subtext">
                  Trạng thái
                </AppText>
                <View style={styles.badgeWrap}>
                  <StatusBadge label={statusMeta.label} tone={statusMeta.tone} dot />
                </View>
              </View>

              <View style={styles.detailRow}>
                <AppText variant="caption" tone="subtext">
                  Xe cần sửa
                </AppText>
                <AppText variant="bodyMedium" weight={theme.fontWeights.semibold}>
                  {vehicleTitle}
                </AppText>
              </View>

              <View style={styles.detailRow}>
                <AppText variant="caption" tone="subtext">
                  Biển số
                </AppText>
                <AppText variant="body">
                  {booking.vehicleLicensePlate || 'Chưa cung cấp'}
                </AppText>
              </View>

              <View style={styles.detailRow}>
                <AppText variant="caption" tone="subtext">
                  Mô tả sự cố
                </AppText>
                <AppText variant="body">{booking.problemDescription}</AppText>
              </View>

              <View style={styles.detailRow}>
                <AppText variant="caption" tone="subtext">
                  Vị trí cứu hộ
                </AppText>
                <AppText variant="body">
                  {booking.address || `${booking.latitude.toFixed(5)}, ${booking.longitude.toFixed(5)}`}
                </AppText>
              </View>

              {isCompleted ? (
                <View style={styles.detailRow}>
                  <AppText variant="caption" tone="subtext">
                    Hoàn tất thanh toán
                  </AppText>
                  <AppText variant="body">
                    {formatBackendDateTime(booking.completedAt ?? booking.updatedAt)} ·{' '}
                    {formatPaymentMethodLabel(booking.paymentMethod)}
                  </AppText>
                </View>
              ) : null}

              {booking.media && booking.media.length > 0 ? (
                <View style={styles.detailRow}>
                  <AppText variant="caption" tone="subtext">
                    Ảnh / video đính kèm ({booking.media.length})
                  </AppText>
                  <View style={styles.mediaGrid}>
                    {booking.media.map((m, idx) =>
                      m.type === 'VIDEO' ? (
                        <Pressable
                          key={`${m.url}_${idx}`}
                          onPress={() => setLightboxMedia({ url: m.url, type: 'VIDEO' })}
                          style={[
                            styles.videoTile,
                            {
                              backgroundColor: theme.colors.gray,
                              borderColor: theme.colors.border,
                              borderRadius: theme.radii.default,
                            },
                          ]}
                        >
                          <Feather name="play-circle" size={24} color={theme.colors.primary} />
                          <AppText variant="caption" tone="subtext">
                            Video #{idx + 1}
                          </AppText>
                        </Pressable>
                      ) : (
                        <Pressable
                          key={`${m.url}_${idx}`}
                          onPress={() => setLightboxMedia({ url: m.url, type: 'IMAGE' })}
                        >
                          <Image
                            source={{ uri: m.url }}
                            style={[styles.mediaThumb, { borderRadius: theme.radii.default }]}
                          />
                        </Pressable>
                      ),
                    )}
                  </View>
                </View>
              ) : null}

              {role === 'CUSTOMER' && providerProfile ? (
                <>
                  <Divider />
                  <View style={styles.detailRow}>
                    <AppText variant="caption" tone="subtext">
                      Thợ đã chọn
                    </AppText>
                    <View style={styles.mechanicRow}>
                      <Avatar
                        name={providerProfile.businessName || 'Thợ sửa xe'}
                        size="md"
                      />
                      <View style={styles.flex1}>
                        <AppText variant="bodyMedium" weight={theme.fontWeights.bold}>
                          {providerProfile.businessName || 'Cơ sở sửa xe MotoFix'}
                        </AppText>
                        <AppText variant="caption" tone="subtext">
                          {providerProfile.ratingCount > 0 && providerProfile.ratingAvg != null
                            ? `★ ${providerProfile.ratingAvg.toFixed(1)} / 5 · ${providerProfile.ratingCount} đánh giá`
                            : 'Chưa có đánh giá'}
                        </AppText>
                      </View>
                    </View>
                  </View>
                </>
              ) : null}

              {role === 'PROVIDER' ? (
                <View
                  style={[
                    styles.dtoNote,
                    { backgroundColor: theme.colors.gray, borderRadius: theme.radii.sm },
                  ]}
                >
                  <AppText variant="caption" tone="subtext">
                    Mã khách hàng: {booking.customerId}
                  </AppText>
                </View>
              ) : null}
            </ScrollView>

            <Button title="Đóng" variant="secondary" onPress={() => setDetailsOpen(false)} fullWidth />
          </View>
        </View>
      </Modal>

      <Modal
        visible={Boolean(lightboxMedia)}
        transparent
        animationType="fade"
        onRequestClose={() => setLightboxMedia(null)}
      >
        <View style={styles.lightboxBackdrop}>
          <View style={styles.lightboxHeader}>
            <AppText variant="bodyMedium" style={{ color: theme.colors.white }}>
              {lightboxMedia?.type === 'VIDEO' ? 'Video đính kèm' : 'Ảnh đính kèm'}
            </AppText>
            <Pressable onPress={() => setLightboxMedia(null)} hitSlop={10}>
              <Feather name="x" size={24} color={theme.colors.white} />
            </Pressable>
          </View>
          {lightboxMedia?.type === 'VIDEO' ? (
            <RequestVideoPreview uri={lightboxMedia.url} />
          ) : lightboxMedia ? (
            <Image
              source={{ uri: lightboxMedia.url }}
              style={styles.lightboxImage}
              resizeMode="contain"
            />
          ) : null}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 10,
  },
  flowStepBar: {
    flexDirection: 'row',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderWidth: 1,
  },
  stepItem: {
    flex: 1,
    gap: 4,
    alignItems: 'center',
  },
  stepNode: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  peekButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
  },
  peekLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  peekRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    maxHeight: '86%',
    padding: 16,
    gap: 12,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  modalScroll: {
    maxHeight: 450,
  },
  modalScrollInner: {
    gap: 10,
    paddingBottom: 6,
  },
  detailRow: {
    gap: 3,
  },
  badgeWrap: {
    alignSelf: 'flex-start',
  },
  mediaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  mediaThumb: {
    width: 82,
    height: 82,
  },
  videoTile: {
    width: 82,
    height: 82,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  mechanicRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  dtoNote: {
    padding: 8,
  },
  lightboxBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    justifyContent: 'center',
    padding: 16,
  },
  lightboxHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  lightboxImage: {
    width: '100%',
    height: '72%',
  },
  lightboxVideo: {
    width: '100%',
    height: 320,
    backgroundColor: '#000',
  },
  flex1: {
    flex: 1,
  },
});
