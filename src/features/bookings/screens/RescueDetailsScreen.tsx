import { Feather } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect, useRouter } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { normalizeApiError } from '@/api/errorHandler';
import { Header, Screen } from '@/components/layout';
import {
  AppText,
  Button,
  Card,
  Input,
  type InputRef,
  LoadingIndicator,
  Skeleton,
  useToast,
} from '@/components/ui';
import { getActiveBookingApi } from '@/features/bookings/api/bookingApi';
import { useActiveBooking } from '@/features/bookings/hooks/useActiveBooking';
import { useCreateBookingMutation } from '@/features/bookings/hooks/useBookingFlow';
import {
  getFocusedRescueRedirectBookingId,
  shouldRedirectMissingRescueLocation,
} from '@/features/bookings/utils/navigationGuards';
import { shareRescueLocation } from '@/features/bookings/utils/navigationLinks';
import {
  rescueDetailsSchema,
  type RescueDetailsFormValues,
} from '@/features/bookings/schemas/createBookingSchema';
import {
  useRescueDraftStore,
  type DraftMediaItem,
} from '@/features/bookings/stores/rescueDraftStore';
import {
  detectMediaType,
  MAX_BOOKING_MEDIA_FILES,
  splitMediaIntoBatches,
  uploadMediaApi,
  validateBookingMediaAsset,
  type NativeUploadFile,
} from '@/features/media/api/mediaApi';
import { useVehicles } from '@/features/vehicles/hooks/useVehicles';
import { useAppTheme } from '@/theme';
import type { Vehicle } from '@/types/vehicle';

function VideoPreviewPlayer({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = false;
  });

  return (
    <VideoView
      player={player}
      style={styles.previewMedia}
      nativeControls
      contentFit="contain"
    />
  );
}

/**
 * Step 2 of Rescue Request Flow (/customer/rescue/details).
 * Mirrors MotoFIX-Frontend RescueDetailsPage.tsx:
 * - Confirmed location chip with change action
 * - Saved vehicle quick-select (handles 0 vehicles cleanly)
 * - Brand, Model, License Plate, Problem Description (max 2000)
 * - Multi-media picker (images <= 5 MB, videos <= 50 MB, max 10 files, batch <= 55 MB) + preview/retry/delete
 * - Double-submit lock + 409/timeout active booking recovery
 */
