import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useAppTheme, type BadgeTone } from '@/theme';
import { AppText } from './AppText';

export interface StatusBadgeProps {
  label: string;
  tone?: BadgeTone;
  dot?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * Ported from MotoFIX-Frontend/src/components/ui/Badge.tsx
 */
export function StatusBadge({ label, tone = 'neutral', dot = false, style }: StatusBadgeProps) {
  const { theme } = useAppTheme();

  const toneColors: Record<BadgeTone, { bg: string; text: string }> = {
    neutral: { bg: theme.colors.gray, text: theme.colors.subtext },
    primary: { bg: theme.colors.primaryLight, text: theme.colors.primaryDark },
    info: { bg: theme.colors.infoLight, text: theme.colors.info },
    success: { bg: theme.colors.successLight, text: theme.colors.success },
    warning: { bg: theme.colors.warningLight, text: theme.colors.warningText },
    danger: { bg: theme.colors.errorLight, text: theme.colors.error },
  };

  const palette = toneColors[tone];

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: palette.bg,
          borderRadius: theme.radii.default,
        },
        style,
      ]}
    >
      {dot ? <View style={[styles.dot, { backgroundColor: palette.text }]} /> : null}
      <AppText variant="caption" weight={theme.fontWeights.bold} style={{ color: palette.text }}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingVertical: 4,
    paddingHorizontal: 10,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 9999,
  },
});
