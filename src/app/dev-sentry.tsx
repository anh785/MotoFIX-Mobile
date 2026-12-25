import { Feather } from '@expo/vector-icons';
import { Redirect, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText, Button, Card } from '@/components/ui';
import {
  getSentryStatus,
  isSentryDevToolsEnabled,
  sendSentryTestError,
  type SendSentryTestErrorResult,
} from '@/monitoring/sentry';
import { useAppTheme } from '@/theme';

function RenderCrashTrigger(): never {
  throw new Error('[MotoFIX][DEV] Error Boundary render crash test');
}

function DevSentryScreenContent() {
  const { theme } = useAppTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [shouldCrash, setShouldCrash] = useState(false);
  const [lastResult, setLastResult] = useState<SendSentryTestErrorResult | null>(null);
  const status = getSentryStatus();

  if (shouldCrash) {
    return <RenderCrashTrigger />;
  }

  const handleSendTestError = () => {
    setLastResult(sendSentryTestError());
  };

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: theme.colors.background,
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
        },
      ]}
    >
      <View
        style={[
          styles.header,
          {
            backgroundColor: theme.colors.surface,
            borderBottomColor: theme.colors.border,
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Quay lại"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          style={[
            styles.backButton,
            {
              borderColor: theme.colors.border,
              borderRadius: theme.radii.default,
            },
          ]}
        >
          <Feather name="arrow-left" size={18} color={theme.colors.text} />
        </Pressable>
        <View style={styles.headerText}>
          <AppText variant="h3">Kiểm thử Sentry (DEV)</AppText>
          <AppText variant="caption" tone="subtext">
            Chỉ khả dụng trong môi trường development/test
          </AppText>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <Card style={styles.card}>
          <AppText variant="h3">Trạng thái tích hợp</AppText>
          <View style={styles.statusRow}>
            <AppText variant="body" tone="subtext">
              Môi trường
            </AppText>
            <AppText variant="label">{status.environment}</AppText>
          </View>
          <View style={styles.statusRow}>
            <AppText variant="body" tone="subtext">
              Đã khởi tạo
            </AppText>
            <AppText variant="label">{status.initialized ? 'Có' : 'Chưa'}</AppText>
          </View>
          <View style={styles.statusRow}>
            <AppText variant="body" tone="subtext">
              DSN đã cấu hình
            </AppText>
            <AppText variant="label">{status.dsnConfigured ? 'Có' : 'Không'}</AppText>
          </View>
          <View style={styles.statusRow}>
            <AppText variant="body" tone="subtext">
              Trạng thái gửi lỗi
            </AppText>
            <AppText variant="label">{status.enabled ? 'Đang bật' : 'Đang tắt'}</AppText>
          </View>
        </Card>

        <Card style={styles.card}>
          <AppText variant="h3">1. Gửi lỗi thử nghiệm tới Sentry</AppText>
          <AppText variant="body" tone="subtext">
            Gửi một sự kiện lỗi kiểm thử có nhãn nhận diện rõ ràng tới Sentry mà không ghi dữ liệu
            giả vào database.
          </AppText>
          <Button title="Gửi lỗi thử nghiệm tới Sentry" onPress={handleSendTestError} fullWidth />
          {lastResult ? (
            <View
              style={[
                styles.resultBox,
                {
                  backgroundColor: theme.colors.gray,
                  borderColor: theme.colors.border,
                  borderRadius: theme.radii.default,
                },
              ]}
            >
              <AppText variant="caption" tone="subtext">
                {lastResult.sent
                  ? `Đã gửi lỗi thử nghiệm${lastResult.eventId ? ` (eventId: ${lastResult.eventId})` : ''}.`
                  : `Không gửi được (${lastResult.reason ?? 'unknown'}).`}
              </AppText>
            </View>
          ) : null}
        </Card>

        <Card style={styles.card}>
          <AppText variant="h3">2. Kiểm thử Error Boundary</AppText>
          <AppText variant="body" tone="subtext">
            Gây lỗi render có kiểm soát để xác minh giao diện fallback tiếng Việt, ghi nhận Sentry
            và nút Thử lại giao diện.
          </AppText>
          <Button
            title="Kích hoạt lỗi render (Error Boundary)"
            variant="danger"
            onPress={() => setShouldCrash(true)}
            fullWidth
          />
        </Card>
      </ScrollView>
    </View>
  );
}

export default function DevSentryScreen() {
  if (!isSentryDevToolsEnabled()) {
    return <Redirect href="/" />;
  }
  return <DevSentryScreenContent />;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  backButton: {
    width: 36,
    height: 36,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  content: {
    padding: 16,
    gap: 16,
  },
  card: {
    gap: 12,
  },
  statusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  resultBox: {
    borderWidth: 1,
    padding: 10,
  },
});
