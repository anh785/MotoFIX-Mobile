import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { Header, Screen } from '@/components/layout';
import { AppText, Button, Card } from '@/components/ui';
import { useAppTheme } from '@/theme';

/**
 * Ported from MotoFIX-Frontend/src/app/pages/ForbiddenPage.tsx
 */
export default function ForbiddenScreen() {
  const { theme } = useAppTheme();
  const router = useRouter();

  return (
    <Screen header={<Header title="Không có quyền truy cập" showBack />}>
      <View style={styles.center}>
        <Card padding="lg" elevated style={styles.card}>
          <View
            style={[
              styles.iconBox,
              {
                backgroundColor: theme.colors.errorLight,
                borderRadius: theme.radii.md,
              },
            ]}
          >
            <Feather name="shield-off" size={28} color={theme.colors.error} />
          </View>
          <AppText variant="h1" align="center">
            403 · Không có quyền truy cập
          </AppText>
          <AppText variant="body" tone="subtext" align="center">
            Tài khoản hoặc vai trò hiện tại của bạn không được phép truy cập khu vực này.
          </AppText>
          <Button
            title="Về trang bắt đầu"
            fullWidth
            onPress={() => router.replace('/')}
          />
        </Card>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    justifyContent: 'center',
  },
  card: {
    alignItems: 'center',
    gap: 14,
  },
  iconBox: {
    width: 60,
    height: 60,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
