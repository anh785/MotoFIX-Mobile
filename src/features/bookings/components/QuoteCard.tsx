import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText, StatusBadge } from '@/components/ui';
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

  const showDiff =
    quote.status === 'PENDING' &&
    comparedAcceptedQuote != null &&
    comparedAcceptedQuote.id !== quote.id;
  const diffAmount = showDiff ? quote.totalAmount - comparedAcceptedQuote.totalAmount : 0;

  const resolvedTitle =
    title ||
    (quote.status === 'PENDING'
      ? 'Báo giá cần xác nhận'
      : quote.status === 'ACCEPTED'
        ? 'Báo giá đang áp dụng'
        : `Báo giá v${quote.version}`);

  return (
    <View
      style={[
        styles.quoteCard,
        {
          borderColor: theme.colors.border,
          borderRadius: theme.radii.default,
          backgroundColor: theme.colors.white,
        },
      ]}
    >
      {/* Header bar matching FE .quoteHead */}
      <View
        style={[
          styles.quoteHead,
          {
            backgroundColor: theme.colors.primaryLight,
            borderBottomColor: theme.colors.primaryBorder,
          },
        ]}
      >
        <View style={styles.quoteHeadTitle}>
          <AppText
            variant="caption"
            weight={theme.fontWeights.bold}
            style={[styles.eyebrow, { color: theme.colors.primaryDark }]}
          >
            PHIÊN BẢN V{quote.version}
          </AppText>
          <AppText variant="bodyMedium" weight={theme.fontWeights.bold}>
            {resolvedTitle}
          </AppText>
        </View>
        <StatusBadge label={meta.label} tone={meta.tone} />
      </View>

      <View style={styles.quoteBody}>
        {/* Diagnosis box matching FE .diagnosisBox */}
        <View
          style={[
            styles.diagnosisBox,
            {
              backgroundColor: theme.colors.gray,
              borderColor: theme.colors.border,
              borderRadius: theme.radii.default,
            },
          ]}
        >
          <AppText variant="caption" tone="subtext" weight={theme.fontWeights.bold}>
            Chẩn đoán của thợ
          </AppText>
          <AppText variant="body">{quote.diagnosisNote}</AppText>
        </View>

        {showDiff && comparedAcceptedQuote ? (
          <View
            style={[
              styles.diffNotice,
              {
                backgroundColor: theme.colors.warningLight,
                borderColor: theme.colors.warningBorder,
                borderRadius: theme.radii.default,
              },
            ]}
          >
            <AppText variant="caption" style={{ color: theme.colors.warningText }}>
              <AppText variant="caption" weight={theme.fontWeights.bold} style={{ color: theme.colors.warningText }}>
                So sánh với bản đang áp dụng v{comparedAcceptedQuote.version}:{' '}
              </AppText>
              Tổng tiền thay đổi{' '}
              {diffAmount >= 0
                ? `+${formatVnd(diffAmount)}`
                : `-${formatVnd(Math.abs(diffAmount))}`}{' '}
              (từ {formatVnd(comparedAcceptedQuote.totalAmount)} thành{' '}
              {formatVnd(quote.totalAmount)}). Bản v{comparedAcceptedQuote.version} vẫn giữ hiệu
              lực cho đến khi khách chấp nhận bản mới.
            </AppText>
          </View>
        ) : null}

        {/* Table-like items block matching FE .quoteTable */}
        <View style={styles.tableWrap}>
          <View style={[styles.tableHeaderRow, { borderBottomColor: theme.colors.border }]}>
            <AppText variant="caption" tone="subtext" weight={theme.fontWeights.bold} style={styles.colItem}>
              Hạng mục
            </AppText>
            <AppText
              variant="caption"
              tone="subtext"
              weight={theme.fontWeights.bold}
              style={styles.colQty}
            >
              SL × Đơn giá
            </AppText>
            <AppText
              variant="caption"
              tone="subtext"
              weight={theme.fontWeights.bold}
              style={styles.colAmount}
            >
              Thành tiền
            </AppText>
          </View>

          {quote.items.map((item, idx) => {
            const isLast = idx === quote.items.length - 1;
            return (
              <View
                key={item.id || `${item.name}_${idx}`}
                style={[
                  styles.tableRow,
                  !isLast && {
                    borderBottomWidth: 1,
                    borderBottomColor: theme.colors.borderSubtle,
                  },
                ]}
              >
                <View style={styles.colItem}>
                  <AppText variant="bodyMedium" weight={theme.fontWeights.semibold}>
                    {item.name}
                  </AppText>
                  {item.description ? (
                    <AppText variant="caption" tone="subtext">
                      {item.description}
                    </AppText>
                  ) : null}
                  <View style={styles.itemMetaRow}>
                    <StatusBadge
                      label={item.itemType === 'LABOR' ? 'Công sửa' : 'Phụ tùng'}
                      tone={item.itemType === 'LABOR' ? 'info' : 'neutral'}
                    />
                  </View>
                </View>

                <AppText variant="caption" tone="subtext" style={styles.colQty}>
                  {item.quantity} × {formatVnd(item.unitPrice)}
                </AppText>

                <AppText variant="bodyMedium" weight={theme.fontWeights.bold} style={styles.colAmount}>
                  {formatVnd(item.amount)}
                </AppText>
              </View>
            );
          })}
        </View>

        {/* Total bar matching FE .totalBar */}
        <View style={[styles.totalBar, { borderTopColor: theme.colors.border }]}>
          <View style={styles.flex1}>
            <AppText variant="body" tone="subtext" weight={theme.fontWeights.semibold}>
              Tổng chi phí chính thức
            </AppText>
            <AppText variant="caption" tone="subtext">
              Tạo lúc {formatBackendDateTime(quote.createdAt)}
            </AppText>
          </View>
          <AppText
            variant="h2"
            weight={theme.fontWeights.extrabold}
            style={{ color: theme.colors.primaryDark }}
          >
            {formatVnd(quote.totalAmount)}
          </AppText>
        </View>

        {footerAction ? <View style={styles.footerSlot}>{footerAction}</View> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  quoteCard: {
    borderWidth: 1,
    overflow: 'hidden',
  },
  quoteHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  quoteHeadTitle: {
    flex: 1,
    gap: 2,
  },
  eyebrow: {
    fontSize: 11,
    letterSpacing: 0.6,
  },
  quoteBody: {
    padding: 14,
    gap: 12,
  },
  diagnosisBox: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 4,
  },
  diffNotice: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  tableWrap: {
    gap: 0,
  },
  tableHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 2,
    borderBottomWidth: 1,
    gap: 8,
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 10,
    paddingHorizontal: 2,
    gap: 8,
  },
  colItem: {
    flex: 1.4,
    gap: 3,
  },
  colQty: {
    flex: 1,
    textAlign: 'right',
  },
  colAmount: {
    flex: 0.9,
    textAlign: 'right',
  },
  itemMetaRow: {
    flexDirection: 'row',
    marginTop: 2,
  },
  totalBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  footerSlot: {
    paddingTop: 2,
  },
  flex1: {
    flex: 1,
  },
});
