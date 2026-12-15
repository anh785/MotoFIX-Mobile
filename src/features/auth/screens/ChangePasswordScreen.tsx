import { Feather } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';
import { normalizeApiError } from '@/api/errorHandler';
import { Header, Screen } from '@/components/layout';
import { AppText, Button, Card, Input, type InputRef, useToast } from '@/components/ui';
import { useAppTheme } from '@/theme';
import {
  changePasswordSchema,
  type ChangePasswordFormValues,
} from '../schemas/changePasswordSchema';
import { performChangePassword } from '../services/sessionManager';

/**
 * Ported directly from MotoFIX-Frontend/src/features/auth/pages/ChangePasswordPage.tsx
 */
export function ChangePasswordScreen() {
  const { theme } = useAppTheme();
  const { showToast } = useToast();
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const newPasswordRef = useRef<InputRef | null>(null);
  const confirmPasswordRef = useRef<InputRef | null>(null);

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordFormValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: {
      currentPassword: '',
      newPassword: '',
      confirmPassword: '',
    },
  });

  const onSubmit = async (values: ChangePasswordFormValues) => {
    if (isSubmitting) return;
    setServerError(null);

    try {
      await performChangePassword(values);
      showToast('Đổi mật khẩu thành công. Vui lòng đăng nhập lại bằng mật khẩu mới.', 'success');
      router.replace('/login');
    } catch (error) {
      setServerError(normalizeApiError(error).message);
    }
  };

  return (
    <Screen header={<Header title="Đổi mật khẩu" subtitle="Bảo mật tài khoản" showBack />}>
      <Card padding="lg" style={styles.card}>
        <View style={styles.head}>
          <AppText variant="h2">Đổi mật khẩu</AppText>
          <AppText variant="body" tone="subtext">
            Sau khi đổi mật khẩu thành công, toàn bộ phiên đăng nhập hiện tại sẽ được đăng xuất để
            bảo mật tài khoản.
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
            name="currentPassword"
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                label="Mật khẩu hiện tại"
                placeholder="Nhập mật khẩu hiện tại"
                required
                isPassword
                returnKeyType="next"
                submitBehavior="submit"
                onSubmitEditing={() => newPasswordRef.current?.focus()}
                editable={!isSubmitting}
                leftIcon={<Feather name="lock" size={17} color={theme.colors.subtext} />}
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.currentPassword?.message}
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
                placeholder="Tối thiểu 6 ký tự"
                hint="Từ 6 đến 100 ký tự, không trùng với mật khẩu hiện tại"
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
            title={isSubmitting ? 'Đang cập nhật...' : 'Cập nhật mật khẩu'}
            size="lg"
            fullWidth
            loading={isSubmitting}
            onPress={() => {
              void handleSubmit(onSubmit)();
            }}
          />
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 16,
  },
  head: {
    gap: 6,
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
});
