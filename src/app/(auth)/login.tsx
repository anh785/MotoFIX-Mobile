import { Feather } from '@expo/vector-icons';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Header, Screen } from '@/components/layout';
import { AppText, BrandLogo, Button, Card, Input, StatusBadge, useToast } from '@/components/ui';
import { useAppTheme } from '@/theme';

/**
 * Guest Auth entry foundation matching MotoFIX-Frontend LoginPage styling.
 * Full authentication, SecureStore refresh flow, and registration/reset screens
 * are scoped to Phase 02 — no mock login or authentication bypass is allowed.
 */
export default function LoginFoundationScreen() {
  const { theme } = useAppTheme();
  const { showToast } = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const handlePhaseTwoNotice = () => {
    showToast(
      'Chức năng đăng nhập & quản lý phiên sẽ được tích hợp hoàn chỉnh ở Đợt 2.',
      'info',
    );
  };

  return (
    <Screen header={<Header title="Đăng nhập" subtitle="Tài khoản MotoFix" showBack />}>
      <View style={styles.wrap}>
        <Card padding="lg" elevated style={styles.card}>
          <View style={styles.header}>
            <BrandLogo size="large" theme="customer" subtitle="CỨU HỘ XE MÁY LƯU ĐỘNG" />
            <AppText variant="h1" style={styles.title}>
              Đăng nhập tài khoản
            </AppText>
            <AppText variant="body" tone="subtext">
              Đăng nhập bằng tài khoản MotoFix của bạn để tiếp tục.
            </AppText>
          </View>

          <View
            style={[
              styles.noticeBox,
              {
                backgroundColor: theme.colors.infoLight,
                borderColor: theme.colors.infoBorder,
                borderRadius: theme.radii.default,
              },
            ]}
          >
            <Feather name="info" size={18} color={theme.colors.info} />
            <View style={styles.noticeText}>
              <StatusBadge label="Phạm vi Đợt 2" tone="info" />
              <AppText variant="caption" tone="info" style={styles.noticeBody}>
                Giao diện và cấu trúc điều hướng xác thực đã sẵn sàng. Luồng đăng nhập JWT +
                SecureStore sẽ được kết nối ở Đợt 2 (không giả lập đăng nhập).
              </AppText>
            </View>
          </View>

          <View style={styles.form}>
            <Input
              label="Email"
              required
              value={email}
              onChangeText={setEmail}
              placeholder="name@example.com"
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              leftIcon={<Feather name="mail" size={17} color={theme.colors.subtext} />}
            />

            <Input
              label="Mật khẩu"
              required
              isPassword
              value={password}
              onChangeText={setPassword}
              placeholder="Nhập mật khẩu"
              autoComplete="password"
              leftIcon={<Feather name="lock" size={17} color={theme.colors.subtext} />}
            />

            <Button
              title="Đăng nhập (Mở ở Đợt 2)"
              size="lg"
              fullWidth
              onPress={handlePhaseTwoNotice}
            />
          </View>
        </Card>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    justifyContent: 'center',
    paddingVertical: 12,
  },
  card: {
    gap: 18,
  },
  header: {
    gap: 8,
  },
  title: {
    marginTop: 6,
  },
  noticeBox: {
    borderWidth: 1,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  noticeText: {
    flex: 1,
    gap: 6,
  },
  noticeBody: {
    lineHeight: 18,
  },
  form: {
    gap: 16,
  },
});
