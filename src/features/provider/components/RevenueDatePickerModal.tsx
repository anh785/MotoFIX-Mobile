import { Feather } from '@expo/vector-icons';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { AppText, Button } from '@/components/ui';
import { useAppTheme } from '@/theme';
import { formatLocalDateIso } from '@/utils/formatters';
import { buildCalendarMonthGrid, clampDateIso } from '../utils/calendarUtils';

const WEEKDAY_LABELS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

function parseIsoYearMonth(iso: string): { year: number; monthIndex: number } {
  const [y, m] = iso.split('-').map(Number);
  const now = new Date();
  return {
    year: y || now.getFullYear(),
    monthIndex: m ? m - 1 : now.getMonth(),
  };
}

export interface RevenueDatePickerModalProps {
  visible: boolean;
  selectedDate: string;
  maxDate: string;
  onSelectDate: (isoDate: string) => void;
  onClose: () => void;
}

export function RevenueDatePickerModal({
  visible,
  selectedDate,
  maxDate,
  onSelectDate,
  onClose,
}: RevenueDatePickerModalProps) {
  const { theme } = useAppTheme();
  const initial = parseIsoYearMonth(selectedDate);
  const maxYm = parseIsoYearMonth(maxDate);

  const [viewYear, setViewYear] = useState(initial.year);
  const [viewMonth, setViewMonth] = useState(initial.monthIndex);

  const isAtMaxMonth =
    viewYear > maxYm.year || (viewYear === maxYm.year && viewMonth >= maxYm.monthIndex);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (isAtMaxMonth) return;
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const cells = buildCalendarMonthGrid(viewYear, viewMonth);
  const yesterdayDt = new Date();
  yesterdayDt.setDate(yesterdayDt.getDate() - 1);
  const yesterdayIso = formatLocalDateIso(yesterdayDt);

  const choose = (iso: string) => {
    const clamped = clampDateIso(iso, maxDate);
    onSelectDate(clamped);
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View
          style={[
            styles.card,
            {
              backgroundColor: theme.colors.surface,
              borderRadius: theme.radii.lg,
              borderColor: theme.colors.border,
            },
          ]}
        >
          <View style={styles.monthHeader}>
            <Pressable
              onPress={handlePrevMonth}
              style={styles.navBtn}
              accessibilityLabel="Tháng trước"
            >
              <Feather name="chevron-left" size={20} color={theme.colors.text} />
            </Pressable>
            <AppText variant="h3" weight={theme.fontWeights.bold}>
              Tháng {viewMonth + 1} / {viewYear}
            </AppText>
            <Pressable
              disabled={isAtMaxMonth}
              onPress={handleNextMonth}
              style={[styles.navBtn, isAtMaxMonth && { opacity: 0.3 }]}
              accessibilityLabel="Tháng sau"
            >
              <Feather name="chevron-right" size={20} color={theme.colors.text} />
            </Pressable>
          </View>

          <View style={styles.weekRow}>
            {WEEKDAY_LABELS.map((lbl) => (
              <View key={lbl} style={styles.weekCell}>
                <AppText variant="caption" tone="subtext" weight={theme.fontWeights.bold}>
                  {lbl}
                </AppText>
              </View>
            ))}
          </View>

          <View style={styles.grid}>
            {cells.map((cell) => {
              const disabled = cell.iso > maxDate;
              const isSelected = cell.iso === selectedDate;
              const isToday = cell.iso === maxDate;

              return (
                <Pressable
                  key={cell.iso}
                  disabled={disabled}
                  onPress={() => choose(cell.iso)}
                  style={[
                    styles.dayCell,
                    { borderRadius: theme.radii.default },
                    isToday &&
                      !isSelected && {
                        borderWidth: 1,
                        borderColor: theme.colors.primaryBorder,
                      },
                    isSelected && {
                      backgroundColor: theme.colors.primary,
                    },
                    disabled && { opacity: 0.32 },
                  ]}
                >
                  <AppText
                    variant="bodyMedium"
                    weight={isSelected ? theme.fontWeights.extrabold : theme.fontWeights.medium}
                    style={{
                      color: isSelected
                        ? theme.colors.white
                        : cell.inMonth
                          ? theme.colors.text
                          : theme.colors.subtext,
                    }}
                  >
                    {cell.day}
                  </AppText>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.quickRow}>
            <Button
              title="Hôm qua"
              variant="secondary"
              size="sm"
              onPress={() => choose(yesterdayIso)}
              style={styles.flex1}
            />
            <Button
              title="Hôm nay"
              variant="secondary"
              size="sm"
              onPress={() => choose(maxDate)}
              style={styles.flex1}
            />
          </View>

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
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  monthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  navBtn: {
    padding: 6,
  },
  weekRow: {
    flexDirection: 'row',
  },
  weekCell: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 4,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCell: {
    width: '14.2857%',
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickRow: {
    flexDirection: 'row',
    gap: 10,
  },
  flex1: {
    flex: 1,
  },
});
