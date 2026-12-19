import { Feather } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Pressable, StyleSheet, View } from 'react-native';
import { normalizeApiError } from '@/api/errorHandler';
import { Screen } from '@/components/layout';
import {
  AppText,
  Avatar,
  BrandLogo,
  Button,
  Card,
  Divider,
  Input,
  type InputRef,
  useToast,
} from '@/components/ui';
import {
  googleLinkSchema,
  googleRegisterSchema,
  type GoogleLinkFormValues,
  type GoogleRegisterFormValues,
} from '@/features/auth/schemas/googleRegisterSchema';
import { loginSchema, type LoginFormValues } from '@/features/auth/schemas/loginSchema';
import { signInWithGoogleNative } from '@/features/auth/services/googleAuthService';
import {
  performGoogleCompleteRegistration,
  performGoogleLinkAccount,
  performGoogleLogin,
  performLogin,
} from '@/features/auth/services/sessionManager';
import { useAppTheme } from '@/theme';
import type { GoogleProfilePreview } from '@/types/auth';
import { getDefaultRouteForUser } from '@/utils/roles';

type GooglePendingStep =
  | { kind: 'NONE' }
  | { kind: 'REGISTER'; idToken: string; profile: GoogleProfilePreview }
  | { kind: 'LINK'; idToken: string; profile: GoogleProfilePreview; message: string };

/**
 * Ported directly from MotoFIX-Frontend/src/features/auth/pages/LoginPage.tsx
 */
