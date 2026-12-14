import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useAppTheme } from '@/theme';
import { AppText } from './AppText';

export interface LoadingIndicatorProps {
  message?: string;
  size?: 'small' | 'large';
}

export function LoadingIndicator({ message, size = 'small' }: LoadingIndicatorProps) {
  const { theme } = useAppTheme();

  return (
    <View style={styles.wrap} accessibilityRole="progressbar">
      <ActivityIndicator size={size} color={theme.colors.primary} />
      {message ? (
        <AppText variant="body" tone="subtext" align="center">
          {message}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 16,
  },
});
