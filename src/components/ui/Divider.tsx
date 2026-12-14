import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useAppTheme } from '@/theme';

export interface DividerProps {
  spacing?: number;
  style?: StyleProp<ViewStyle>;
}

export function Divider({ spacing = 0, style }: DividerProps) {
  const { theme } = useAppTheme();
  return (
    <View
      style={[
        styles.divider,
        {
          backgroundColor: theme.colors.borderSubtle,
          marginVertical: spacing,
        },
        style,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  divider: {
    height: 1,
    width: '100%',
  },
});
