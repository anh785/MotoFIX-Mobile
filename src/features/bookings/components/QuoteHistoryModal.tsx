import { Feather } from '@expo/vector-icons';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppText, Button, Divider, StatusBadge } from '@/components/ui';
import { useAppTheme } from '@/theme';
import { QUOTE_STATUS_META, type QuoteResponse } from '@/types/booking';
import { formatDateTimeShort, formatVnd } from '@/utils/formatters';

export interface QuoteHistoryModalProps {
  visible: boolean;
  quotes: QuoteResponse[];
  onClose: () => void;
}

export function QuoteHistoryModal({ visible, quotes, onClose }: QuoteHistoryModalProps) {
  const { theme } = useAppTheme();
  const sorted = [...quotes].sort((a, b) => b.version - a.version);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View
          style={[
            styles.card,
            { backgroundColor: theme.colors.surface, borderRadius: theme.radii.lg },
          ]}
        >
          <View style={styles.header}>
            <AppText variant="h3">Lịch sử phiên bản báo giá ({sorted.length})</AppText>
            <Pressable onPress={onClose} hitSlop={8} accessibilityRole="button" accessibilityLabel="Đóng">
              <Feather name="x" size={20} color={theme.colors.text} />
            </Pressable>
          </View>

          <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
            {sorted.length === 0 ? (
              <AppText variant="body" tone="subtext" align="center">
                Chưa có báo giá nào cho đơn cứu hộ này.
              </AppText>
            ) : (
              sorted.map((q) => {
                const meta = QUOTE_STATUS_META[q.status] ?? {
                  label: q.status,
                  tone: 'neutral' as const,
                };
                return (
                  <View
                    key={q.id}
                    style={[
                      styles.historyItem,
                      {
                        backgroundColor: theme.colors.white,
                        borderColor: theme.colors.border,
                        borderRadius: theme.radii.default,
                      },
                    ]}
                  >
                    <View style={styles.itemHead}>
                      <View style={styles.flex1}>
                        <AppText variant="bodyMedium" weight={theme.fontWeights.extrabold}>
                          Phiên bản v{q.version}
                        </AppText>
                        <AppText variant="caption" tone="subtext">
                          Tạo: {formatDateTimeShort(q.createdAt)}
                          {q.respondedAt ? ` · Phản hồi: ${formatDateTimeShort(q.respondedAt)}` : ''}
                        </AppText>
                      </View>
                      <StatusBadge label={meta.label} tone={meta.tone} />
                    </View>

                    <View
                      style={[
                        styles.diagBox,
                        { backgroundColor: theme.colors.gray, borderRadius: theme.radii.sm },
                      ]}
                    >
                      <AppText variant="caption" tone="subtext">
                        Chẩn đoán:
                      </AppText>
                      <AppText variant="body">{q.diagnosisNote}</AppText>
                    </View>

                    <View style={styles.lines}>
                      {q.items.map((item, idx) => (
                        <View key={item.id || `${item.name}_${idx}`} style={styles.lineRow}>
                          <AppText variant="caption" style={styles.flex1}>
                            {item.name} ({item.itemType === 'LABOR' ? 'Công sửa' : 'Phụ tùng'} · SL{' '}
                            {item.quantity})
                          </AppText>
                          <AppText variant="caption" weight={theme.fontWeights.bold}>
                            {formatVnd(item.amount)}
                          </AppText>
                        </View>
                      ))}
                    </View>

                    <Divider />

                    <View style={styles.totalBar}>
                      <AppText variant="bodyMedium" weight={theme.fontWeights.bold}>
                        Tổng cộng
                      </AppText>
                      <AppText variant="h3" tone="primaryDark">
                        {formatVnd(q.totalAmount)}
                      </AppText>
                    </View>
                  </View>
                );
              })
            )}
          </ScrollView>

          <Button title="Đóng" variant="secondary" onPress={onClose} fullWidth />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 16,
  },
  card: {
    maxHeight: '86%',
    padding: 16,
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  scroll: {
    maxHeight: 480,
  },
  scrollContent: {
    gap: 12,
    paddingBottom: 6,
  },
  historyItem: {
    borderWidth: 1,
    padding: 12,
    gap: 8,
  },
  itemHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  diagBox: {
    padding: 8,
    gap: 2,
  },
  lines: {
    gap: 6,
  },
  lineRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  totalBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  flex1: {
    flex: 1,
  },
});
