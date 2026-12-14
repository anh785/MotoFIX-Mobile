import { Feather } from '@expo/vector-icons';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppText, Button } from '@/components/ui';
import { useAppTheme } from '@/theme';
import type { QuoteResponse } from '@/types/booking';
import { QuoteCard } from './QuoteCard';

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
            { backgroundColor: theme.colors.background, borderRadius: theme.radii.lg },
          ]}
        >
          <View style={styles.header}>
            <AppText variant="h3">Lịch sử báo giá ({sorted.length})</AppText>
            <Pressable onPress={onClose} hitSlop={8}>
              <Feather name="x" size={20} color={theme.colors.text} />
            </Pressable>
          </View>

          <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
            {sorted.map((quote) => (
              <QuoteCard key={quote.id} quote={quote} />
            ))}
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
    maxHeight: 460,
  },
  scrollContent: {
    gap: 12,
    paddingBottom: 6,
  },
});
