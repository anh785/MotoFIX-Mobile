import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { Header, Screen } from '@/components/layout';
import { AppText, Button, Card } from '@/components/ui';
import { useAppTheme } from '@/theme';

/**
 * Ported from MotoFIX-Frontend/src/app/pages/NotFoundPage.tsx
 */
export default function NotFoundScreen() {
  const { theme } = useAppTheme();
  const router = useRouter();

  return (
    <Screen header={<Header title="Không tìm thấy trang" showBack />}>
      <View style={styles.center}>
        <Card padding="lg" elevated style={styles.card}>
          <View
            style={[
              styles.iconBox,
              {
                backgroundColor: theme.colors.primaryLight,
                borderRadius: theme.radii.md,
              },
            ]}
          >
            <Feather name="compass" size={28} color={theme.colors.primary} />
          </View>
          <AppText variant="h1" align="center">
            404 · Không tìm thấy trang
          </AppText>
          <AppText variant="body" tone="subtext" align="center">
            Đường dẫn bạn truy cập không tồn tại hoặc đã được di chuyển.
          </AppText>
          <Button
            title="Quay về trang chính"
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
