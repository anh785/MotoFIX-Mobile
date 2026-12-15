import { Feather } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Pressable, StyleSheet, View } from 'react-native';
import { normalizeApiError } from '@/api/errorHandler';
import { Screen } from '@/components/layout';
import { AppText, BrandLogo, Button, Card, Divider, Input, useToast } from '@/components/ui';
import { forgotPasswordApi } from '@/features/auth/api/authApi';
import {
  forgotPasswordSchema,
  type ForgotPasswordFormValues,
} from '@/features/auth/schemas/forgotPasswordSchema';
import { useAppTheme } from '@/theme';

/**
 * Ported directly from MotoFIX-Frontend/src/features/auth/pages/ForgotPasswordPage.tsx
 */
export default function ForgotPasswordScreen() {
  const { theme } = useAppTheme();
  const { showToast } = useToast();
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string }>();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordFormValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: {
      email: typeof params.email === 'string' ? params.email : '',
    },
  });

  const onSubmit = async (values: ForgotPasswordFormValues) => {
    if (isSubmitting) return;
    setServerError(null);

    try {
      const normalizedEmail = values.email.trim().toLowerCase();
      await forgotPasswordApi({ email: normalizedEmail });
      showToast('Nếu email đủ điều kiện, MotoFix sẽ gửi mã OTP.', 'success');
      router.push({
        pathname: '/reset-password',
        params: { email: normalizedEmail },
      });
    } catch (error) {
      setServerError(normalizeApiError(error).message);
    }
  };

  return (
    <Screen contentContainerStyle={styles.screenContent}>
      <Card padding="lg" elevated style={styles.card}>
        <View style={styles.header}>
          <Link href="/login" asChild>
            <Pressable style={styles.backLink} hitSlop={8}>
              <Feather name="arrow-left" size={16} color={theme.colors.primary} />
              <AppText variant="bodyMedium" weight={theme.fontWeights.semibold} tone="primary">
                Quay lại đăng nhập
              </AppText>
            </Pressable>
          </Link>

          <BrandLogo size="large" theme="customer" subtitle="KHÔI PHỤC MẬT KHẨU" />
          <AppText variant="h1" style={styles.title}>
            Quên mật khẩu
          </AppText>
          <AppText variant="body" tone="subtext">
            Nhập email tài khoản của bạn để yêu cầu mã đặt lại mật khẩu.
          </AppText>
        </View>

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
                label="Email tài khoản"
                placeholder="name@example.com"
                required
                keyboardType="email-address"
                autoCapitalize="none"
                returnKeyType="done"
                onSubmitEditing={() => {
                  void handleSubmit(onSubmit)();
                }}
                editable={!isSubmitting}
                leftIcon={<Feather name="mail" size={17} color={theme.colors.subtext} />}
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.email?.message}
              />
            )}
          />

          <Button
            title={isSubmitting ? 'Đang gửi yêu cầu...' : 'Gửi yêu cầu đặt lại mật khẩu'}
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
            Đã có mã đặt lại mật khẩu?{' '}
          </AppText>
          <Link href="/reset-password" asChild>
            <Pressable hitSlop={8}>
              <AppText variant="body" weight={theme.fontWeights.bold} tone="primary">
                Nhập mã ngay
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
  alert: {
    borderWidth: 1,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  alertText: {
    flex: 1,
  },
  form: {
    gap: 16,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
});
