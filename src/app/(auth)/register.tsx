import { Feather } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Pressable, StyleSheet, View } from 'react-native';
import { normalizeApiError } from '@/api/errorHandler';
import { Screen } from '@/components/layout';
import { AppText, BrandLogo, Button, Card, Divider, Input, type InputRef, useToast } from '@/components/ui';
import { registerApi } from '@/features/auth/api/authApi';
import { registerSchema, type RegisterFormValues } from '@/features/auth/schemas/registerSchema';
import { useAppTheme } from '@/theme';

/**
 * Ported directly from MotoFIX-Frontend/src/features/auth/pages/RegisterPage.tsx
 */
export default function RegisterScreen() {
  const { theme } = useAppTheme();
  const { showToast } = useToast();
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const emailRef = useRef<InputRef | null>(null);
  const phoneRef = useRef<InputRef | null>(null);
  const passwordRef = useRef<InputRef | null>(null);
  const confirmPasswordRef = useRef<InputRef | null>(null);

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      fullName: '',
      email: '',
      phone: '',
      password: '',
      confirmPassword: '',
    },
  });

  const onSubmit = async (values: RegisterFormValues) => {
    if (isSubmitting) return;
    setServerError(null);

    try {
      const normalizedEmail = values.email.trim().toLowerCase();
      await registerApi({
        fullName: values.fullName.trim(),
        email: normalizedEmail,
        phone: values.phone.trim(),
        password: values.password,
      });

      showToast('Đăng ký tài khoản thành công. Vui lòng đăng nhập.', 'success');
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
          <Link href="/login" asChild>
            <Pressable style={styles.backLink} hitSlop={8}>
              <Feather name="arrow-left" size={16} color={theme.colors.primary} />
              <AppText variant="bodyMedium" weight={theme.fontWeights.semibold} tone="primary">
                Quay lại đăng nhập
              </AppText>
            </Pressable>
          </Link>

          <BrandLogo size="large" theme="customer" subtitle="CỨU HỘ XE MÁY LƯU ĐỘNG" />
          <AppText variant="h1" style={styles.title}>
            Đăng ký tài khoản
          </AppText>
          <AppText variant="body" tone="subtext">
            Tạo tài khoản khách hàng MotoFix để sử dụng dịch vụ cứu hộ xe máy.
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
            name="fullName"
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                testID="register-fullname-input"
                label="Họ và tên"
                placeholder="Nguyễn Văn A"
                required
                returnKeyType="next"
                submitBehavior="submit"
                onSubmitEditing={() => emailRef.current?.focus()}
                editable={!isSubmitting}
                leftIcon={<Feather name="user" size={17} color={theme.colors.subtext} />}
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.fullName?.message}
              />
            )}
          />

          <Controller
            control={control}
            name="email"
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                testID="register-email-input"
                inputRef={emailRef}
                label="Email"
                placeholder="name@example.com"
                required
                keyboardType="email-address"
                autoCapitalize="none"
                returnKeyType="next"
                submitBehavior="submit"
                onSubmitEditing={() => phoneRef.current?.focus()}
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
            name="phone"
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                testID="register-phone-input"
                inputRef={phoneRef}
                label="Số điện thoại"
                placeholder="0901234567"
                required
                keyboardType="phone-pad"
                returnKeyType="next"
                submitBehavior="submit"
                onSubmitEditing={() => passwordRef.current?.focus()}
                editable={!isSubmitting}
                leftIcon={<Feather name="phone" size={17} color={theme.colors.subtext} />}
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.phone?.message}
              />
            )}
          />

          <Controller
            control={control}
            name="password"
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                testID="register-password-input"
                inputRef={passwordRef}
                label="Mật khẩu"
                placeholder="Tối thiểu 8 ký tự"
                hint="Từ 8 đến 100 ký tự"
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
                error={errors.password?.message}
              />
            )}
          />

          <Controller
            control={control}
            name="confirmPassword"
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                testID="register-confirm-password-input"
                inputRef={confirmPasswordRef}
                label="Xác nhận mật khẩu"
                placeholder="Nhập lại mật khẩu"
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
            testID="register-submit-btn"
            title={isSubmitting ? 'Đang đăng ký...' : 'Đăng ký tài khoản'}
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
            Đã có tài khoản?{' '}
          </AppText>
          <Link href="/login" asChild>
            <Pressable hitSlop={8}>
              <AppText variant="body" weight={theme.fontWeights.bold} tone="primary">
                Đăng nhập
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
    gap: 14,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
});