export default function LoginScreen() {
  const { theme } = useAppTheme();
  const { showToast } = useToast();
  const router = useRouter();
  const params = useLocalSearchParams<{ registeredEmail?: string }>();
  const [serverError, setServerError] = useState<string | null>(null);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [pendingStep, setPendingStep] = useState<GooglePendingStep>({ kind: 'NONE' });
  const passwordRef = useRef<InputRef | null>(null);
  const googlePhoneRef = useRef<InputRef | null>(null);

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

  const googleRegisterForm = useForm<GoogleRegisterFormValues>({
    resolver: zodResolver(googleRegisterSchema),
    defaultValues: {
      fullName: '',
      phone: '',
    },
  });

  const googleLinkForm = useForm<GoogleLinkFormValues>({
    resolver: zodResolver(googleLinkSchema),
    defaultValues: {
      password: '',
    },
  });

  useEffect(() => {
    if (typeof params.registeredEmail === 'string' && params.registeredEmail.trim()) {
      setValue('email', params.registeredEmail.trim());
    }
  }, [params.registeredEmail, setValue]);

  const onSubmit = async (values: LoginFormValues) => {
    if (isSubmitting || googleLoading) return;
    setServerError(null);

    try {
      const result = await performLogin(values);
      showToast('Đăng nhập thành công', 'success');
      router.replace(getDefaultRouteForUser(result.user));
    } catch (error) {
      setServerError(normalizeApiError(error).message);
    }
  };

  const handleGoogleSignIn = async () => {
    if (isSubmitting || googleLoading) return;
    setServerError(null);
    setGoogleLoading(true);
    try {
      const { idToken } = await signInWithGoogleNative();
      const result = await performGoogleLogin(idToken);
      if (result.status === 'AUTHENTICATED' && result.user) {
        showToast('Đăng nhập thành công', 'success');
        router.replace(getDefaultRouteForUser(result.user));
        return;
      }
      if (result.status === 'REGISTRATION_REQUIRED' && result.googleProfile) {
        googleRegisterForm.reset({
          fullName: result.googleProfile.fullName ?? '',
          phone: '',
        });
        setPendingStep({
          kind: 'REGISTER',
          idToken,
          profile: result.googleProfile,
        });
        return;
      }
      if (result.status === 'LINK_REQUIRED' && result.googleProfile) {
        googleLinkForm.reset({ password: '' });
        setPendingStep({
          kind: 'LINK',
          idToken,
          profile: result.googleProfile,
          message:
            result.message ||
            'Email đã tồn tại trong hệ thống. Vui lòng nhập mật khẩu hiện tại để liên kết tài khoản Google.',
        });
      }
    } catch (error) {
      if (error instanceof Error && error.message === 'GOOGLE_CANCELLED') {
        return;
      }
      setServerError(
        error instanceof Error && !('status' in error)
          ? error.message
          : normalizeApiError(error).message,
      );
    } finally {
      setGoogleLoading(false);
    }
  };

  const onCompleteGoogleRegister = async (values: GoogleRegisterFormValues) => {
    if (pendingStep.kind !== 'REGISTER') return;
    setServerError(null);
    try {
      const result = await performGoogleCompleteRegistration({
        idToken: pendingStep.idToken,
        fullName: values.fullName.trim(),
        phone: values.phone.trim(),
        avatarUrl: pendingStep.profile.avatarUrl,
      });
      showToast('Đăng nhập thành công', 'success');
      router.replace(getDefaultRouteForUser(result.user));
    } catch (error) {
      setServerError(normalizeApiError(error).message);
    }
  };

  const onConfirmGoogleLink = async (values: GoogleLinkFormValues) => {
    if (pendingStep.kind !== 'LINK') return;
    setServerError(null);
    try {
      const result = await performGoogleLinkAccount({
        idToken: pendingStep.idToken,
        password: values.password,
      });
      showToast('Liên kết tài khoản Google thành công', 'success');
      router.replace(getDefaultRouteForUser(result.user));
    } catch (error) {
      setServerError(normalizeApiError(error).message);
    }
  };

  if (pendingStep.kind === 'REGISTER') {
    const busy = googleRegisterForm.formState.isSubmitting;
    return (
      <Screen contentContainerStyle={styles.screenContent}>
        <Card padding="lg" elevated style={styles.card}>
          <View style={styles.header}>
            <Pressable
              style={styles.backLink}
              hitSlop={8}
              onPress={() => {
                setServerError(null);
                setPendingStep({ kind: 'NONE' });
              }}
            >
              <Feather name="arrow-left" size={16} color={theme.colors.primary} />
              <AppText variant="bodyMedium" weight={theme.fontWeights.semibold} tone="primary">
                Quay lại đăng nhập
              </AppText>
            </Pressable>
            <BrandLogo size="large" theme="customer" subtitle="CỨU HỘ XE MÁY LƯU ĐỘNG" />
            <AppText variant="h1" style={styles.title}>
              Hoàn tất đăng ký Google
            </AppText>
            <AppText variant="body" tone="subtext">
              Kiểm tra thông tin từ Google và nhập số điện thoại liên hệ cứu hộ.
            </AppText>
          </View>

          <View
            style={[
              styles.googleProfileBox,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.borderSubtle,
                borderRadius: theme.radii.default,
              },
            ]}
          >
            <Avatar
              name={pendingStep.profile.fullName || pendingStep.profile.email}
              src={pendingStep.profile.avatarUrl}
              size="md"
            />
            <View style={styles.googleProfileMeta}>
              <AppText variant="bodyMedium" weight={theme.fontWeights.bold} numberOfLines={1}>
                {pendingStep.profile.fullName || 'Tài khoản Google'}
              </AppText>
              <AppText variant="caption" tone="subtext" numberOfLines={1}>
                {pendingStep.profile.email}
              </AppText>
            </View>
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
            <Input
              label="Email Google"
              value={pendingStep.profile.email}
              editable={false}
              leftIcon={<Feather name="mail" size={17} color={theme.colors.subtext} />}
            />

            <Controller
              control={googleRegisterForm.control}
              name="fullName"
              render={({ field: { onChange, onBlur, value } }) => (
                <Input
                  testID="google-register-fullname-input"
                  label="Họ và tên"
                  placeholder="Nguyễn Văn A"
                  required
                  returnKeyType="next"
                  submitBehavior="submit"
                  onSubmitEditing={() => googlePhoneRef.current?.focus()}
                  editable={!busy}
                  leftIcon={<Feather name="user" size={17} color={theme.colors.subtext} />}
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={googleRegisterForm.formState.errors.fullName?.message}
                />
              )}
            />

            <Controller
              control={googleRegisterForm.control}
              name="phone"
              render={({ field: { onChange, onBlur, value } }) => (
                <Input
                  testID="google-register-phone-input"
                  inputRef={googlePhoneRef}
                  label="Số điện thoại"
                  placeholder="0901234567"
                  required
                  keyboardType="phone-pad"
                  returnKeyType="done"
                  onSubmitEditing={() => {
                    void googleRegisterForm.handleSubmit(onCompleteGoogleRegister)();
                  }}
                  editable={!busy}
                  leftIcon={<Feather name="phone" size={17} color={theme.colors.subtext} />}
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={googleRegisterForm.formState.errors.phone?.message}
                />
              )}
            />

            <Button
              testID="google-register-submit-btn"
              title={busy ? 'Đang tạo tài khoản...' : 'Hoàn tất đăng ký'}
              size="lg"
              fullWidth
              loading={busy}
              onPress={() => {
                void googleRegisterForm.handleSubmit(onCompleteGoogleRegister)();
              }}
            />
          </View>
        </Card>
      </Screen>
    );
  }

  if (pendingStep.kind === 'LINK') {
    const busy = googleLinkForm.formState.isSubmitting;
    return (
      <Screen contentContainerStyle={styles.screenContent}>
        <Card padding="lg" elevated style={styles.card}>
          <View style={styles.header}>
            <Pressable
              style={styles.backLink}
              hitSlop={8}
              onPress={() => {
                setServerError(null);
                setPendingStep({ kind: 'NONE' });
              }}
            >
              <Feather name="arrow-left" size={16} color={theme.colors.primary} />
              <AppText variant="bodyMedium" weight={theme.fontWeights.semibold} tone="primary">
                Quay lại đăng nhập
              </AppText>
            </Pressable>
            <BrandLogo size="large" theme="customer" subtitle="CỨU HỘ XE MÁY LƯU ĐỘNG" />
            <AppText variant="h1" style={styles.title}>
              Liên kết tài khoản Google
            </AppText>
            <AppText variant="body" tone="subtext">
              Xác thực mật khẩu tài khoản MotoFix hiện tại để liên kết với Google.
            </AppText>
          </View>

          <View
            style={[
              styles.alert,
              {
                backgroundColor: theme.colors.infoLight,
                borderColor: theme.colors.infoBorder,
                borderRadius: theme.radii.default,
              },
            ]}
          >
            <Feather name="info" size={18} color={theme.colors.info} />
            <AppText variant="body" style={[styles.alertText, { color: theme.colors.info }]}>
              {pendingStep.message}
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
            <Input
              label="Email"
              value={pendingStep.profile.email}
              editable={false}
              leftIcon={<Feather name="mail" size={17} color={theme.colors.subtext} />}
            />

            <Controller
              control={googleLinkForm.control}
              name="password"
              render={({ field: { onChange, onBlur, value } }) => (
                <Input
                  testID="google-link-password-input"
                  label="Mật khẩu hiện tại"
                  placeholder="Nhập mật khẩu MotoFix hiện tại"
                  required
                  isPassword
                  returnKeyType="done"
                  onSubmitEditing={() => {
                    void googleLinkForm.handleSubmit(onConfirmGoogleLink)();
                  }}
                  editable={!busy}
                  leftIcon={<Feather name="lock" size={17} color={theme.colors.subtext} />}
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={googleLinkForm.formState.errors.password?.message}
                />
              )}
            />

            <Button
              testID="google-link-submit-btn"
              title={busy ? 'Đang xác thực...' : 'Xác nhận liên kết & Đăng nhập'}
              size="lg"
              fullWidth
              loading={busy}
              onPress={() => {
                void googleLinkForm.handleSubmit(onConfirmGoogleLink)();
              }}
            />
          </View>
        </Card>
      </Screen>
    );
  }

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
                testID="login-email-input"
                label="Email"
                placeholder="name@example.com"
                required
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="email"
                returnKeyType="next"
                submitBehavior="submit"
                onSubmitEditing={() => passwordRef.current?.focus()}
                editable={!isSubmitting && !googleLoading}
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
                testID="login-password-input"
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
                editable={!isSubmitting && !googleLoading}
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
            testID="login-submit-btn"
            title={isSubmitting ? 'Đang đăng nhập...' : 'Đăng nhập'}
            size="lg"
            fullWidth
            loading={isSubmitting}
            disabled={googleLoading}
            onPress={() => {
              void handleSubmit(onSubmit)();
            }}
          />
        </View>

        <View style={styles.orRow}>
          <View style={[styles.orLine, { backgroundColor: theme.colors.borderSubtle }]} />
          <AppText variant="caption" tone="subtext" weight={theme.fontWeights.semibold}>
            Hoặc
          </AppText>
          <View style={[styles.orLine, { backgroundColor: theme.colors.borderSubtle }]} />
        </View>

        <Button
          testID="login-google-btn"
          title={googleLoading ? 'Đang xác thực Google...' : 'Tiếp tục với Google'}
          variant="secondary"
          size="lg"
          fullWidth
          loading={googleLoading}
          disabled={isSubmitting}
          leftIcon={<Feather name="globe" size={18} color={theme.colors.text} />}
          onPress={() => {
            void handleGoogleSignIn();
          }}
        />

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
  rowLinks: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  orRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  orLine: {
    flex: 1,
    height: 1,
  },
  googleProfileBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderWidth: 1,
  },
  googleProfileMeta: {
    flex: 1,
    gap: 2,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
});
