import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText, Card, Divider, StatusBadge } from '@/components/ui';
import { useAppTheme } from '@/theme';
import { QUOTE_STATUS_META, type QuoteResponse } from '@/types/booking';
import { formatBackendDateTime, formatVnd } from '@/utils/formatters';

export interface QuoteCardProps {
  quote: QuoteResponse;
  title?: string;
  comparedAcceptedQuote?: QuoteResponse | null;
  footerAction?: ReactNode;
}

export function QuoteCard({
  quote,
  title,
  comparedAcceptedQuote,
  footerAction,
}: QuoteCardProps) {
  const { theme } = useAppTheme();
  const meta = QUOTE_STATUS_META[quote.status] ?? {
    label: quote.status,
    tone: 'neutral' as const,
  };

  const diffAmount =
    comparedAcceptedQuote != null ? quote.totalAmount - comparedAcceptedQuote.totalAmount : null;

  return (
    <Card padding="md" style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.flex1}>
          <AppText variant="h3">
            {title || `Báo giá v${quote.version}`}
          </AppText>
          <AppText variant="caption" tone="subtext">
            Tạo lúc {formatBackendDateTime(quote.createdAt)}
          </AppText>
        </View>
        <StatusBadge label={meta.label} tone={meta.tone} />
      </View>

      {diffAmount != null && diffAmount !== 0 ? (
        <View
          style={[
            styles.diffBanner,
            {
              backgroundColor:
                diffAmount > 0 ? theme.colors.warningLight : theme.colors.successLight,
              borderColor:
                diffAmount > 0 ? theme.colors.warningBorder : theme.colors.successBorder,
              borderRadius: theme.radii.default,
            },
          ]}
        >
          <AppText
            variant="caption"
            weight={theme.fontWeights.semibold}
            style={{
              color: diffAmount > 0 ? theme.colors.warningText : theme.colors.success,
            }}
          >
            {diffAmount > 0
              ? `Tăng ${formatVnd(diffAmount)} so với báo giá đã duyệt v${comparedAcceptedQuote?.version}`
              : `Giảm ${formatVnd(Math.abs(diffAmount))} so với báo giá đã duyệt v${comparedAcceptedQuote?.version}`}
          </AppText>
        </View>
      ) : null}

      <View
        style={[
          styles.diagnosisBox,
          { backgroundColor: theme.colors.gray, borderRadius: theme.radii.default },
        ]}
      >
        <AppText variant="caption" tone="subtext" weight={theme.fontWeights.semibold}>
          Chẩn đoán hư hỏng
        </AppText>
        <AppText variant="body">{quote.diagnosisNote}</AppText>
      </View>

      <View style={styles.itemsList}>
        {quote.items.map((item, idx) => (
          <View key={item.id || `${item.name}_${idx}`} style={styles.itemRow}>
            <View style={styles.flex1}>
              <View style={styles.itemTitleRow}>
                <StatusBadge
                  label={item.itemType === 'LABOR' ? 'Công sửa' : 'Phụ tùng'}
                  tone={item.itemType === 'LABOR' ? 'info' : 'neutral'}
                />
                <AppText variant="bodyMedium" weight={theme.fontWeights.semibold} style={styles.flex1}>
                  {item.name}
                </AppText>
              </View>
              <AppText variant="caption" tone="subtext">
                {item.quantity} × {formatVnd(item.unitPrice)}
                {item.description ? ` · ${item.description}` : ''}
              </AppText>
            </View>
            <AppText variant="bodyMedium" weight={theme.fontWeights.bold}>
              {formatVnd(item.amount)}
            </AppText>
          </View>
        ))}
      </View>

      <Divider />

      <View style={styles.totalRow}>
        <AppText variant="bodyMedium" weight={theme.fontWeights.semibold}>
          Tổng chi phí dự kiến
        </AppText>
        <AppText variant="h3" tone="primary">
          {formatVnd(quote.totalAmount)}
        </AppText>
      </View>

      {footerAction ? <View style={styles.footerSlot}>{footerAction}</View> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  flex1: {
    flex: 1,
  },
  diffBanner: {
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  diagnosisBox: {
    padding: 10,
    gap: 3,
  },
  itemsList: {
    gap: 10,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  itemTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  totalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  footerSlot: {
    paddingTop: 2,
  },
});
