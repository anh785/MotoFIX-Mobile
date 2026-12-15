import { Feather } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Pressable, StyleSheet, View } from 'react-native';
import { normalizeApiError } from '@/api/errorHandler';
import { Screen } from '@/components/layout';
import { AppText, BrandLogo, Button, Card, Divider, Input, type InputRef, useToast } from '@/components/ui';
import { loginSchema, type LoginFormValues } from '@/features/auth/schemas/loginSchema';
import { performLogin } from '@/features/auth/services/sessionManager';
import { useAppTheme } from '@/theme';
import { getDefaultRouteForUser } from '@/utils/roles';

/**
 * Ported directly from MotoFIX-Frontend/src/features/auth/pages/LoginPage.tsx
 */
export default function LoginScreen() {
  const { theme } = useAppTheme();
  const { showToast } = useToast();
  const router = useRouter();
  const params = useLocalSearchParams<{ registeredEmail?: string }>();
  const [serverError, setServerError] = useState<string | null>(null);
  const passwordRef = useRef<InputRef | null>(null);

  const {
    control,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: typeof params.registeredEmail === 'string' ? params.registeredEmail : '',
      password: '',
    },
  });

  useEffect(() => {
    if (typeof params.registeredEmail === 'string' && params.registeredEmail.trim()) {
      setValue('email', params.registeredEmail.trim());
    }
  }, [params.registeredEmail, setValue]);

  const onSubmit = async (values: LoginFormValues) => {
    if (isSubmitting) return;
    setServerError(null);

    try {
      const result = await performLogin(values);
      showToast('Đăng nhập thành công', 'success');
      router.replace(getDefaultRouteForUser(result.user));
    } catch (error) {
      setServerError(normalizeApiError(error).message);
    }
  };

  return (
    <Screen contentContainerStyle={styles.screenContent}>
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
                autoComplete="email"
                returnKeyType="next"
                submitBehavior="submit"
                onSubmitEditing={() => passwordRef.current?.focus()}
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
            name="password"
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                inputRef={passwordRef}
                label="Mật khẩu"
                placeholder="Nhập mật khẩu"
                required
                isPassword
                autoComplete="password"
                returnKeyType="done"
                onSubmitEditing={() => {
                  void handleSubmit(onSubmit)();
                }}
                editable={!isSubmitting}
                leftIcon={<Feather name="lock" size={17} color={theme.colors.subtext} />}
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.password?.message}
              />
            )}
          />

          <View style={styles.rowLinks}>
            <Link href="/forgot-password" asChild>
              <Pressable hitSlop={8}>
                <AppText variant="bodyMedium" weight={theme.fontWeights.semibold} tone="primary">
                  Quên mật khẩu?
                </AppText>
              </Pressable>
            </Link>
          </View>

          <Button
            title={isSubmitting ? 'Đang đăng nhập...' : 'Đăng nhập'}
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
            Chưa có tài khoản MotoFix?{' '}
          </AppText>
          <Link href="/register" asChild>
            <Pressable hitSlop={8}>
              <AppText variant="body" weight={theme.fontWeights.bold} tone="primary">
                Đăng ký ngay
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
  rowLinks: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
});
