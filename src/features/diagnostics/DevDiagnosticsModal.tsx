import { Feather } from '@expo/vector-icons';
import { AxiosError, AxiosHeaders } from 'axios';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { normalizeApiError } from '@/api/errorHandler';
import {
  AppText,
  BrandLogo,
  Button,
  Card,
  Dialog,
  Divider,
  EmptyState,
  ErrorState,
  Input,
  StatusBadge,
  useToast,
} from '@/components/ui';
import { env } from '@/config/env';
import { useAppTheme } from '@/theme';

export interface DevDiagnosticsModalProps {
  visible: boolean;
  onClose: () => void;
}

/**
 * Strictly development-only (__DEV__) diagnostics dialog for Phase 01 verification.
 * Separated from end-user navigation and never exposes secrets or auth bypasses.
 */
export function DevDiagnosticsModal({ visible, onClose }: DevDiagnosticsModalProps) {
  const { theme, themeName, setThemeName } = useAppTheme();
  const { showToast } = useToast();
  const router = useRouter();
  const [sampleInput, setSampleInput] = useState('');
  const [errorPreview, setErrorPreview] = useState<string | null>(null);

  if (!__DEV__) {
    return null;
  }

  const runErrorNormalizationSample = (mode: 'render-timeout' | 'local-timeout' | 'unauthorized') => {
    if (mode === 'render-timeout') {
      const err = new AxiosError('timeout of 15000ms exceeded', 'ECONNABORTED', {
        headers: new AxiosHeaders(),
        baseURL: 'https://motofix-backend-8jjr.onrender.com/api',
        url: '/bookings/active',
      });
      const normalized = normalizeApiError(err);
      setErrorPreview(`[${normalized.kind}] ${normalized.message}`);
      showToast(normalized.message, 'warning');
      return;
    }

    if (mode === 'local-timeout') {
      const err = new AxiosError('timeout of 15000ms exceeded', 'ECONNABORTED', {
        headers: new AxiosHeaders(),
        baseURL: 'http://10.0.2.2:8080/api',
        url: '/bookings/active',
      });
      const normalized = normalizeApiError(err);
      setErrorPreview(`[${normalized.kind}] ${normalized.message}`);
      showToast(normalized.message, 'error');
      return;
    }

    const err = new AxiosError(
      'Request failed with status code 401',
      'ERR_BAD_REQUEST',
      { headers: new AxiosHeaders(), baseURL: env.apiBaseUrl, url: '/users/me' },
      undefined,
      {
        status: 401,
        statusText: 'Unauthorized',
        headers: {},
        config: { headers: new AxiosHeaders() },
        data: { status: 401, message: 'User is not authenticated' },
      },
    );
    const normalized = normalizeApiError(err);
    setErrorPreview(`[${normalized.kind} · HTTP ${normalized.status}] ${normalized.message}`);
    showToast(normalized.message, 'error');
  };

  return (
    <Dialog
      visible={visible}
      title="Chẩn đoán nền tảng (DEV)"
      description="Công cụ kiểm tra nội bộ Đợt 1 — không hiển thị trên bản phát hành."
      cancelLabel="Đóng"
      onClose={onClose}
    >
      <View style={styles.section}>
        <AppText variant="label">1. Cấu hình môi trường (công khai)</AppText>
        <Card padding="sm" style={styles.infoCard}>
          <AppText variant="mono">ENV: {env.appEnv}</AppText>
          <AppText variant="mono">API: {env.apiBaseUrl}</AppText>
          <AppText variant="mono">HEALTH: {env.healthCheckUrl}</AppText>
          <AppText variant="mono">WS: {env.wsUrl}</AppText>
          <AppText variant="mono">TIMEOUT: {env.apiTimeoutMs}ms</AppText>
          <AppText variant="mono">RENDER HOST: {env.isRenderHosted ? 'true' : 'false'}</AppText>
        </Card>
      </View>

      <Divider spacing={12} />

      <View style={styles.section}>
        <AppText variant="label">2. Kiểm tra Theme (Customer / Provider)</AppText>
        <View style={styles.row}>
          <Button
            title="Khách hàng"
            size="sm"
            variant={themeName === 'customer' ? 'primary' : 'secondary'}
            onPress={() => setThemeName('customer')}
          />
          <Button
            title="Đối tác thợ"
            size="sm"
            variant={themeName === 'provider' ? 'primary' : 'secondary'}
            onPress={() => setThemeName('provider')}
          />
        </View>
        <View style={styles.brandPreview}>
          <BrandLogo theme={themeName} subtitle={themeName === 'provider' ? 'ĐỐI TÁC THỢ' : 'KHÁCH HÀNG'} />
          <StatusBadge
            label={themeName === 'provider' ? 'Theme Thợ (#1976D2)' : 'Theme Khách (#E53935)'}
            tone="primary"
            dot
          />
        </View>
      </View>

      <Divider spacing={12} />

      <View style={styles.section}>
        <AppText variant="label">3. Kiểm tra Input & Error Normalization</AppText>
        <Input
          label="Ô nhập thử nghiệm"
          placeholder="Nhập nội dung kiểm tra..."
          value={sampleInput}
          onChangeText={setSampleInput}
          leftIcon={<Feather name="edit-3" size={16} color={theme.colors.subtext} />}
        />
        <View style={styles.row}>
          <Button
            title="Render Cold Start"
            size="sm"
            variant="secondary"
            onPress={() => runErrorNormalizationSample('render-timeout')}
          />
          <Button
            title="Local Timeout"
            size="sm"
            variant="secondary"
            onPress={() => runErrorNormalizationSample('local-timeout')}
          />
          <Button
            title="HTTP 401"
            size="sm"
            variant="danger"
            onPress={() => runErrorNormalizationSample('unauthorized')}
          />
        </View>
        {errorPreview ? (
          <ErrorState title="Kết quả chuẩn hóa lỗi" description={errorPreview} />
        ) : (
          <EmptyState
            title="Chưa chạy kịch bản lỗi"
            description="Chọn một nút ở trên để xác minh chuẩn hóa lỗi API."
          />
        )}
      </View>

      <Divider spacing={12} />

      <View style={styles.section}>
        <AppText variant="label">4. Kiểm tra Bảo vệ Route (Protected Guard)</AppText>
        <AppText variant="caption" tone="subtext">
          Chưa đăng nhập: truy cập route bảo vệ phải tự chuyển hướng sang Đăng nhập, không bypass.
        </AppText>
        <View style={styles.row}>
          <Button
            title="Thử vào /customer"
            size="sm"
            variant="secondary"
            onPress={() => {
              onClose();
              router.push('/customer');
            }}
          />
          <Button
            title="Thử vào /provider"
            size="sm"
            variant="secondary"
            onPress={() => {
              onClose();
              router.push('/provider');
            }}
          />
          <Button
            title="Trang 403"
            size="sm"
            variant="ghost"
            onPress={() => {
              onClose();
              router.push('/forbidden');
            }}
          />
        </View>
      </View>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: 10,
  },
  infoCard: {
    gap: 4,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  brandPreview: {
    gap: 8,
    paddingVertical: 6,
  },
});
