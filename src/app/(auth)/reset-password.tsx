import { Feather } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Pressable, StyleSheet, View } from 'react-native';
import { normalizeApiError } from '@/api/errorHandler';
import { Screen } from '@/components/layout';
import { AppText, BrandLogo, Button, Card, Divider, Input, type InputRef, useToast } from '@/components/ui';
import { resetPasswordWithTokenApi } from '@/features/auth/api/authApi';
import {
  resetPasswordWithTokenSchema,
  type ResetPasswordWithTokenFormValues,
} from '@/features/auth/schemas/resetPasswordWithTokenSchema';
import { useAppTheme } from '@/theme';

/**
 * Ported directly from MotoFIX-Frontend/src/features/auth/pages/ResetPasswordPage.tsx
 */
export default function ResetPasswordScreen() {
  const { theme } = useAppTheme();
  const { showToast } = useToast();
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string; token?: string }>();
  const initialEmail = typeof params.email === 'string' ? params.email : '';
  const initialToken = typeof params.token === 'string' ? params.token : '';
  const [serverError, setServerError] = useState<string | null>(null);
  const tokenRef = useRef<InputRef | null>(null);
  const newPasswordRef = useRef<InputRef | null>(null);
  const confirmPasswordRef = useRef<InputRef | null>(null);

  const {
    control,
    getValues,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordWithTokenFormValues>({
    resolver: zodResolver(resetPasswordWithTokenSchema),
    defaultValues: {
      email: initialEmail,
      token: initialToken,
      newPassword: '',
      confirmPassword: '',
    },
  });

  const onSubmit = async (values: ResetPasswordWithTokenFormValues) => {
    if (isSubmitting) return;
    setServerError(null);

    try {
      const normalizedEmail = values.email.trim().toLowerCase();
      await resetPasswordWithTokenApi({
        email: normalizedEmail,
        token: values.token.trim(),
        newPassword: values.newPassword,
        confirmPassword: values.confirmPassword,
      });

      showToast('Đặt lại mật khẩu thành công. Tất cả phiên cũ đã được đăng xuất.', 'success');
      router.replace({
        pathname: '/login',
        params: { registeredEmail: normalizedEmail },
      });
    } catch (error) {
      setServerError(normalizeApiError(error).message);
    }
  };

  return (
    <Screen contentContainerStyle={styles.screenContent}>
      <Card padding="lg" elevated style={styles.card}>
        <View style={styles.header}>
          <Pressable
            onPress={() =>
              router.push({ pathname: '/forgot-password', params: { email: getValues('email') } })
            }
            style={styles.backLink}
            hitSlop={8}
          >
            <Feather name="arrow-left" size={16} color={theme.colors.primary} />
            <AppText variant="bodyMedium" weight={theme.fontWeights.semibold} tone="primary">
              Yêu cầu gửi lại mã
            </AppText>
          </Pressable>

          <BrandLogo size="large" theme="customer" subtitle="ĐẶT LẠI MẬT KHẨU" />
          <AppText variant="h1" style={styles.title}>
            Đặt lại mật khẩu mới
          </AppText>
          <AppText variant="body" tone="subtext">
            Nhập mã OTP và mật khẩu mới. Sau 5 lần nhập sai, hãy yêu cầu mã mới.
          </AppText>
        </View>

        {initialEmail ? (
          <View
            style={[
              styles.infoBanner,
              {
                backgroundColor: theme.colors.infoLight,
                borderColor: theme.colors.infoBorder,
                borderRadius: theme.radii.default,
              },
            ]}
          >
            <Feather name="info" size={18} color={theme.colors.info} />
            <AppText variant="caption" tone="info" style={styles.alertText}>
              Nếu email {initialEmail} đủ điều kiện, bạn sẽ nhận được mã OTP có hiệu lực trong 15
              phút. Hãy kiểm tra thư rác và chờ ít nhất 60 giây trước khi yêu cầu gửi lại.
            </AppText>
          </View>
        ) : null}

        {serverError ? (
          <View
            accessibilityRole="alert"
            style={[
              styles.alert,
              {
                backgroundColor: theme.colors.errorLight,
                borderColor: theme.colors.errorBorder,
                borderRadius: theme.radii.default,
              },
            ]}
          >
            <Feather name="alert-circle" size={18} color={theme.colors.error} />
            <AppText variant="body" tone="error" style={styles.alertText}>
              {serverError}
            </AppText>
          </View>
        ) : null}

        <View style={styles.form}>
          <Controller
            control={control}
            name="email"
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                label="Email"
                placeholder="name@example.com"
                required
                keyboardType="email-address"
                autoCapitalize="none"
                returnKeyType="next"
                submitBehavior="submit"
                onSubmitEditing={() => tokenRef.current?.focus()}
                editable={!isSubmitting}
                leftIcon={<Feather name="mail" size={17} color={theme.colors.subtext} />}
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.email?.message}
              />
            )}
          />

          <Controller
            control={control}
            name="token"
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                inputRef={tokenRef}
                label="Mã đặt lại mật khẩu"
                placeholder="Nhập mã OTP gồm 6 chữ số"
                required
                keyboardType="number-pad"
                maxLength={6}
                returnKeyType="next"
                submitBehavior="submit"
                onSubmitEditing={() => newPasswordRef.current?.focus()}
                editable={!isSubmitting}
                leftIcon={<Feather name="key" size={17} color={theme.colors.subtext} />}
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.token?.message}
              />
            )}
          />

          <Controller
            control={control}
            name="newPassword"
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                inputRef={newPasswordRef}
                label="Mật khẩu mới"
                placeholder="Tối thiểu 8 ký tự"
                hint="Từ 8 đến 100 ký tự, không trùng mật khẩu hiện tại"
                required
                isPassword
                returnKeyType="next"
                submitBehavior="submit"
                onSubmitEditing={() => confirmPasswordRef.current?.focus()}
                editable={!isSubmitting}
                leftIcon={<Feather name="lock" size={17} color={theme.colors.subtext} />}
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.newPassword?.message}
              />
            )}
          />

          <Controller
            control={control}
            name="confirmPassword"
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                inputRef={confirmPasswordRef}
                label="Xác nhận mật khẩu mới"
                placeholder="Nhập lại mật khẩu mới"
                required
                isPassword
                returnKeyType="done"
                onSubmitEditing={() => {
                  void handleSubmit(onSubmit)();
                }}
                editable={!isSubmitting}
                leftIcon={<Feather name="lock" size={17} color={theme.colors.subtext} />}
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.confirmPassword?.message}
              />
            )}
          />

          <Button
            title={isSubmitting ? 'Đang đặt lại mật khẩu...' : 'Xác nhận đặt lại mật khẩu'}
            size="lg"
            fullWidth
            loading={isSubmitting}
            onPress={() => {
              void handleSubmit(onSubmit)();
            }}
          />
        </View>

        <Divider spacing={4} />

        <View style={styles.footerRow}>
          <AppText variant="body" tone="subtext">
            Nhớ mật khẩu rồi?{' '}
          </AppText>
          <Link href="/login" asChild>
            <Pressable hitSlop={8}>
              <AppText variant="body" weight={theme.fontWeights.bold} tone="primary">
                Quay lại đăng nhập
              </AppText>
            </Pressable>
          </Link>
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screenContent: {
    justifyContent: 'center',
    paddingVertical: 20,
  },
  card: {
    gap: 16,
  },
  header: {
    gap: 8,
  },
  backLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
    alignSelf: 'flex-start',
  },
  title: {
    marginTop: 4,
  },
  infoBanner: {
    borderWidth: 1,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  alert: {
    borderWidth: 1,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  alertText: {
    flex: 1,
    lineHeight: 19,
  },
  form: {
    gap: 14,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
});
