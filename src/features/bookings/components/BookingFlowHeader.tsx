import { Feather } from '@expo/vector-icons';
import { useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppText, Button, StatusBadge } from '@/components/ui';
import { useAppTheme } from '@/theme';
import {
  BOOKING_STATUS_META,
  getBookingFlowStepIndex,
  type ActiveBooking,
} from '@/types/booking';
import { formatBackendDateTime, formatShortBookingCode } from '@/utils/formatters';

const FLOW_STEPS = ['Tìm thợ', 'Thợ đến', 'Khám xe', 'Sửa xe', 'Thanh toán'] as const;

export interface BookingFlowHeaderProps {
  booking: ActiveBooking;
}

export function BookingFlowHeader({ booking }: BookingFlowHeaderProps) {
  const { theme } = useAppTheme();
  const [detailsOpen, setDetailsOpen] = useState(false);

  const isTerminal = booking.status === 'COMPLETED' || booking.status === 'CANCELLED';
  const stepIndex = getBookingFlowStepIndex(booking.status);
  const statusMeta = BOOKING_STATUS_META[booking.status] ?? {
    label: booking.status,
    tone: 'neutral' as const,
  };
  const vehicleText =
    [booking.vehicleBrand, booking.vehicleModel, booking.vehicleLicensePlate]
      .filter(Boolean)
      .join(' · ') || 'Xe máy cứu hộ';

  return (
    <View style={styles.wrap}>
      {!isTerminal ? (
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
            const active = idx <= stepIndex;
            const isCurrent = idx === stepIndex;
            return (
              <View key={label} style={styles.stepItem}>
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
                  weight={isCurrent ? theme.fontWeights.extrabold : theme.fontWeights.semibold}
                  style={{
                    color: isCurrent ? theme.colors.primaryDark : theme.colors.subtext,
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
          styles.summaryStrip,
          {
            backgroundColor: theme.colors.primaryLight,
            borderColor: theme.colors.primaryBorder,
            borderRadius: theme.radii.default,
          },
        ]}
      >
        <View style={styles.summaryCopy}>
          <View style={styles.summaryTopRow}>
            <AppText variant="caption" weight={theme.fontWeights.bold} tone="primaryDark">
              {formatShortBookingCode(booking.id)} · {vehicleText}
            </AppText>
            <StatusBadge label={statusMeta.label} tone={statusMeta.tone} />
          </View>
          <AppText variant="caption" tone="subtext" numberOfLines={1}>
            {booking.problemDescription}
          </AppText>
        </View>
        <View style={styles.summaryAction}>
          <AppText variant="caption" weight={theme.fontWeights.bold} tone="primaryDark">
            Xem yêu cầu
          </AppText>
          <Feather name="chevron-right" size={14} color={theme.colors.primaryDark} />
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
              <AppText variant="h3">Thông tin yêu cầu cứu hộ</AppText>
              <Pressable onPress={() => setDetailsOpen(false)} hitSlop={8}>
                <Feather name="x" size={20} color={theme.colors.text} />
              </Pressable>
            </View>

            <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalScrollInner}>
              <View style={styles.detailRow}>
                <AppText variant="caption" tone="subtext">
                  Mã đơn
                </AppText>
                <AppText variant="bodyMedium" weight={theme.fontWeights.semibold}>
                  {booking.id}
                </AppText>
              </View>
              <View style={styles.detailRow}>
                <AppText variant="caption" tone="subtext">
                  Thời gian tạo
                </AppText>
                <AppText variant="body">{formatBackendDateTime(booking.createdAt)}</AppText>
              </View>
              <View style={styles.detailRow}>
                <AppText variant="caption" tone="subtext">
                  Phương tiện
                </AppText>
                <AppText variant="bodyMedium" weight={theme.fontWeights.semibold}>
                  {vehicleText}
                </AppText>
              </View>
              <View style={styles.detailRow}>
                <AppText variant="caption" tone="subtext">
                  Địa chỉ cứu hộ
                </AppText>
                <AppText variant="body">{booking.address || 'Theo tọa độ GPS'}</AppText>
              </View>
              <View style={styles.detailRow}>
                <AppText variant="caption" tone="subtext">
                  Mô tả sự cố
                </AppText>
                <AppText variant="body">{booking.problemDescription}</AppText>
              </View>

              {booking.media && booking.media.length > 0 ? (
                <View style={styles.detailRow}>
                  <AppText variant="caption" tone="subtext">
                    Ảnh / video đính kèm ({booking.media.length})
                  </AppText>
                  <View style={styles.mediaGrid}>
                    {booking.media.map((m, idx) =>
                      m.type === 'VIDEO' ? (
                        <View
                          key={`${m.url}_${idx}`}
                          style={[
                            styles.videoTile,
                            {
                              backgroundColor: theme.colors.gray,
                              borderColor: theme.colors.border,
                              borderRadius: theme.radii.default,
                            },
                          ]}
                        >
                          <Feather name="video" size={20} color={theme.colors.primary} />
                          <AppText variant="caption" tone="subtext">
                            Video #{idx + 1}
                          </AppText>
                        </View>
                      ) : (
                        <Image
                          key={`${m.url}_${idx}`}
                          source={{ uri: m.url }}
                          style={[styles.mediaThumb, { borderRadius: theme.radii.default }]}
                        />
                      ),
                    )}
                  </View>
                </View>
              ) : null}
            </ScrollView>

            <Button title="Đóng" variant="secondary" onPress={() => setDetailsOpen(false)} fullWidth />
          </View>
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
  summaryStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
  },
  summaryCopy: {
    flex: 1,
    gap: 4,
  },
  summaryTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  summaryAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    maxHeight: '85%',
    padding: 16,
    gap: 12,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalScroll: {
    maxHeight: 420,
  },
  modalScrollInner: {
    gap: 10,
    paddingBottom: 6,
  },
  detailRow: {
    gap: 2,
  },
  mediaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  mediaThumb: {
    width: 80,
    height: 80,
  },
  videoTile: {
    width: 80,
    height: 80,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
});
