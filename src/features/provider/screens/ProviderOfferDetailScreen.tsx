import { Feather } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { KeyboardAvoidingView, Modal, Platform, StyleSheet, View } from 'react-native';
import { normalizeApiError } from '@/api/errorHandler';
import { Header, Screen, type ScreenScrollRef } from '@/components/layout';
import { MotoFixMap } from '@/components/map/MotoFixMap';
import { MediaGallery } from '@/features/media/components/MediaGallery';
import { normalizeMediaItems } from '@/features/media/utils/mediaUtils';
import {
  AppText,
  Button,
  Card,
  Divider,
  EmptyState,
  ErrorState,
  Input,
  type InputRef,
  Skeleton,
  StatusBadge,
  useToast,
} from '@/components/ui';
import { useAppTheme } from '@/theme';
import {
  formatCountdownSeconds,
  formatDateTimeShort,
  formatDistanceMeters,
  formatIntegerWithDots,
  formatRouteDuration,
  formatVnd,
  parseBackendDateTime,
  parseFormattedDigits,
} from '@/utils/formatters';
import { isValidCoordinate } from '@/utils/safeUrl';
import {
  useAcceptedOfferDetail,
  useAcceptOfferMutation,
  useIncomingOfferDetail,
  useRejectOfferMutation,
} from '../hooks/useProviderData';
import { acceptOfferSchema, type AcceptOfferFormValues } from '../schemas/offerResponseSchema';

export interface ProviderOfferDetailScreenProps {
  mode: 'incoming' | 'accepted';
}

