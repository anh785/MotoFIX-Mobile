import { Feather } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Pressable, StyleSheet, View } from 'react-native';
import { normalizeApiError } from '@/api/errorHandler';
import { Header, Screen } from '@/components/layout';
import {
  AppText,
  Avatar,
  Button,
  Card,
  Divider,
  ErrorState,
  Input,
  type InputRef,
  LoadingIndicator,
  useToast,
} from '@/components/ui';
import {
  useCurrentUserProfile,
  useUpdateUserProfile,
} from '@/features/auth/hooks/useCurrentUserProfile';
import {
  uploadMediaApi,
  validateAvatarAsset,
  type NativeUploadFile,
} from '@/features/media/api/mediaApi';
import { useAppTheme } from '@/theme';
import type { Gender } from '@/types/auth';
import { profileSchema, type ProfileFormValues } from '../schemas/profileSchema';

const GENDER_OPTIONS: { value: '' | Gender; label: string }[] = [
  { value: '', label: 'Chưa chọn' },
  { value: 'MALE', label: 'Nam' },
  { value: 'FEMALE', label: 'Nữ' },
  { value: 'OTHER', label: 'Khác' },
];

/**
 * Ported directly from MotoFIX-Frontend/src/features/profile/pages/ProfilePage.tsx
 * Uses native expo-image-picker and real POST /api/media + PUT /api/users/me.
 */
