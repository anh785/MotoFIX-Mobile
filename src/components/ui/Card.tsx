import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useAppTheme } from '@/theme';

export type CardPadding = 'none' | 'sm' | 'md' | 'lg';

export interface CardProps {
  children: ReactNode;
  padding?: CardPadding;
  elevated?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Card({ children, padding = 'md', elevated = false, style }: CardProps) {
  const { theme } = useAppTheme();

  const paddingMap: Record<CardPadding, number> = {
    none: 0,
    sm: theme.spacing[4],
    md: theme.spacing[5],
    lg: theme.spacing[6],
  };

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.colors.white,
          borderColor: theme.colors.border,
          borderRadius: theme.radii.md,
          padding: paddingMap[padding],
        },
        elevated && theme.shadows.md,
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
  },
});
