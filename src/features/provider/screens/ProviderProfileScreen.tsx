import { Feather } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useRef, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { Image, Linking, Modal, Pressable, StyleSheet, View } from 'react-native';
import { normalizeApiError } from '@/api/errorHandler';
import { Header, Screen } from '@/components/layout';
import { MotoFixMap, type MapCoordinate } from '@/components/map/MotoFixMap';
import {
  AppText,
  Button,
  Card,
  Dialog,
  ErrorState,
  Input,
  type InputRef,
  LoadingIndicator,
  StatusBadge,
  useToast,
} from '@/components/ui';
import { useActiveBooking } from '@/features/bookings/hooks/useActiveBooking';
import {
  getProviderDocumentSignedUrlApi,
  uploadProviderDocumentApi,
  validateProviderDocumentAsset,
} from '@/features/media/api/mediaApi';
import { getCurrentDeviceLocation } from '@/services/deviceLocation';
import { forwardGeocode, reverseGeocode, type GeocodingResult } from '@/services/mapboxGeocoding';
import { useAppTheme } from '@/theme';
import type { ProviderApprovalStatus } from '@/types/provider';
import { isValidCoordinate } from '@/utils/safeUrl';
import {
  isNonTerminalActiveBooking,
  useProviderProfile,
  useRegisterProviderProfileMutation,
  useUpdateProviderProfileMutation,
} from '../hooks/useProviderData';
import {
  providerProfileSchema,
  type ProviderProfileFormValues,
} from '../schemas/providerProfileSchema';

const APPROVAL_META: Record<
  ProviderApprovalStatus,
  { label: string; tone: 'warning' | 'success' | 'danger' }
> = {
  PENDING: { label: 'Đang chờ duyệt', tone: 'warning' },
  APPROVED: { label: 'Đã phê duyệt', tone: 'success' },
  REJECTED: { label: 'Bị từ chối', tone: 'danger' },
};