export function ProfileScreen() {
  const { theme } = useAppTheme();
  const { showToast } = useToast();
  const { data: profile, isLoading, isError, error, refetch } = useCurrentUserProfile();
  const updateProfileMutation = useUpdateUserProfile();

  const hydratedUserIdRef = useRef<string | null>(null);
  const [pendingAsset, setPendingAsset] = useState<NativeUploadFile | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const phoneRef = useRef<InputRef | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      fullName: '',
      phone: '',
      gender: '',
    },
  });

  useEffect(() => {
    if (!profile) return;
    if (hydratedUserIdRef.current !== profile.id || !isDirty) {
      hydratedUserIdRef.current = profile.id;
      reset({
        fullName: profile.fullName ?? '',
        phone: profile.phone ?? '',
        gender: profile.gender ?? '',
      });
    }
  }, [profile, isDirty, reset]);

  const handlePickAvatar = async () => {
    setFileError(null);
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setFileError('Vui lòng cấp quyền truy cập thư viện ảnh để chọn ảnh đại diện.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });

    if (result.canceled || !result.assets || result.assets.length === 0) {
      return;
    }

    const asset = result.assets[0];
    const candidate: NativeUploadFile = {
      uri: asset.uri,
      name: asset.fileName ?? `avatar_${Date.now()}.jpg`,
      type: asset.mimeType ?? 'image/jpeg',
      fileSize: asset.fileSize,
    };

    const validationMessage = validateAvatarAsset(candidate);
    if (validationMessage) {
      setFileError(validationMessage);
      return;
    }

    setPendingAsset(candidate);
  };

  const onSubmit = async (values: ProfileFormValues) => {
    if (saving || updateProfileMutation.isPending) return;
    setSaving(true);
    setServerError(null);
    setFileError(null);

    try {
      let nextAvatarUrl = profile?.avatarUrl ?? undefined;

      if (pendingAsset) {
        const uploaded = await uploadMediaApi([pendingAsset]);
        const firstImage = uploaded.find((item) => item.type === 'IMAGE' && item.url);
        if (!firstImage) {
          throw new Error('Không nhận được đường dẫn ảnh hợp lệ từ máy chủ.');
        }
        nextAvatarUrl = firstImage.url;
      }

      const updated = await updateProfileMutation.mutateAsync({
        fullName: values.fullName.trim(),
        phone: values.phone.trim(),
        gender: (values.gender || undefined) as Gender | undefined,
        ...(nextAvatarUrl ? { avatarUrl: nextAvatarUrl } : {}),
      });

      reset({
        fullName: updated.fullName ?? '',
        phone: updated.phone ?? '',
        gender: updated.gender ?? '',
      });
      setPendingAsset(null);
      showToast('Đã cập nhật thông tin cá nhân', 'success');
    } catch (err) {
      setServerError(normalizeApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  const isBusy = saving || updateProfileMutation.isPending;

  return (
    <Screen header={<Header title="Thông tin cá nhân" subtitle="Hồ sơ tài khoản" showBack />}>
      {isLoading ? (
        <Card padding="lg">
          <LoadingIndicator message="Đang tải thông tin cá nhân..." />
        </Card>
      ) : isError || !profile ? (
        <Card padding="lg">
          <ErrorState
            title="Không thể tải thông tin cá nhân"
            description={normalizeApiError(error).message}
            onRetry={() => {
              void refetch();
            }}
          />
        </Card>
      ) : (
        <Card padding="lg" style={styles.card}>
          <View style={styles.avatarSection}>
            <Avatar
              name={profile.fullName}
              src={pendingAsset?.uri ?? profile.avatarUrl}
              size="lg"
            />
            <View style={styles.avatarActions}>
              <AppText variant="h3">{profile.fullName}</AppText>
              <AppText variant="caption" tone="subtext">
                Hỗ trợ ảnh JPG, JPEG, PNG hoặc WebP, dung lượng tối đa 5 MB.
              </AppText>
              <View style={styles.avatarBtnRow}>
                <Button
                  title="Chọn ảnh đại diện"
                  variant="secondary"
                  size="sm"
                  disabled={isBusy}
                  leftIcon={<Feather name="camera" size={14} color={theme.colors.primaryDark} />}
                  onPress={() => {
                    void handlePickAvatar();
                  }}
                />
                {pendingAsset ? (
                  <Button
                    title="Hủy ảnh mới"
                    variant="ghost"
                    size="sm"
                    disabled={isBusy}
                    onPress={() => {
                      setPendingAsset(null);
                      setFileError(null);
                    }}
                  />
                ) : null}
              </View>
              {fileError ? (
                <AppText variant="caption" tone="error">
                  {fileError}
                </AppText>
              ) : null}
            </View>
          </View>

          <Divider />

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
                  label="Họ và tên"
                  required
                  returnKeyType="next"
                  submitBehavior="submit"
                  onSubmitEditing={() => phoneRef.current?.focus()}
                  editable={!isBusy}
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={errors.fullName?.message}
                />
              )}
            />

            <Controller
              control={control}
              name="phone"
              render={({ field: { onChange, onBlur, value } }) => (
                <Input
                  inputRef={phoneRef}
                  label="Số điện thoại"
                  required
                  keyboardType="phone-pad"
                  returnKeyType="done"
                  editable={!isBusy}
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={errors.phone?.message}
                />
              )}
            />

            <Input
              label="Email"
              value={profile.email}
              editable={false}
              hint="Email là định danh tài khoản và không thể thay đổi."
            />

            <Controller
              control={control}
              name="gender"
              render={({ field: { onChange, value } }) => (
                <View style={styles.genderField}>
                  <AppText variant="label">Giới tính</AppText>
                  <View style={styles.genderRow}>
                    {GENDER_OPTIONS.map((option) => {
                      const active = value === option.value;
                      return (
                        <Pressable
                          key={option.label}
                          disabled={isBusy}
                          onPress={() => onChange(option.value)}
                          accessibilityRole="radio"
                          accessibilityState={{ selected: active, disabled: isBusy }}
                          style={[
                            styles.genderChip,
                            {
                              borderRadius: theme.radii.default,
                              borderColor: active ? theme.colors.primary : theme.colors.border,
                              backgroundColor: active
                                ? theme.colors.primaryLight
                                : theme.colors.white,
                            },
                          ]}
                        >
                          <AppText
                            variant="caption"
                            weight={active ? theme.fontWeights.bold : theme.fontWeights.medium}
                            style={{
                              color: active ? theme.colors.primaryDark : theme.colors.text,
                            }}
                          >
                            {option.label}
                          </AppText>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              )}
            />

            <Button
              title={isBusy ? 'Đang lưu...' : 'Lưu thông tin'}
              size="lg"
              fullWidth
              loading={isBusy}
              leftIcon={<Feather name="check" size={16} color={theme.colors.white} />}
              onPress={() => {
                void handleSubmit(onSubmit)();
              }}
            />
          </View>
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 16,
  },
  avatarSection: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
  },
  avatarActions: {
    flex: 1,
    gap: 6,
  },
  avatarBtnRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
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
  genderField: {
    gap: 8,
  },
  genderRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  genderChip: {
    borderWidth: 1,
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
});
