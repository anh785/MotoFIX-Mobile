import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useAppTheme } from '@/theme';
import { AppText } from './AppText';
import { BrandLogo } from './BrandLogo';

export interface LoadingScreenProps {
  message?: string;
  showBrand?: boolean;
}

export function LoadingScreen({
  message = 'Đang tải dữ liệu...',
  showBrand = true,
}: LoadingScreenProps) {
  const { theme } = useAppTheme();

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      {showBrand ? <BrandLogo size="large" subtitle="CỨU HỘ XE MÁY LƯU ĐỘNG" /> : null}
      <View style={styles.spinnerRow}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
        <AppText variant="body" tone="subtext" align="center">
          {message}
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 24,
  },
  spinnerRow: {
    alignItems: 'center',
    gap: 12,
  },
});