export function RescueDetailsScreen() {
  const { theme } = useAppTheme();
  const { showToast } = useToast();
  const router = useRouter();
  const [isFocused, setIsFocused] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);
      return () => setIsFocused(false);
    }, []),
  );

  const confirmedLocation = useRescueDraftStore((s) => s.confirmedLocation);
  const selectedVehicleId = useRescueDraftStore((s) => s.selectedVehicleId);
  const draftBrand = useRescueDraftStore((s) => s.vehicleBrand);
  const draftModel = useRescueDraftStore((s) => s.vehicleModel);
  const draftPlate = useRescueDraftStore((s) => s.vehicleLicensePlate);
  const draftDescription = useRescueDraftStore((s) => s.problemDescription);
  const mediaItems = useRescueDraftStore((s) => s.mediaItems);

  const setVehicleFields = useRescueDraftStore((s) => s.setVehicleFields);
  const setProblemDescription = useRescueDraftStore((s) => s.setProblemDescription);
  const addMediaItems = useRescueDraftStore((s) => s.addMediaItems);
  const updateMediaItem = useRescueDraftStore((s) => s.updateMediaItem);
  const removeMediaItem = useRescueDraftStore((s) => s.removeMediaItem);
  const resetDraft = useRescueDraftStore((s) => s.resetDraft);

  const { data: activeBooking, isLoading: checkingActive } = useActiveBooking(true);
  const { data: vehicles = [], isLoading: loadingVehicles } = useVehicles(true);
  const createBooking = useCreateBookingMutation();

  const [previewItem, setPreviewItem] = useState<DraftMediaItem | null>(null);
  const submittingRef = useRef(false);
  const modelRef = useRef<InputRef | null>(null);
  const plateRef = useRef<InputRef | null>(null);
  const descriptionRef = useRef<InputRef | null>(null);
  const autoSelectedVehicleRef = useRef(false);

  const {
    control,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<RescueDetailsFormValues>({
    resolver: zodResolver(rescueDetailsSchema),
    defaultValues: {
      vehicleBrand: draftBrand,
      vehicleModel: draftModel,
      vehicleLicensePlate: draftPlate,
      problemDescription: draftDescription,
    },
  });

  const watchedDescription = useWatch({ control, name: 'problemDescription' }) ?? '';

  // Guard: active booking exists -> redirect only when focused
  useEffect(() => {
    const targetBookingId = getFocusedRescueRedirectBookingId(isFocused, activeBooking);
    if (!targetBookingId) return;
    router.replace({
      pathname: '/customer/bookings/[bookingId]',
      params: { bookingId: targetBookingId },
    });
  }, [isFocused, activeBooking, router]);

  // Guard: no confirmed location -> redirect back to step 1 only when focused
  useEffect(() => {
    if (
      shouldRedirectMissingRescueLocation(
        isFocused,
        checkingActive,
        activeBooking,
        Boolean(confirmedLocation),
      )
    ) {
      router.replace('/customer/rescue');
    }
  }, [isFocused, checkingActive, activeBooking, confirmedLocation, router]);

  // Auto-select first saved vehicle if draft vehicle fields are empty
  useEffect(() => {
    if (
      autoSelectedVehicleRef.current ||
      loadingVehicles ||
      vehicles.length === 0 ||
      draftBrand ||
      draftModel
    ) {
      return;
    }
    autoSelectedVehicleRef.current = true;
    const first = vehicles[0];
    setValue('vehicleBrand', first.brand, { shouldValidate: true });
    setValue('vehicleModel', first.model, { shouldValidate: true });
    setValue('vehicleLicensePlate', first.licensePlate ?? '', { shouldValidate: true });
    setVehicleFields({
      selectedVehicleId: first.id,
      vehicleBrand: first.brand,
      vehicleModel: first.model,
      vehicleLicensePlate: first.licensePlate ?? '',
    });
  }, [vehicles, loadingVehicles, draftBrand, draftModel, setValue, setVehicleFields]);

  const handleSelectVehicle = (vehicle: Vehicle) => {
    setValue('vehicleBrand', vehicle.brand, { shouldValidate: true });
    setValue('vehicleModel', vehicle.model, { shouldValidate: true });
    setValue('vehicleLicensePlate', vehicle.licensePlate ?? '', { shouldValidate: true });
    setVehicleFields({
      selectedVehicleId: vehicle.id,
      vehicleBrand: vehicle.brand,
      vehicleModel: vehicle.model,
      vehicleLicensePlate: vehicle.licensePlate ?? '',
    });
  };

  const uploadDraftItems = useCallback(
    async (items: DraftMediaItem[]) => {
      const batches = splitMediaIntoBatches(items);
      for (const batch of batches) {
        for (const item of batch) {
          updateMediaItem(item.id, { status: 'uploading', progress: 10, error: undefined });
        }

        try {
          const uploadedList = await uploadMediaApi(batch, {
            onUploadProgress: (pct) => {
              for (const item of batch) {
                updateMediaItem(item.id, { progress: pct });
              }
            },
          });

          batch.forEach((item, idx) => {
            const uploaded = uploadedList[idx];
            if (uploaded) {
              updateMediaItem(item.id, {
                status: 'uploaded',
                progress: 100,
                uploaded,
                error: undefined,
              });
            } else {
              updateMediaItem(item.id, {
                status: 'error',
                progress: 0,
                error: 'Phản hồi tải lên không hợp lệ.',
              });
            }
          });
        } catch (err) {
          const apiErr = normalizeApiError(err);
          for (const item of batch) {
            updateMediaItem(item.id, {
              status: 'error',
              progress: 0,
              error: apiErr.message || 'Tải tệp lên thất bại.',
            });
          }
          showToast(apiErr.message || 'Tải tệp lên thất bại.', 'error');
        }
      }
    },
    [showToast, updateMediaItem],
  );

  const enqueuePickerAssets = useCallback(
    async (assets: ImagePicker.ImagePickerAsset[]) => {
      if (assets.length === 0) return;

      const remainingSlots = MAX_BOOKING_MEDIA_FILES - useRescueDraftStore.getState().mediaItems.length;
      if (remainingSlots <= 0) {
        showToast(`Chỉ được đính kèm tối đa ${MAX_BOOKING_MEDIA_FILES} ảnh/video.`, 'info');
        return;
      }

      const slice = assets.slice(0, remainingSlots);
      if (assets.length > remainingSlots) {
        showToast(`Chỉ thêm được ${remainingSlots} tệp nữa (tối đa ${MAX_BOOKING_MEDIA_FILES}).`, 'info');
      }

      const validItems: DraftMediaItem[] = [];
      for (let i = 0; i < slice.length; i += 1) {
        const asset = slice[i];
        const file: NativeUploadFile = {
          uri: asset.uri,
          name: asset.fileName || `rescue_${Date.now()}_${i}.${asset.type === 'video' ? 'mp4' : 'jpg'}`,
          type: asset.mimeType || (asset.type === 'video' ? 'video/mp4' : 'image/jpeg'),
          fileSize: asset.fileSize,
        };

        const validationError = validateBookingMediaAsset(file);
        if (validationError) {
          showToast(validationError, 'error');
          continue;
        }

        validItems.push({
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${i}`,
          uri: file.uri,
          name: file.name,
          type: file.type,
          fileSize: file.fileSize,
          mediaType: detectMediaType(file),
          status: 'pending',
          progress: 0,
        });
      }

      if (validItems.length > 0) {
        addMediaItems(validItems);
        void uploadDraftItems(validItems);
      }
    },
    [addMediaItems, showToast, uploadDraftItems],
  );

  const handlePickFromGallery = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      showToast('Vui lòng cấp quyền truy cập thư viện ảnh để đính kèm hình ảnh/video.', 'info');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images', 'videos'],
      allowsMultipleSelection: true,
      selectionLimit: Math.max(1, MAX_BOOKING_MEDIA_FILES - mediaItems.length),
      quality: 0.8,
    });

    if (!result.canceled && result.assets.length > 0) {
      await enqueuePickerAssets(result.assets);
    }
  };

  const handleCaptureCamera = async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      showToast('Vui lòng cấp quyền camera để chụp ảnh sự cố.', 'info');
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 0.8,
    });

    if (!result.canceled && result.assets.length > 0) {
      await enqueuePickerAssets(result.assets);
    }
  };

  const hasUploadingMedia = mediaItems.some(
    (item) => item.status === 'uploading' || item.status === 'pending',
  );
  const hasErrorMedia = mediaItems.some((item) => item.status === 'error');

  const onSubmit = async (values: RescueDetailsFormValues) => {
    if (!confirmedLocation || submittingRef.current || createBooking.isPending) return;

    if (hasUploadingMedia) {
      showToast('Vui lòng đợi ảnh/video tải lên hoàn tất trước khi gửi yêu cầu.', 'info');
      return;
    }

    if (hasErrorMedia) {
      showToast('Có tệp tải lên thất bại. Vui lòng thử lại hoặc xóa tệp lỗi.', 'error');
      return;
    }

    submittingRef.current = true;
    try {
      const uploadedMedia = mediaItems
        .map((item) => item.uploaded)
        .filter((m): m is NonNullable<typeof m> => Boolean(m));

      const booking = await createBooking.mutateAsync({
        problemDescription: values.problemDescription.trim(),
        address: confirmedLocation.address.trim(),
        latitude: confirmedLocation.latitude,
        longitude: confirmedLocation.longitude,
        vehicleBrand: values.vehicleBrand.trim(),
        vehicleModel: values.vehicleModel.trim(),
        vehicleLicensePlate: values.vehicleLicensePlate?.trim() || undefined,
        media: uploadedMedia.length > 0 ? uploadedMedia : undefined,
      });

      resetDraft();
      showToast('Đã gửi yêu cầu cứu hộ. Hệ thống đang tìm thợ gần bạn!', 'success');
      if (router.canDismiss()) {
        router.dismissAll();
      }
      router.push({
        pathname: '/customer/bookings/[bookingId]',
        params: { bookingId: booking.id },
      });
    } catch (err) {
      const apiErr = normalizeApiError(err);
      // 409 or Timeout recovery: check if booking was actually created on server
      if (apiErr.status === 409 || apiErr.kind === 'TIMEOUT') {
        try {
          const existing = await getActiveBookingApi();
          if (existing) {
            resetDraft();
            showToast('Đang mở yêu cầu cứu hộ đang xử lý của bạn.', 'info');
            if (router.canDismiss()) {
              router.dismissAll();
            }
            router.push({
              pathname: '/customer/bookings/[bookingId]',
              params: { bookingId: existing.id },
            });
            return;
          }
        } catch {
          // fall through to error toast
        }
      }
      showToast(apiErr.message || 'Không thể gửi yêu cầu cứu hộ. Vui lòng thử lại.', 'error');
    } finally {
      submittingRef.current = false;
    }
  };

  const detailsHeader = (
    <Header
      title="Thông tin xe và sự cố"
      subtitle="MotoFix · Khách hàng"
      showBack
      rightSlot={
        <Image
          source={require('../../../../assets/images/logo-mark.png')}
          style={styles.headerBrandMark}
          resizeMode="contain"
          accessibilityLabel="MotoFix"
        />
      }
    />
  );

  if (checkingActive || activeBooking || !confirmedLocation) {
    return (
      <Screen header={detailsHeader}>
        <Card padding="md" style={{ gap: 12 }}>
          <Skeleton width="40%" height={16} />
          <Skeleton width="70%" height={22} />
          <Skeleton width="100%" height={80} />
          <Skeleton width="100%" height={120} />
          <Skeleton width="100%" height={46} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen
      header={detailsHeader}
    >
      <View style={styles.container}>
        <View style={styles.intro}>
          <AppText
            variant="caption"
            weight={theme.fontWeights.extrabold}
            style={[styles.eyebrow, { color: theme.colors.primaryDark }]}
          >
            BƯỚC 2 / 2
          </AppText>
          <AppText variant="h2" weight={theme.fontWeights.extrabold}>
            Thông tin xe và sự cố
          </AppText>
          <AppText variant="body" tone="subtext">
            Mô tả ngắn gọn để thợ chuẩn bị dụng cụ phù hợp.
          </AppText>
        </View>
        {/* Confirmed Location Chip (matches FE .locationChip) */}
        <View
          style={[
            styles.locationChip,
            {
              backgroundColor: theme.colors.primaryLight,
              borderColor: theme.colors.primaryBorder,
              borderRadius: theme.radii.default,
            },
          ]}
        >
          <View style={styles.locationRow}>
            <Feather name="map-pin" size={18} color={theme.colors.primary} />
            <View style={styles.flex1}>
              <AppText variant="caption" tone="subtext" weight={theme.fontWeights.bold}>
                Vị trí cứu hộ đã xác nhận
              </AppText>
              <AppText variant="bodyMedium" weight={theme.fontWeights.semibold} numberOfLines={2}>
                {confirmedLocation.address}
              </AppText>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Pressable
                onPress={() => {
                  void shareRescueLocation({
                    address: confirmedLocation.address,
                    latitude: confirmedLocation.latitude,
                    longitude: confirmedLocation.longitude,
                  });
                }}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Chia sẻ vị trí cứu hộ"
                style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
              >
                <Feather name="share-2" size={13} color={theme.colors.primaryDark} />
                <AppText variant="caption" tone="primary" weight={theme.fontWeights.bold}>
                  Chia sẻ
                </AppText>
              </Pressable>
              <Pressable
                onPress={() => router.back()}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Đổi vị trí cứu hộ"
              >
                <AppText variant="caption" tone="primary" weight={theme.fontWeights.bold}>
                  Đổi vị trí
                </AppText>
              </Pressable>
            </View>
          </View>
        </View>

        {/* Saved Vehicle Selector */}
        <Card padding="md" style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <AppText variant="h3">Thông tin phương tiện</AppText>
            <Pressable
              onPress={() => router.push('/customer/vehicles')}
              hitSlop={8}
              accessibilityRole="button"
            >
              <AppText variant="caption" tone="primary" weight={theme.fontWeights.semibold}>
                Quản lý xe
              </AppText>
            </Pressable>
          </View>

          {loadingVehicles ? (
            <LoadingIndicator message="Đang tải danh sách xe đã lưu..." />
          ) : vehicles.length > 0 ? (
            <View style={styles.savedVehiclesWrap}>
              <AppText variant="caption" tone="subtext">
                Chọn nhanh từ xe đã lưu:
              </AppText>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.vehicleChipsRow}
              >
                {vehicles.map((v) => {
                  const isSelected = selectedVehicleId === v.id;
                  return (
                    <Pressable
                      key={v.id}
                      onPress={() => handleSelectVehicle(v)}
                      style={[
                        styles.vehicleChip,
                        {
                          borderRadius: theme.radii.default,
                          borderColor: isSelected ? theme.colors.primary : theme.colors.border,
                          backgroundColor: isSelected
                            ? theme.colors.primaryLight
                            : theme.colors.surface,
                        },
                      ]}
                    >
                      <AppText
                        variant="caption"
                        weight={theme.fontWeights.semibold}
                        tone={isSelected ? 'primary' : 'default'}
                      >
                        {v.brand} {v.model}
                      </AppText>
                      {v.licensePlate ? (
                        <AppText variant="caption" tone="subtext">
                          {v.licensePlate}
                        </AppText>
                      ) : null}
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          ) : (
            <View
              style={[
                styles.noVehicleBox,
                {
                  backgroundColor: theme.colors.gray,
                  borderRadius: theme.radii.default,
                },
              ]}
            >
              <AppText variant="caption" tone="subtext" style={styles.flex1}>
                Bạn chưa lưu xe nào. Bạn có thể nhập trực tiếp thông tin xe bên dưới hoặc thêm vào
                Xe của tôi.
              </AppText>
              <Pressable onPress={() => router.push('/customer/vehicles')}>
                <AppText variant="caption" tone="primary" weight={theme.fontWeights.semibold}>
                  Thêm xe
                </AppText>
              </Pressable>
            </View>
          )}

          <Controller
            control={control}
            name="vehicleBrand"
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                label="Hãng xe *"
                placeholder="Ví dụ: Honda"
                returnKeyType="next"
                submitBehavior="submit"
                onSubmitEditing={() => modelRef.current?.focus()}
                value={value}
                onBlur={onBlur}
                onChangeText={(text) => {
                  onChange(text);
                  setVehicleFields({ selectedVehicleId: null, vehicleBrand: text });
                }}
                error={errors.vehicleBrand?.message}
              />
            )}
          />

          <Controller
            control={control}
            name="vehicleModel"
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                inputRef={modelRef}
                label="Dòng xe *"
                placeholder="Ví dụ: Vision"
                returnKeyType="next"
                submitBehavior="submit"
                onSubmitEditing={() => plateRef.current?.focus()}
                value={value}
                onBlur={onBlur}
                onChangeText={(text) => {
                  onChange(text);
                  setVehicleFields({ selectedVehicleId: null, vehicleModel: text });
                }}
                error={errors.vehicleModel?.message}
              />
            )}
          />

          <Controller
            control={control}
            name="vehicleLicensePlate"
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                inputRef={plateRef}
                label="Biển số xe"
                placeholder="Ví dụ: 59X2-123.45"
                hint="Tùy chọn, tối đa 30 ký tự"
                autoCapitalize="characters"
                returnKeyType="next"
                submitBehavior="submit"
                onSubmitEditing={() => descriptionRef.current?.focus()}
                value={value ?? ''}
                onBlur={onBlur}
                onChangeText={(text) => {
                  onChange(text);
                  setVehicleFields({ selectedVehicleId: null, vehicleLicensePlate: text });
                }}
                error={errors.vehicleLicensePlate?.message}
              />
            )}
          />
        </Card>

        {/* Problem Description */}
        <Card padding="md" style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <AppText variant="h3">Mô tả sự cố *</AppText>
            <AppText variant="caption" tone="subtext">
              {watchedDescription.length} / 2.000
            </AppText>
          </View>

          <Controller
            control={control}
            name="problemDescription"
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                inputRef={descriptionRef}
                placeholder="Mô tả chi tiết tình trạng xe (ví dụ: xe bị thủng lốp sau, không đề được, chết máy giữa đường...)"
                value={value}
                onBlur={onBlur}
                onChangeText={(text) => {
                  onChange(text);
                  setProblemDescription(text);
                }}
                multiline
                numberOfLines={4}
                maxLength={2000}
                textAlignVertical="top"
                style={styles.multilineInput}
                error={errors.problemDescription?.message}
              />
            )}
          />
        </Card>

        {/* Media Attachments */}
        <Card padding="md" style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.flex1}>
              <AppText variant="h3">
                Ảnh / video sự cố{' '}
                <AppText variant="caption" tone="subtext">
                  (không bắt buộc)
                </AppText>
              </AppText>
              <AppText variant="caption" tone="subtext">
                Ảnh JPG/PNG/WebP tối đa 5 MB · Video MP4/MOV/WebM tối đa 50 MB
              </AppText>
            </View>
            <AppText variant="caption" tone="subtext" weight={theme.fontWeights.semibold}>
              {mediaItems.length}/{MAX_BOOKING_MEDIA_FILES} tệp
            </AppText>
          </View>

          <View style={styles.mediaActionsRow}>
            <Button
              title="Chọn từ thư viện"
              variant="secondary"
              size="sm"
              disabled={mediaItems.length >= MAX_BOOKING_MEDIA_FILES}
              onPress={() => {
                void handlePickFromGallery();
              }}
              style={styles.flex1}
            />
            <Button
              title="Chụp ảnh"
              variant="secondary"
              size="sm"
              disabled={mediaItems.length >= MAX_BOOKING_MEDIA_FILES}
              onPress={() => {
                void handleCaptureCamera();
              }}
              style={styles.flex1}
            />
          </View>

          {mediaItems.length > 0 ? (
            <View style={styles.mediaGrid}>
              {mediaItems.map((item) => (
                <View
                  key={item.id}
                  style={[
                    styles.mediaThumbWrap,
                    {
                      borderColor:
                        item.status === 'error' ? theme.colors.error : theme.colors.border,
                      borderRadius: theme.radii.default,
                    },
                  ]}
                >
                  <Pressable
                    onPress={() => setPreviewItem(item)}
                    style={styles.mediaThumbPress}
                    accessibilityRole="button"
                    accessibilityLabel={`Xem trước ${item.name}`}
                  >
                    <Image source={{ uri: item.uri }} style={styles.mediaThumbImg} />
                    {item.mediaType === 'VIDEO' ? (
                      <View style={styles.videoBadge}>
                        <Feather name="play" size={14} color="#FFFFFF" />
                      </View>
                    ) : null}

                    {item.status === 'uploading' || item.status === 'pending' ? (
                      <View style={styles.mediaOverlay}>
                        <ActivityIndicator size="small" color="#FFFFFF" />
                        <AppText variant="caption" style={styles.overlayText}>
                          {item.progress}%
                        </AppText>
                      </View>
                    ) : item.status === 'error' ? (
                      <Pressable
                        onPress={() => {
                          void uploadDraftItems([item]);
                        }}
                        style={[styles.mediaOverlay, styles.errorOverlay]}
                      >
                        <Feather name="refresh-cw" size={16} color="#FFFFFF" />
                        <AppText variant="caption" style={styles.overlayText}>
                          Thử lại
                        </AppText>
                      </Pressable>
                    ) : null}
                  </Pressable>

                  <Pressable
                    onPress={() => removeMediaItem(item.id)}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel="Xóa tệp đính kèm"
                    style={styles.removeMediaBtn}
                  >
                    <Feather name="x" size={13} color="#FFFFFF" />
                  </Pressable>
                </View>
              ))}
            </View>
          ) : null}
        </Card>

        {/* Submit CTA */}
        <Button
          title={createBooking.isPending ? 'Đang gửi yêu cầu cứu hộ...' : 'Gửi yêu cầu cứu hộ'}
          loading={createBooking.isPending}
          disabled={createBooking.isPending || hasUploadingMedia}
          leftIcon={<Feather name="send" size={16} color={theme.colors.white} />}
          onPress={() => {
            void handleSubmit(onSubmit)();
          }}
          fullWidth
          size="lg"
        />
      </View>

      {/* Media Preview Modal */}
      <Modal
        visible={Boolean(previewItem)}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewItem(null)}
      >
        <View style={styles.previewBackdrop}>
          <Pressable
            onPress={() => setPreviewItem(null)}
            style={styles.previewCloseBtn}
            accessibilityRole="button"
            accessibilityLabel="Đóng xem trước"
          >
            <Feather name="x" size={24} color="#FFFFFF" />
          </Pressable>
          {previewItem ? (
            previewItem.mediaType === 'VIDEO' ? (
              <VideoPreviewPlayer uri={previewItem.uri} />
            ) : (
              <Image
                source={{ uri: previewItem.uri }}
                style={styles.previewMedia}
                resizeMode="contain"
              />
            )
          ) : null}
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerBrandMark: {
    width: 32,
    height: 32,
  },
  intro: {
    gap: 4,
    paddingVertical: 2,
  },
  eyebrow: {
    letterSpacing: 1,
    fontSize: 11.5,
  },
  container: {
    gap: 16,
    paddingBottom: 24,
  },
  locationChip: {
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  sectionCard: {
    gap: 12,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  savedVehiclesWrap: {
    gap: 8,
  },
  vehicleChipsRow: {
    gap: 8,
    paddingVertical: 2,
  },
  vehicleChip: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 2,
  },
  noVehicleBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
  },
  multilineInput: {
    minHeight: 104,
    paddingTop: 10,
  },
  mediaActionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  mediaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  mediaThumbWrap: {
    width: 88,
    height: 88,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  mediaThumbPress: {
    width: '100%',
    height: '100%',
  },
  mediaThumbImg: {
    width: '100%',
    height: '100%',
  },
  videoBadge: {
    position: 'absolute',
    bottom: 6,
    left: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mediaOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  errorOverlay: {
    backgroundColor: 'rgba(185,28,28,0.75)',
  },
  overlayText: {
    color: '#FFFFFF',
    fontSize: 11,
  },
  removeMediaBtn: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(0,0,0,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  previewCloseBtn: {
    position: 'absolute',
    top: 48,
    right: 20,
    zIndex: 10,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewMedia: {
    width: '100%',
    height: '72%',
  },
  flex1: {
    flex: 1,
  },
});
