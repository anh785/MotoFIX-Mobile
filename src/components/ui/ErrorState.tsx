import { Feather } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';
import { useAppTheme } from '@/theme';
import { AppText } from './AppText';
import { Button } from './Button';

export interface ErrorStateProps {
  title?: string;
  description: string;
  retryLabel?: string;
  onRetry?: () => void;
  retrying?: boolean;
}

export function ErrorState({
  title = 'Đã xảy ra lỗi',
  description,
  retryLabel = 'Thử lại',
  onRetry,
  retrying = false,
}: ErrorStateProps) {
  const { theme } = useAppTheme();

  return (
    <View style={styles.state} accessibilityRole="alert">
      <View
        style={[
          styles.iconBox,
          {
            backgroundColor: theme.colors.errorLight,
            borderRadius: theme.radii.default,
          },
        ]}
      >
        <Feather name="alert-circle" size={24} color={theme.colors.error} />
      </View>
      <AppText variant="h3" align="center">
        {title}
      </AppText>
      <AppText variant="body" tone="subtext" align="center" style={styles.description}>
        {description}
      </AppText>
      {onRetry ? (
        <View style={styles.action}>
          <Button
            title={retryLabel}
            variant="secondary"
            size="sm"
            loading={retrying}
            onPress={onRetry}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  state: {
    alignItems: 'center',
    paddingVertical: 24,
    paddingHorizontal: 16,
    gap: 10,
  },
  iconBox: {
    width: 56,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
  },
  description: {
    maxWidth: 340,
  },
  action: {
    marginTop: 6,
  },
});