export function ProviderOfferDetailScreen({ mode }: ProviderOfferDetailScreenProps) {
  const { offerId } = useLocalSearchParams<{ offerId: string }>();
  const { theme } = useAppTheme();
  const { showToast } = useToast();
  const router = useRouter();

  const incomingQuery = useIncomingOfferDetail(offerId, mode === 'incoming');
  const acceptedQuery = useAcceptedOfferDetail(offerId, mode === 'accepted');
  const activeQuery = mode === 'incoming' ? incomingQuery : acceptedQuery;

  const acceptMutation = useAcceptOfferMutation(offerId);
  const rejectMutation = useRejectOfferMutation(offerId);

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [composeOpen, setComposeOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectNote, setRejectNote] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const scrollRef = useRef<ScreenScrollRef | null>(null);
  const composeYRef = useRef(0);
  const maxRef = useRef<InputRef | null>(null);
  const arrivalRef = useRef<InputRef | null>(null);
  const noteRef = useRef<InputRef | null>(null);

  useEffect(() => {
    if (!composeOpen) return;
    const timer = setTimeout(() => {
      scrollRef.current?.scrollTo({
        y: Math.max(0, composeYRef.current - 12),
        animated: true,
      });
    }, 100);
    return () => clearTimeout(timer);
  }, [composeOpen]);

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<AcceptOfferFormValues>({
    resolver: zodResolver(acceptOfferSchema),
    defaultValues: {
      estimatedMin: 0,
      estimatedMax: 0,
      estimatedArrivalMinutes: 0,
      note: '',
    },
  });

  const watchedMin = useWatch({ control, name: 'estimatedMin' });
  const watchedMax = useWatch({ control, name: 'estimatedMax' });

  useEffect(() => {
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, []);

  const offer = activeQuery.data;
  const expiresAtMs = parseBackendDateTime(offer?.expiresAt);
  const remainingSec = expiresAtMs != null ? Math.max(0, Math.ceil((expiresAtMs - nowMs) / 1000)) : null;
  const isLocallyExpired = remainingSec != null && remainingSec <= 0;

  useEffect(() => {
    if (mode === 'incoming' && offer?.status === 'PENDING' && isLocallyExpired) {
      void activeQuery.refetch();
    }
  }, [mode, offer?.status, isLocallyExpired, activeQuery]);

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/provider');
    }
  };

  if (activeQuery.isLoading) {
    return (
      <Screen header={<Header title="Chi tiết yêu cầu" showBack onBack={handleBack} />}>
        <Card padding="md" style={{ gap: 12 }}>
          <Skeleton width="45%" height={22} />
          <Skeleton width="100%" height={180} />
          <Skeleton width="100%" height={110} />
          <Skeleton width="100%" height={46} />
        </Card>
      </Screen>
    );
  }

  if (activeQuery.isError) {
    const apiErr = normalizeApiError(activeQuery.error);
    if (apiErr.status === 404) {
      return (
        <Screen header={<Header title="Chi tiết yêu cầu" showBack />}>
          <EmptyState
            icon={<Feather name="clock" size={30} color={theme.colors.subtext} />}
            title="Yêu cầu cứu hộ không còn hiệu lực"
            description="Yêu cầu này có thể đã hết hạn, bị khách hàng hủy hoặc đã chọn thợ khác."
            actionLabel="Quay lại Trang chủ"
            onAction={() => router.replace('/provider')}
          />
        </Screen>
      );
    }

    return (
      <Screen header={<Header title="Chi tiết yêu cầu" showBack />}>
        <ErrorState
          title="Không thể tải chi tiết yêu cầu"
          description={apiErr.message}
          onRetry={() => {
            void activeQuery.refetch();
          }}
        />
      </Screen>
    );
  }

  if (!offer) {
    return (
      <Screen header={<Header title="Chi tiết yêu cầu" showBack />}>
        <EmptyState
          title="Không tìm thấy yêu cầu"
          actionLabel="Quay lại Trang chủ"
          onAction={() => router.replace('/provider')}
        />
      </Screen>
    );
  }

  const isAccepted = offer.status === 'ACCEPTED';
  const isPending = offer.status === 'PENDING' && !isLocallyExpired;

  const badgeProps = isAccepted
    ? { label: 'Đã đồng ý · Chờ khách chọn', tone: 'success' as const }
    : isPending
      ? { label: 'Đang chờ phản hồi', tone: 'warning' as const }
      : { label: 'Không còn hiệu lực', tone: 'danger' as const };

  const vehicleText =
    [offer.vehicleBrand, offer.vehicleModel].filter(Boolean).join(' ') || 'Xe máy cứu hộ';

  const handleConfirmAccept = handleSubmit(async (values) => {
    setSubmitError(null);
    try {
      await acceptMutation.mutateAsync({
        estimatedMin: values.estimatedMin,
        estimatedMax: values.estimatedMax,
        estimatedArrivalMinutes: values.estimatedArrivalMinutes,
        note: values.note?.trim() || null,
      });
      showToast('Đã gửi báo giá dự kiến tới khách hàng!', 'success');
      router.replace({
        pathname: '/provider/accepted-offers/[offerId]',
        params: { offerId: offer.offerId },
      });
    } catch (err) {
      const apiErr = normalizeApiError(err);
      setSubmitError(apiErr.message || 'Không thể gửi phản hồi lúc này.');
      if (apiErr.status === 400 || apiErr.status === 404 || apiErr.status === 409) {
        void activeQuery.refetch();
      }
    }
  });

  const handleConfirmReject = async () => {
    try {
      await rejectMutation.mutateAsync({ note: rejectNote.trim() || null });
      setRejectOpen(false);
      showToast('Đã từ chối yêu cầu cứu hộ.', 'info');
      router.replace('/provider');
    } catch (err) {
      setRejectOpen(false);
      showToast(normalizeApiError(err).message || 'Không thể từ chối yêu cầu.', 'error');
    }
  };

  return (
    <Screen
      scrollRef={scrollRef}
      header={
        <Header
          title={mode === 'accepted' ? 'Báo giá đã gửi' : 'Chi tiết yêu cầu cứu hộ'}
          subtitle="MotoFix · Đối tác thợ"
          showBack
        />
      }
    >
      <View style={styles.container}>
        <Card padding="md" style={styles.card}>
          <View style={styles.rowBetween}>
            <StatusBadge label={badgeProps.label} tone={badgeProps.tone} dot />
            {remainingSec != null && offer.status === 'PENDING' ? (
              <AppText variant="caption" weight={theme.fontWeights.bold} tone="error">
                {isLocallyExpired ? 'Đã hết hạn' : `Còn ${formatCountdownSeconds(remainingSec)}`}
              </AppText>
            ) : null}
          </View>

          <AppText variant="h2">{vehicleText}</AppText>

          <View style={styles.infoList}>
            <AppText variant="caption" tone="subtext">
              Mã offer: {offer.offerId}
            </AppText>
            {offer.vehicleLicensePlate ? (
              <AppText variant="caption" tone="subtext">
                Biển số xe: {offer.vehicleLicensePlate}
              </AppText>
            ) : null}
            <AppText variant="body">{offer.problemDescription || 'Cần cứu hộ xe máy'}</AppText>
            {offer.address ? (
              <View style={styles.metaRow}>
                <Feather name="map-pin" size={15} color={theme.colors.primary} />
                <AppText variant="caption" tone="subtext" style={styles.flex1}>
                  {offer.address}
                </AppText>
              </View>
            ) : null}
            <AppText variant="caption" tone="subtext">
              Khoảng cách: {formatDistanceMeters(offer.distanceM) || '—'} · Dự kiến di chuyển:{' '}
              {formatRouteDuration(offer.routeDurationSeconds) || '—'} · Nhận lúc{' '}
              {formatDateTimeShort(offer.sentAt)}
            </AppText>
          </View>

          {isValidCoordinate(offer.latitude, offer.longitude) ? (
            <View
              style={[
                styles.mapWrap,
                { borderColor: theme.colors.border, borderRadius: theme.radii.default },
              ]}
            >
              <MotoFixMap
                marker={{ latitude: offer.latitude!, longitude: offer.longitude! }}
                style={styles.map}
              />
            </View>
          ) : null}
        </Card>

        {normalizeMediaItems(offer.media).length > 0 ? (
          <Card padding="md" style={styles.card}>
            <AppText variant="h3">
              Ảnh / video sự cố ({normalizeMediaItems(offer.media).length})
            </AppText>
            <MediaGallery items={offer.media} />
          </Card>
        ) : null}

        {isPending ? (
          <View
            onLayout={(e) => {
              composeYRef.current = e.nativeEvent.layout.y;
            }}
          >
            <Card padding="md" style={styles.card}>
            {!composeOpen ? (
              <>
                <AppText variant="label" tone="primary">
                  BƯỚC 1 / 2 · PHẢN HỒI
                </AppText>
                <AppText variant="h3">Bạn có nhận yêu cầu này?</AppText>
                <View style={styles.actionsRow}>
                  <Button
                    title="Từ chối"
                    variant="danger"
                    onPress={() => setRejectOpen(true)}
                    style={styles.flex1}
                  />
                  <Button
                    title="Đồng ý"
                    onPress={() => setComposeOpen(true)}
                    style={styles.flex1}
                  />
                </View>
              </>
            ) : (
              <>
                <AppText variant="label" tone="primary">
                  BƯỚC 2 / 2 · THÔNG TIN DỰ KIẾN
                </AppText>
                <AppText variant="h3">Nhập giá & thời gian dự kiến</AppText>

                <Controller
                  control={control}
                  name="estimatedMin"
                  render={({ field: { value, onChange } }) => (
                    <Input
                      label="Giá dự kiến tối thiểu (đ) *"
                      placeholder="Ví dụ: 100.000"
                      keyboardType="numeric"
                      returnKeyType="next"
                      submitBehavior="submit"
                      onSubmitEditing={() => maxRef.current?.focus()}
                      value={value ? formatIntegerWithDots(value) : ''}
                      onChangeText={(txt) => onChange(parseFormattedDigits(txt) ?? 0)}
                      error={errors.estimatedMin?.message}
                    />
                  )}
                />

                <Controller
                  control={control}
                  name="estimatedMax"
                  render={({ field: { value, onChange } }) => (
                    <Input
                      inputRef={maxRef}
                      label="Giá dự kiến tối đa (đ) *"
                      placeholder="Ví dụ: 200.000"
                      keyboardType="numeric"
                      returnKeyType="next"
                      submitBehavior="submit"
                      onSubmitEditing={() => arrivalRef.current?.focus()}
                      value={value ? formatIntegerWithDots(value) : ''}
                      onChangeText={(txt) => onChange(parseFormattedDigits(txt) ?? 0)}
                      error={errors.estimatedMax?.message}
                    />
                  )}
                />

                {watchedMin > 0 && watchedMax >= watchedMin ? (
                  <View
                    style={[
                      styles.previewBox,
                      {
                        backgroundColor: theme.colors.primaryLight,
                        borderColor: theme.colors.primaryBorder,
                        borderRadius: theme.radii.default,
                      },
                    ]}
                  >
                    <AppText variant="caption" weight={theme.fontWeights.semibold} tone="primaryDark">
                      Khoảng dự kiến gửi khách: {formatVnd(watchedMin)} – {formatVnd(watchedMax)}
                    </AppText>
                  </View>
                ) : null}

                <Controller
                  control={control}
                  name="estimatedArrivalMinutes"
                  render={({ field: { value, onChange } }) => (
                    <Input
                      inputRef={arrivalRef}
                      label="Thời gian dự kiến đến (phút) *"
                      placeholder={
                        offer.routeDurationSeconds
                          ? `Ví dụ: ${Math.max(1, Math.round(offer.routeDurationSeconds / 60))}`
                          : 'Ví dụ: 15'
                      }
                      keyboardType="numeric"
                      returnKeyType="next"
                      submitBehavior="submit"
                      onSubmitEditing={() => noteRef.current?.focus()}
                      hint={
                        offer.routeDurationSeconds
                          ? `Gợi ý theo tuyến đường: ${formatRouteDuration(offer.routeDurationSeconds)}`
                          : undefined
                      }
                      value={value ? String(value) : ''}
                      onChangeText={(txt) => onChange(parseFormattedDigits(txt) ?? 0)}
                      error={errors.estimatedArrivalMinutes?.message}
                    />
                  )}
                />

                <Controller
                  control={control}
                  name="note"
                  render={({ field: { value, onChange, onBlur } }) => (
                    <Input
                      inputRef={noteRef}
                      label="Ghi chú gửi khách (không bắt buộc)"
                      placeholder="Ví dụ: Có sẵn ruột xe chính hãng..."
                      value={value ?? ''}
                      onChangeText={onChange}
                      onBlur={onBlur}
                      multiline
                      numberOfLines={3}
                      maxLength={500}
                      style={styles.textarea}
                      error={errors.note?.message}
                    />
                  )}
                />

                {submitError ? (
                  <AppText variant="caption" tone="error">
                    {submitError}
                  </AppText>
                ) : null}

                <View style={styles.actionsRow}>
                  <Button
                    title="Quay lại"
                    variant="secondary"
                    onPress={() => setComposeOpen(false)}
                    style={styles.flex1}
                  />
                  <Button
                    title="Xác nhận đồng ý"
                    loading={acceptMutation.isPending}
                    onPress={() => {
                      void handleConfirmAccept();
                    }}
                    style={styles.flex1}
                  />
                </View>
              </>
            )}
          </Card>
          </View>
        ) : isAccepted ? (
          <Card padding="md" style={styles.card}>
            <AppText variant="h3" tone="success">
              Đã đồng ý nhận yêu cầu
            </AppText>
            <AppText variant="body" tone="subtext">
              Báo giá dự kiến của bạn đã được gửi tới khách hàng. Khi khách hàng chọn bạn, hệ thống sẽ chuyển sang đơn cứu hộ đang xử lý.
            </AppText>
            <Divider />
            <AppText variant="bodyMedium" weight={theme.fontWeights.semibold}>
              Khoảng giá dự kiến: {formatVnd(offer.estimatedMin)} – {formatVnd(offer.estimatedMax)}
            </AppText>
            <AppText variant="caption" tone="subtext">
              Thời gian dự kiến đến: {offer.estimatedArrivalMinutes ?? '—'} phút
            </AppText>
            {offer.note ? (
              <AppText variant="caption" tone="subtext">
                Ghi chú: {offer.note}
              </AppText>
            ) : null}
            <Button
              title="Về danh sách yêu cầu"
              variant="secondary"
              onPress={() => router.replace('/provider')}
              fullWidth
            />
          </Card>
        ) : (
          <Card padding="md" style={styles.card}>
            <AppText variant="h3" tone="error">
              Yêu cầu đã hết hiệu lực
            </AppText>
            <Button
              title="Về Trang chủ"
              variant="secondary"
              onPress={() => router.replace('/provider')}
              fullWidth
            />
          </Card>
        )}
      </View>

      <Modal
        visible={rejectOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setRejectOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalBackdrop}
        >
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.colors.surface, borderRadius: theme.radii.lg },
            ]}
          >
            <AppText variant="h3">Từ chối yêu cầu cứu hộ?</AppText>
            <Input
              label="Lý do từ chối (tùy chọn)"
              placeholder="Ví dụ: Đang bận xử lý xe khác..."
              value={rejectNote}
              onChangeText={setRejectNote}
              maxLength={500}
            />
            <View style={styles.actionsRow}>
              <Button
                title="Giữ lại"
                variant="secondary"
                onPress={() => setRejectOpen(false)}
                style={styles.flex1}
              />
              <Button
                title="Xác nhận từ chối"
                variant="danger"
                loading={rejectMutation.isPending}
                onPress={() => {
                  void handleConfirmReject();
                }}
                style={styles.flex1}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
    paddingBottom: 24,
  },
  card: {
    gap: 10,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  infoList: {
    gap: 6,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  flex1: {
    flex: 1,
  },
  mapWrap: {
    borderWidth: 1,
    overflow: 'hidden',
    marginTop: 4,
  },
  map: {
    height: 210,
  },
  mediaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  mediaThumb: {
    width: 78,
    height: 78,
  },
  videoTile: {
    width: 78,
    height: 78,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  previewBox: {
    borderWidth: 1,
    padding: 10,
  },
  textarea: {
    minHeight: 72,
    textAlignVertical: 'top',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    padding: 16,
    gap: 12,
  },
});