export function ProviderProfileScreen() {
  const { theme, themeName } = useAppTheme();
  const { showToast } = useToast();

  const profileQuery = useProviderProfile();
  const activeBookingQuery = useActiveBooking();
  const registerMutation = useRegisterProviderProfileMutation();
  const updateMutation = useUpdateProviderProfileMutation();

  const profile = profileQuery.data;
  const isExisting = Boolean(profile);
  const hasActiveJob = isNonTerminalActiveBooking(activeBookingQuery.data);
  const blockedByActiveOrJob = Boolean(profile?.isActive) || hasActiveJob;
  const radiusRef = useRef<InputRef | null>(null);
  const addressRef = useRef<InputRef | null>(null);

  const {
    control,
    handleSubmit,
    setValue,
    reset,
    formState: { errors },
  } = useForm<ProviderProfileFormValues>({
    resolver: zodResolver(providerProfileSchema),
    defaultValues: {
      businessName: '',
      address: '',
      serviceRadiusKm: 5,
    },
  });

  const watchedAddress = useWatch({ control, name: 'address' });
  const watchedRadius = useWatch({ control, name: 'serviceRadiusKm' });

  const [baseCoord, setBaseCoord] = useState<MapCoordinate | null>(null);
  const [idDocumentUrl, setIdDocumentUrl] = useState<string | null>(null);
  const [businessLicenseUrl, setBusinessLicenseUrl] = useState<string | null>(null);
  const [idDocPreviewUri, setIdDocPreviewUri] = useState<string | null>(null);
  const [licensePreviewUri, setLicensePreviewUri] = useState<string | null>(null);
  const [uploadingDoc, setUploadingDoc] = useState<'id-document' | 'business-license' | null>(null);
  const [previewModalUri, setPreviewModalUri] = useState<string | null>(null);

  const [suggestions, setSuggestions] = useState<GeocodingResult[]>([]);
  const [searchingAddress, setSearchingAddress] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<{ message: string; openSettings?: boolean } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmUpdateOpen, setConfirmUpdateOpen] = useState(false);
  const [pendingValues, setPendingValues] = useState<ProviderProfileFormValues | null>(null);

  const hydratedRef = useRef(false);
  const gpsAbortRef = useRef<AbortController | null>(null);

  const effectiveBaseCoord =
    baseCoord ??
    (profile && isValidCoordinate(profile.baseLat, profile.baseLng)
      ? { latitude: profile.baseLat!, longitude: profile.baseLng! }
      : null);
  const effectiveIdDocumentUrl = idDocumentUrl ?? profile?.idDocumentUrl ?? '';
  const effectiveBusinessLicenseUrl = businessLicenseUrl ?? profile?.businessLicenseUrl ?? '';

  useEffect(() => {
    if (!profile || hydratedRef.current) return;
    hydratedRef.current = true;
    reset({
      businessName: profile.businessName || '',
      address: profile.address || '',
      serviceRadiusKm: profile.serviceRadiusKm ?? 5,
    });
  }, [profile, reset]);

  useEffect(() => {
    return () => {
      gpsAbortRef.current?.abort();
    };
  }, []);

  const handleSearchAddress = async () => {
    const query = watchedAddress.trim();
    if (query.length < 3) {
      setSuggestions([]);
      return;
    }
    setSearchingAddress(true);
    try {
      const res = await forwardGeocode(query);
      setSuggestions(res);
    } catch (err) {
      showToast(normalizeApiError(err).message || 'Không thể tìm địa chỉ.', 'error');
    } finally {
      setSearchingAddress(false);
    }
  };

  const handleSelectSuggestion = (item: GeocodingResult) => {
    setSuggestions([]);
    setValue('address', item.address || item.placeName, { shouldValidate: true });
    setBaseCoord({ latitude: item.latitude, longitude: item.longitude });
  };

  const handleMapSelect = async (coord: MapCoordinate) => {
    setBaseCoord(coord);
    setSuggestions([]);
    try {
      const geo = await reverseGeocode(coord.latitude, coord.longitude);
      if (geo?.address) {
        setValue('address', geo.address, { shouldValidate: true });
      }
    } catch {
      // Keep coordinates even if reverse geocode fails
    }
  };

  const handleUseGps = async () => {
    gpsAbortRef.current?.abort();
    const controller = new AbortController();
    gpsAbortRef.current = controller;
    setGpsLoading(true);
    setGpsError(null);
    try {
      const loc = await getCurrentDeviceLocation({ signal: controller.signal });
      setGpsLoading(false);

      if (!loc.ok) {
        if (loc.code === 'CANCELLED') return;
        setGpsError({
          message: loc.message,
          openSettings: loc.code === 'PERMISSION_DENIED' && !loc.canAskAgain,
        });
        return;
      }

      const coord = {
        latitude: Number(loc.latitude.toFixed(6)),
        longitude: Number(loc.longitude.toFixed(6)),
      };
      setBaseCoord(coord);

      void reverseGeocode(coord.latitude, coord.longitude)
        .then((geo) => {
          if (geo?.address) setValue('address', geo.address, { shouldValidate: true });
        })
        .catch(() => {});
    } catch (err) {
      setGpsLoading(false);
      setGpsError({ message: normalizeApiError(err).message });
    }
  };

  const handlePickDocument = async (docType: 'id-document' | 'business-license') => {
    if (uploadingDoc) return;
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      showToast('Cần cấp quyền thư viện ảnh để tải lên tài liệu xác minh.', 'error');
      return;
    }

    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.85,
      allowsMultipleSelection: false,
    });

    if (picked.canceled || !picked.assets[0]) return;
    const asset = picked.assets[0];
    const nativeFile = {
      uri: asset.uri,
      name: asset.fileName || `${docType}_${Date.now()}.jpg`,
      type: asset.mimeType || 'image/jpeg',
      fileSize: asset.fileSize ?? null,
    };

    const validationError = validateProviderDocumentAsset(nativeFile);
    if (validationError) {
      showToast(validationError, 'error');
      return;
    }

    setUploadingDoc(docType);
    try {
      const res = await uploadProviderDocumentApi(nativeFile);
      if (docType === 'id-document') {
        setIdDocumentUrl(res.objectPath);
        setIdDocPreviewUri(asset.uri);
      } else {
        setBusinessLicenseUrl(res.objectPath);
        setLicensePreviewUri(asset.uri);
      }
      showToast('Đã tải lên tài liệu xác minh riêng tư.', 'success');
    } catch (err) {
      showToast(normalizeApiError(err).message || 'Không thể tải tài liệu lên.', 'error');
    } finally {
      setUploadingDoc(null);
    }
  };

  const handleViewDoc = async (docType: 'id-document' | 'business-license') => {
    const localUri = docType === 'id-document' ? idDocPreviewUri : licensePreviewUri;
    if (localUri) {
      setPreviewModalUri(localUri);
      return;
    }
    const storedPath =
      docType === 'id-document' ? effectiveIdDocumentUrl : effectiveBusinessLicenseUrl;
    if (!storedPath || !storedPath.startsWith('provider-documents/')) {
      showToast('Đường dẫn tài liệu không hợp lệ hoặc chưa được tải lên.', 'error');
      return;
    }

    try {
      const signed = await getProviderDocumentSignedUrlApi(docType);
      setPreviewModalUri(signed.url);
    } catch (err) {
      showToast(normalizeApiError(err).message || 'Không thể lấy liên kết xem tài liệu.', 'error');
    }
  };

  const executeSubmit = async (values: ProviderProfileFormValues) => {
    if (!effectiveBaseCoord || !isValidCoordinate(effectiveBaseCoord.latitude, effectiveBaseCoord.longitude)) {
      setFormError('Vui lòng chọn vị trí cơ sở trên bản đồ hoặc dùng GPS.');
      return;
    }
    if (!effectiveIdDocumentUrl.trim()) {
      setFormError('Vui lòng tải lên giấy tờ tùy thân (CCCD/CMND).');
      return;
    }

    const payload = {
      businessName: values.businessName.trim(),
      address: values.address.trim(),
      baseLat: effectiveBaseCoord.latitude,
      baseLng: effectiveBaseCoord.longitude,
      serviceRadiusKm: Number(values.serviceRadiusKm),
      idDocumentUrl: effectiveIdDocumentUrl.trim(),
      businessLicenseUrl: effectiveBusinessLicenseUrl.trim() || null,
    };

    try {
      if (isExisting) {
        await updateMutation.mutateAsync(payload);
        setConfirmUpdateOpen(false);
        showToast('Đã cập nhật hồ sơ thợ và gửi xét duyệt lại.', 'success');
      } else {
        await registerMutation.mutateAsync(payload);
        showToast('Đã gửi hồ sơ đăng ký làm thợ sửa xe!', 'success');
      }
    } catch (err) {
      setConfirmUpdateOpen(false);
      setFormError(normalizeApiError(err).message || 'Không thể lưu hồ sơ thợ.');
    }
  };

  const onFormValid = (values: ProviderProfileFormValues) => {
    setFormError(null);
    if (!effectiveBaseCoord || !isValidCoordinate(effectiveBaseCoord.latitude, effectiveBaseCoord.longitude)) {
      setFormError('Vui lòng chọn vị trí cơ sở trên bản đồ hoặc dùng GPS.');
      return;
    }
    if (!effectiveIdDocumentUrl.trim()) {
      setFormError('Vui lòng tải lên giấy tờ tùy thân (CCCD/CMND).');
      return;
    }
    if (isExisting) {
      setPendingValues(values);
      setConfirmUpdateOpen(true);
    } else {
      void executeSubmit(values);
    }
  };

  const approvalMeta = profile ? APPROVAL_META[profile.approvalStatus] : null;
  const submitting = registerMutation.isPending || updateMutation.isPending;

  return (
    <Screen
      header={
        <Header
          title={isExisting ? 'Hồ sơ thợ sửa xe' : 'Đăng ký làm thợ sửa xe'}
          subtitle={themeName === 'provider' ? 'MotoFix · Đối tác thợ' : 'MotoFix · Khách hàng'}
          showBack
        />
      }
    >
      <View style={styles.container}>
        {profileQuery.isLoading ? (
          <Card padding="md">
            <LoadingIndicator message="Đang tải thông tin hồ sơ thợ..." />
          </Card>
        ) : profileQuery.isError ? (
          <Card padding="md">
            <ErrorState
              title="Không thể tải hồ sơ thợ"
              description={normalizeApiError(profileQuery.error).message}
              onRetry={() => {
                void profileQuery.refetch();
              }}
            />
          </Card>
        ) : (
          <>
            {profile && approvalMeta ? (
              <Card padding="md" style={styles.statusCard}>
                <View style={styles.rowBetween}>
                  <AppText variant="h3">Trạng thái xét duyệt</AppText>
                  <StatusBadge label={approvalMeta.label} tone={approvalMeta.tone} dot />
                </View>

                {profile.approvalStatus === 'APPROVED' ? (
                  <AppText variant="caption" tone="subtext">
                    Đánh giá:{' '}
                    {profile.ratingCount > 0 && profile.ratingAvg != null
                      ? `★ ${profile.ratingAvg.toFixed(1)} (${profile.ratingCount} lượt)`
                      : 'Chưa có đánh giá'}
                  </AppText>
                ) : null}

                {profile.approvalStatus === 'PENDING' ? (
                  <AppText variant="caption" tone="subtext">
                    Hồ sơ đang được Admin kiểm tra. Sau khi duyệt, bạn có thể chuyển sang chế độ Đối tác Thợ.
                  </AppText>
                ) : null}

                {profile.approvalStatus === 'REJECTED' ? (
                  <View
                    style={[
                      styles.rejectionBox,
                      {
                        backgroundColor: theme.colors.errorLight,
                        borderColor: theme.colors.errorBorder,
                        borderRadius: theme.radii.default,
                      },
                    ]}
                  >
                    <AppText variant="caption" weight={theme.fontWeights.bold} tone="error">
                      Lý do từ chối:
                    </AppText>
                    <AppText variant="caption" tone="error">
                      {profile.rejectionReason || 'Hồ sơ chưa đạt yêu cầu, vui lòng kiểm tra lại.'}
                    </AppText>
                  </View>
                ) : null}

                {blockedByActiveOrJob ? (
                  <View
                    style={[
                      styles.rejectionBox,
                      {
                        backgroundColor: theme.colors.warningLight,
                        borderColor: theme.colors.warningBorder,
                        borderRadius: theme.radii.default,
                      },
                    ]}
                  >
                    <AppText variant="caption" style={{ color: theme.colors.warningText }}>
                      Bạn cần tắt trạng thái sẵn sàng nhận đơn và hoàn tất đơn đang xử lý trước khi chỉnh sửa hồ sơ.
                    </AppText>
                  </View>
                ) : null}
              </Card>
            ) : null}

            <Card padding="md" style={styles.card}>
              <AppText variant="h3">Thông tin cơ sở sửa chữa</AppText>

              <Controller
                control={control}
                name="businessName"
                render={({ field: { value, onChange, onBlur } }) => (
                  <Input
                    label="Tên cơ sở / tên thợ *"
                    placeholder="Ví dụ: Tiệm sửa xe Minh Phát"
                    returnKeyType="next"
                    submitBehavior="submit"
                    onSubmitEditing={() => radiusRef.current?.focus()}
                    value={value}
                    onChangeText={onChange}
                    onBlur={onBlur}
                    maxLength={150}
                    editable={!blockedByActiveOrJob}
                    error={errors.businessName?.message}
                  />
                )}
              />

              <Controller
                control={control}
                name="serviceRadiusKm"
                render={({ field: { value, onChange } }) => (
                  <Input
                    inputRef={radiusRef}
                    label="Bán kính phục vụ (km) *"
                    keyboardType="numeric"
                    placeholder="1 – 50"
                    returnKeyType="next"
                    submitBehavior="submit"
                    onSubmitEditing={() => addressRef.current?.focus()}
                    value={value != null ? String(value) : ''}
                    onChangeText={(txt) => onChange(txt)}
                    editable={!blockedByActiveOrJob}
                    error={errors.serviceRadiusKm?.message}
                  />
                )}
              />

              <Controller
                control={control}
                name="address"
                render={({ field: { value, onChange, onBlur } }) => (
                  <View style={styles.addressBlock}>
                    <Input
                      inputRef={addressRef}
                      label="Địa chỉ cơ sở *"
                      placeholder="Nhập địa chỉ để tìm kiếm..."
                      returnKeyType="search"
                      onSubmitEditing={() => {
                        void handleSearchAddress();
                      }}
                      value={value}
                      onChangeText={onChange}
                      onBlur={onBlur}
                      maxLength={300}
                      editable={!blockedByActiveOrJob}
                      error={errors.address?.message}
                    />
                    <View style={styles.addressActions}>
                      <Button
                        title="Tìm địa chỉ"
                        size="sm"
                        variant="secondary"
                        loading={searchingAddress}
                        disabled={blockedByActiveOrJob}
                        onPress={() => {
                          void handleSearchAddress();
                        }}
                        style={styles.flex1}
                      />
                      <Button
                        title="Lấy GPS"
                        size="sm"
                        variant="secondary"
                        loading={gpsLoading}
                        disabled={blockedByActiveOrJob}
                        onPress={() => {
                          void handleUseGps();
                        }}
                        style={styles.flex1}
                      />
                    </View>
                  </View>
                )}
              />

              {suggestions.length > 0 ? (
                <View
                  style={[
                    styles.suggestionBox,
                    { borderColor: theme.colors.border, borderRadius: theme.radii.default },
                  ]}
                >
                  {suggestions.map((item) => (
                    <Pressable
                      key={item.id}
                      onPress={() => handleSelectSuggestion(item)}
                      style={[styles.suggestionItem, { borderBottomColor: theme.colors.borderSubtle }]}
                    >
                      <AppText variant="bodyMedium" weight={theme.fontWeights.semibold}>
                        {item.placeName}
                      </AppText>
                      {item.context ? (
                        <AppText variant="caption" tone="subtext">
                          {item.context}
                        </AppText>
                      ) : null}
                    </Pressable>
                  ))}
                </View>
              ) : null}

              {gpsError ? (
                <View style={styles.gpsErrorWrap}>
                  <AppText variant="caption" tone="error">
                    {gpsError.message}
                  </AppText>
                  {gpsError.openSettings ? (
                    <Pressable onPress={() => void Linking.openSettings()}>
                      <AppText variant="caption" weight={theme.fontWeights.bold} tone="primaryDark">
                        Mở cài đặt quyền vị trí
                      </AppText>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}

              <View
                style={[
                  styles.mapFrame,
                  { borderColor: theme.colors.border, borderRadius: theme.radii.default },
                ]}
              >
                <MotoFixMap
                  marker={effectiveBaseCoord}
                  interactiveMarker={!blockedByActiveOrJob}
                  radiusKm={Number(watchedRadius) > 0 ? Number(watchedRadius) : null}
                  locating={gpsLoading}
                  onLocateClick={!blockedByActiveOrJob ? () => void handleUseGps() : undefined}
                  onSelectCoordinate={!blockedByActiveOrJob ? (c) => void handleMapSelect(c) : undefined}
                  style={styles.map}
                />
              </View>

              {effectiveBaseCoord ? (
                <AppText variant="caption" tone="subtext">
                  Tọa độ cơ sở: {effectiveBaseCoord.latitude.toFixed(6)}, {effectiveBaseCoord.longitude.toFixed(6)}
                </AppText>
              ) : null}
            </Card>

            <Card padding="md" style={styles.card}>
              <AppText variant="h3">Tài liệu xác minh (KYC riêng tư)</AppText>
              <AppText variant="caption" tone="subtext">
                Chỉ hỗ trợ ảnh JPG, PNG hoặc WebP (tối đa 5 MB). Tài liệu được lưu trữ riêng tư và chỉ hiển thị qua liên kết bảo mật.
              </AppText>

              <View
                style={[
                  styles.docBox,
                  { borderColor: theme.colors.border, borderRadius: theme.radii.default },
                ]}
              >
                <View style={styles.docHeader}>
                  <AppText variant="bodyMedium" weight={theme.fontWeights.semibold}>
                    Giấy tờ tùy thân (CCCD / CMND) *
                  </AppText>
                  <StatusBadge
                    label={effectiveIdDocumentUrl ? 'Đã tải lên' : 'Chưa có'}
                    tone={effectiveIdDocumentUrl ? 'success' : 'warning'}
                  />
                </View>
                <View style={styles.docActions}>
                  <Button
                    title={effectiveIdDocumentUrl ? 'Thay ảnh CCCD' : 'Tải ảnh CCCD'}
                    size="sm"
                    variant="secondary"
                    loading={uploadingDoc === 'id-document'}
                    disabled={blockedByActiveOrJob}
                    onPress={() => void handlePickDocument('id-document')}
                    style={styles.flex1}
                  />
                  {effectiveIdDocumentUrl ? (
                    <Button
                      title="Xem tài liệu"
                      size="sm"
                      variant="ghost"
                      onPress={() => void handleViewDoc('id-document')}
                    />
                  ) : null}
                </View>
              </View>

              <View
                style={[
                  styles.docBox,
                  { borderColor: theme.colors.border, borderRadius: theme.radii.default },
                ]}
              >
                <View style={styles.docHeader}>
                  <AppText variant="bodyMedium" weight={theme.fontWeights.semibold}>
                    Giấy phép kinh doanh (không bắt buộc)
                  </AppText>
                  <StatusBadge
                    label={effectiveBusinessLicenseUrl ? 'Đã tải lên' : 'Tùy chọn'}
                    tone={effectiveBusinessLicenseUrl ? 'success' : 'neutral'}
                  />
                </View>
                <View style={styles.docActions}>
                  <Button
                    title={effectiveBusinessLicenseUrl ? 'Thay ảnh GPKD' : 'Tải ảnh GPKD'}
                    size="sm"
                    variant="secondary"
                    loading={uploadingDoc === 'business-license'}
                    disabled={blockedByActiveOrJob}
                    onPress={() => void handlePickDocument('business-license')}
                    style={styles.flex1}
                  />
                  {effectiveBusinessLicenseUrl ? (
                    <Button
                      title="Xem tài liệu"
                      size="sm"
                      variant="ghost"
                      onPress={() => void handleViewDoc('business-license')}
                    />
                  ) : null}
                </View>
              </View>
            </Card>

            {formError ? (
              <AppText variant="caption" tone="error">
                {formError}
              </AppText>
            ) : null}

            <Button
              title={isExisting ? 'Lưu và gửi duyệt lại' : 'Gửi hồ sơ đăng ký thợ'}
              loading={submitting}
              disabled={blockedByActiveOrJob || Boolean(uploadingDoc)}
              onPress={() => {
                void handleSubmit(onFormValid)();
              }}
              fullWidth
            />
          </>
        )}
      </View>

      <Dialog
        visible={confirmUpdateOpen}
        title="Xác nhận cập nhật hồ sơ thợ"
        description="Lưu thay đổi sẽ đưa hồ sơ về trạng thái Đang chờ duyệt (PENDING) và tạm tắt khả năng nhận đơn cho đến khi Admin phê duyệt lại."
        confirmLabel="Lưu và gửi duyệt lại"
        cancelLabel="Hủy"
        loading={updateMutation.isPending}
        onConfirm={() => {
          if (pendingValues) {
            void executeSubmit(pendingValues);
          }
        }}
        onClose={() => setConfirmUpdateOpen(false)}
      />

      <Modal
        visible={Boolean(previewModalUri)}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewModalUri(null)}
      >
        <View style={styles.previewBackdrop}>
          <View
            style={[
              styles.previewCard,
              { backgroundColor: theme.colors.surface, borderRadius: theme.radii.lg },
            ]}
          >
            <View style={styles.rowBetween}>
              <AppText variant="h3">Xem tài liệu KYC</AppText>
              <Pressable onPress={() => setPreviewModalUri(null)} hitSlop={8}>
                <Feather name="x" size={20} color={theme.colors.text} />
              </Pressable>
            </View>
            {previewModalUri ? (
              <Image source={{ uri: previewModalUri }} style={styles.previewImage} resizeMode="contain" />
            ) : null}
            <Button title="Đóng" variant="secondary" onPress={() => setPreviewModalUri(null)} fullWidth />
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
    paddingBottom: 24,
  },
  statusCard: {
    gap: 8,
  },
  card: {
    gap: 12,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  rejectionBox: {
    borderWidth: 1,
    padding: 10,
    gap: 3,
  },
  addressBlock: {
    gap: 8,
  },
  addressActions: {
    flexDirection: 'row',
    gap: 8,
  },
  suggestionBox: {
    borderWidth: 1,
    overflow: 'hidden',
  },
  suggestionItem: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 2,
  },
  gpsErrorWrap: {
    gap: 4,
  },
  mapFrame: {
    borderWidth: 1,
    overflow: 'hidden',
  },
  map: {
    height: 250,
  },
  docBox: {
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
  docHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  docActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  flex1: {
    flex: 1,
  },
  previewBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'center',
    padding: 16,
  },
  previewCard: {
    padding: 16,
    gap: 12,
  },
  previewImage: {
    width: '100%',
    height: 360,
  },
});
