import { Feather } from '@expo/vector-icons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { normalizeApiError } from '@/api/errorHandler';
import { MotoFixMap } from '@/components/map/MotoFixMap';
import {
  AppText,
  Button,
  Dialog,
  Input,
  LoadingIndicator,
  StatusBadge,
  useToast,
} from '@/components/ui';
import { useAppTheme } from '@/theme';
import type { ProviderApprovalStatus, ProviderProfileResponse } from '@/types/provider';
import { formatBackendDateTime, formatShortBookingCode } from '@/utils/formatters';
import { isValidCoordinate } from '@/utils/safeUrl';
import { getAdminProviderDocumentSignedUrlApi } from '../api/adminApi';
import {
  useApproveProviderMutation,
  useRejectProviderMutation,
} from '../hooks/useAdminProviders';
import {
  REJECT_REASON_MAX_LENGTH,
  rejectProviderSchema,
} from '../schemas/rejectProviderSchema';

const APPROVAL_META: Record<
  ProviderApprovalStatus,
  { label: string; tone: 'warning' | 'success' | 'danger' }
> = {
  PENDING: { label: 'Đang chờ duyệt', tone: 'warning' },
  APPROVED: { label: 'Đã phê duyệt', tone: 'success' },
  REJECTED: { label: 'Bị từ chối', tone: 'danger' },
};

function PrivateKycCard({
  title,
  providerId,
  rawPath,
  docType,
  onZoom,
}: {
  title: string;
  providerId: string;
  rawPath: string | null | undefined;
  docType: 'id-document' | 'business-license';
  onZoom: (uri: string, label: string) => void;
}) {
  const { theme } = useAppTheme();
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const refreshAttemptedRef = useRef(false);

  const isPrivatePath = Boolean(rawPath && rawPath.startsWith('provider-documents/'));

  const loadSignedUrl = useCallback(async () => {
    if (!isPrivatePath) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await getAdminProviderDocumentSignedUrlApi(providerId, docType);
      setSignedUrl(res.url);
    } catch (err) {
      setErrorMsg(normalizeApiError(err).message || 'Không thể tải liên kết tài liệu bảo mật.');
    } finally {
      setLoading(false);
    }
  }, [isPrivatePath, providerId, docType]);

  useEffect(() => {
    refreshAttemptedRef.current = false;
    if (!isPrivatePath) return;
    let cancelled = false;
    void getAdminProviderDocumentSignedUrlApi(providerId, docType)
      .then((res) => {
        if (!cancelled) {
          setSignedUrl(res.url);
          setErrorMsg(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setSignedUrl(null);
          setErrorMsg(normalizeApiError(err).message || 'Không thể tải liên kết tài liệu bảo mật.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isPrivatePath, providerId, docType]);

  if (!rawPath) {
    return (
      <View
        style={[
          styles.docCard,
          { borderColor: theme.colors.border, borderRadius: theme.radii.default },
        ]}
      >
        <AppText variant="bodyMedium" weight={theme.fontWeights.semibold}>
          {title}
        </AppText>
        <AppText variant="caption" tone="subtext">
          Không nộp tài liệu này.
        </AppText>
      </View>
    );
  }

  if (!isPrivatePath) {
    return (
      <View
        style={[
          styles.docCard,
          {
            borderColor: theme.colors.warningBorder,
            backgroundColor: theme.colors.warningLight,
            borderRadius: theme.radii.default,
          },
        ]}
      >
        <AppText variant="bodyMedium" weight={theme.fontWeights.semibold}>
          {title}
        </AppText>
        <AppText variant="caption" style={{ color: theme.colors.warningText }}>
          Đường dẫn giấy tờ thuộc dữ liệu cũ chưa được xác minh qua kho bảo mật — không tự động tải.
        </AppText>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.docCard,
        { borderColor: theme.colors.border, borderRadius: theme.radii.default },
      ]}
    >
      <View style={styles.rowBetween}>
        <AppText variant="bodyMedium" weight={theme.fontWeights.semibold} style={styles.flex1}>
          {title}
        </AppText>
        {signedUrl ? (
          <Button
            title="Phóng to ảnh"
            size="sm"
            variant="secondary"
            onPress={() => onZoom(signedUrl, title)}
          />
        ) : null}
      </View>

      {loading ? (
        <LoadingIndicator message="Đang tải ảnh bảo mật..." />
      ) : errorMsg ? (
        <View style={styles.docError}>
          <AppText variant="caption" tone="error">
            {errorMsg}
          </AppText>
          <Button
            title="Tải lại ảnh bảo mật"
            size="sm"
            variant="secondary"
            onPress={() => {
              refreshAttemptedRef.current = true;
              void loadSignedUrl();
            }}
          />
        </View>
      ) : signedUrl ? (
        <Pressable onPress={() => onZoom(signedUrl, title)}>
          <Image
            source={{ uri: signedUrl }}
            style={[styles.docImage, { borderRadius: theme.radii.sm }]}
            resizeMode="cover"
            onError={() => {
              if (!refreshAttemptedRef.current) {
                refreshAttemptedRef.current = true;
                void loadSignedUrl();
              } else {
                setErrorMsg('Không thể hiển thị ảnh tài liệu.');
              }
            }}
          />
        </Pressable>
      ) : null}
    </View>
  );
}

export interface ProviderReviewModalProps {
  provider: ProviderProfileResponse | null;
  onClose: () => void;
  onRefreshPending: () => void;
  onReconcileNotice?: (message: string) => void;
}

export function ProviderReviewModal({
  provider,
  onClose,
  onRefreshPending,
  onReconcileNotice,
}: ProviderReviewModalProps) {
  const { theme } = useAppTheme();
  const { showToast } = useToast();
  const approveMutation = useApproveProviderMutation();
  const rejectMutation = useRejectProviderMutation();

  const [approveConfirmOpen, setApproveConfirmOpen] = useState(false);
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [zoomState, setZoomState] = useState<{ uri: string; label: string } | null>(null);

  const actionLockRef = useRef(false);

  if (!provider) return null;

  const meta = APPROVAL_META[provider.approvalStatus] ?? {
    label: provider.approvalStatus,
    tone: 'neutral' as const,
  };
  const isPending = provider.approvalStatus === 'PENDING';
  const hasCoords = isValidCoordinate(provider.baseLat, provider.baseLng);

  const handleConfirmApprove = async () => {
    if (actionLockRef.current || approveMutation.isPending) return;
    actionLockRef.current = true;
    setActionError(null);
    try {
      await approveMutation.mutateAsync(provider.id);
      setApproveConfirmOpen(false);
      showToast(
        `Đã phê duyệt hồ sơ "${provider.businessName || formatShortBookingCode(provider.id)}"`,
        'success',
      );
      onClose();
    } catch (err) {
      const apiErr = normalizeApiError(err);
      setApproveConfirmOpen(false);
      setActionError(apiErr.message || 'Không thể phê duyệt hồ sơ lúc này.');
      onRefreshPending();
      onReconcileNotice?.(
        'Trạng thái hồ sơ trên hệ thống vừa thay đổi hoặc gặp lỗi đồng bộ. Danh sách đã được làm mới.',
      );
    } finally {
      actionLockRef.current = false;
    }
  };

  const handleConfirmReject = async () => {
    if (actionLockRef.current || rejectMutation.isPending) return;
    const parsed = rejectProviderSchema.safeParse({ reason: rejectReason });
    if (!parsed.success) {
      setRejectError(parsed.error.issues[0]?.message || 'Vui lòng nhập lý do từ chối hợp lệ.');
      return;
    }

    actionLockRef.current = true;
    setRejectError(null);
    setActionError(null);
    try {
      await rejectMutation.mutateAsync({
        providerId: provider.id,
        reason: parsed.data.reason,
      });
      setRejectModalOpen(false);
      setRejectReason('');
      showToast(
        `Đã từ chối hồ sơ "${provider.businessName || formatShortBookingCode(provider.id)}"`,
        'info',
      );
      onClose();
    } catch (err) {
      const apiErr = normalizeApiError(err);
      setRejectModalOpen(false);
      setActionError(apiErr.message || 'Không thể từ chối hồ sơ lúc này.');
      onRefreshPending();
      onReconcileNotice?.(
        'Trạng thái hồ sơ trên hệ thống vừa thay đổi hoặc gặp lỗi đồng bộ. Danh sách đã được làm mới.',
      );
    } finally {
      actionLockRef.current = false;
    }
  };

  const trimmedReasonLen = rejectReason.trim().length;

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View
          style={[
            styles.modalCard,
            { backgroundColor: theme.colors.surface, borderRadius: theme.radii.lg },
          ]}
        >
          <View style={[styles.header, { borderBottomColor: theme.colors.border }]}>
            <View style={styles.flex1}>
              <View style={styles.headerBadges}>
                <StatusBadge label={meta.label} tone={meta.tone} dot />
                <AppText variant="caption" tone="subtext" weight={theme.fontWeights.bold}>
                  Mã hồ sơ {formatShortBookingCode(provider.id)}
                </AppText>
              </View>
              <AppText variant="h3" numberOfLines={2}>
                {provider.businessName || 'Chưa đặt tên cơ sở'}
              </AppText>
              <AppText variant="caption" tone="subtext">
                Tạo lúc {formatBackendDateTime(provider.createdAt)} · Cập nhật{' '}
                {formatBackendDateTime(provider.updatedAt)}
              </AppText>
            </View>
            <Pressable onPress={onClose} hitSlop={8} accessibilityRole="button" accessibilityLabel="Đóng">
              <Feather name="x" size={22} color={theme.colors.text} />
            </Pressable>
          </View>

          <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
            {actionError ? (
              <View
                style={[
                  styles.banner,
                  {
                    backgroundColor: theme.colors.errorLight,
                    borderColor: theme.colors.errorBorder,
                    borderRadius: theme.radii.default,
                  },
                ]}
              >
                <AppText variant="caption" tone="error">
                  {actionError}
                </AppText>
              </View>
            ) : null}

            {provider.rejectionReason ? (
              <View
                style={[
                  styles.banner,
                  {
                    backgroundColor: theme.colors.warningLight,
                    borderColor: theme.colors.warningBorder,
                    borderRadius: theme.radii.default,
                  },
                ]}
              >
                <AppText variant="caption" style={{ color: theme.colors.warningText }}>
                  Lý do từ chối trước đó: {provider.rejectionReason}
                </AppText>
              </View>
            ) : null}

            <View style={styles.section}>
              <AppText variant="h3">Thông tin cơ sở & phạm vi hoạt động</AppText>
              <AppText variant="body">
                Địa chỉ: {provider.address || 'Chưa có địa chỉ văn bản'}
              </AppText>
              <AppText variant="caption" tone="subtext">
                Tọa độ:{' '}
                {hasCoords
                  ? `${provider.baseLat!.toFixed(5)}, ${provider.baseLng!.toFixed(5)}`
                  : 'Chưa có'}{' '}
                · Bán kính phục vụ: {provider.serviceRadiusKm ?? 5} km
              </AppText>
              <AppText variant="caption" tone="subtext">
                Trạng thái: {provider.isActive ? 'Đang bật nhận đơn' : 'Ngoại tuyến'} · Đánh giá:{' '}
                {provider.ratingCount > 0 && provider.ratingAvg != null
                  ? `${provider.ratingAvg.toFixed(1)} (${provider.ratingCount} lượt)`
                  : 'Chưa có đánh giá'}
              </AppText>

              {hasCoords ? (
                <View
                  style={[
                    styles.mapWrap,
                    { borderColor: theme.colors.border, borderRadius: theme.radii.default },
                  ]}
                >
                  <MotoFixMap
                    marker={{ latitude: provider.baseLat!, longitude: provider.baseLng! }}
                    radiusKm={provider.serviceRadiusKm ?? 5}
                    interactiveMarker={false}
                    style={styles.map}
                  />
                </View>
              ) : (
                <View
                  style={[
                    styles.emptyMap,
                    { borderColor: theme.colors.border, borderRadius: theme.radii.default },
                  ]}
                >
                  <AppText variant="caption" tone="subtext">
                    Không có tọa độ hợp lệ để hiển thị bản đồ.
                  </AppText>
                </View>
              )}
            </View>

            <View style={styles.section}>
              <AppText variant="h3">Giấy tờ xác minh (KYC riêng tư)</AppText>
              <PrivateKycCard
                title="Ảnh CCCD / CMND (Bắt buộc)"
                providerId={provider.id}
                rawPath={provider.idDocumentUrl}
                docType="id-document"
                onZoom={(uri, label) => setZoomState({ uri, label })}
              />
              <PrivateKycCard
                title="Giấy phép kinh doanh (Tùy chọn)"
                providerId={provider.id}
                rawPath={provider.businessLicenseUrl}
                docType="business-license"
                onZoom={(uri, label) => setZoomState({ uri, label })}
              />
            </View>
          </ScrollView>

          <View style={[styles.footer, { borderTopColor: theme.colors.border }]}>
            <Button title="Đóng" variant="secondary" onPress={onClose} style={styles.flex1} />
            {isPending ? (
              <>
                <Button
                  title="Từ chối"
                  variant="danger"
                  onPress={() => {
                    setRejectError(null);
                    setRejectModalOpen(true);
                  }}
                  style={styles.flex1}
                />
                <Button
                  title="Phê duyệt"
                  onPress={() => setApproveConfirmOpen(true)}
                  style={styles.flex1}
                />
              </>
            ) : null}
          </View>
        </View>
      </View>

      <Dialog
        visible={approveConfirmOpen}
        title="Xác nhận phê duyệt hồ sơ"
        description={`Bạn xác nhận phê duyệt cơ sở "${provider.businessName || formatShortBookingCode(provider.id)}"? Người dùng sẽ được cấp quyền Đối tác Thợ ngay sau khi duyệt.`}
        confirmLabel="Phê duyệt hồ sơ"
        cancelLabel="Hủy"
        loading={approveMutation.isPending}
        onConfirm={() => {
          void handleConfirmApprove();
        }}
        onClose={() => setApproveConfirmOpen(false)}
      />

      <Modal
        visible={rejectModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setRejectModalOpen(false)}
      >
        <View style={styles.backdrop}>
          <View
            style={[
              styles.rejectCard,
              { backgroundColor: theme.colors.surface, borderRadius: theme.radii.lg },
            ]}
          >
            <AppText variant="h3">Từ chối hồ sơ thợ sửa xe</AppText>
            <Input
              label="Lý do từ chối *"
              placeholder="Ví dụ: Ảnh CCCD bị mờ hoặc thiếu thông tin địa chỉ cơ sở..."
              value={rejectReason}
              onChangeText={(txt) => {
                setRejectReason(txt);
                if (rejectError) setRejectError(null);
              }}
              multiline
              numberOfLines={3}
              style={styles.textarea}
              error={rejectError ?? undefined}
            />
            <AppText
              variant="caption"
              tone={trimmedReasonLen > REJECT_REASON_MAX_LENGTH ? 'error' : 'subtext'}
              style={styles.charCounter}
            >
              {trimmedReasonLen}/{REJECT_REASON_MAX_LENGTH} ký tự
            </AppText>
            <View style={styles.footerRow}>
              <Button
                title="Hủy"
                variant="secondary"
                onPress={() => setRejectModalOpen(false)}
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
        </View>
      </Modal>

      <Modal
        visible={Boolean(zoomState)}
        transparent
        animationType="fade"
        onRequestClose={() => setZoomState(null)}
      >
        <View style={styles.zoomBackdrop}>
          <View style={styles.zoomHeader}>
            <AppText variant="bodyMedium" style={{ color: theme.colors.white }}>
              {zoomState?.label}
            </AppText>
            <Pressable onPress={() => setZoomState(null)} hitSlop={10}>
              <Feather name="x" size={24} color={theme.colors.white} />
            </Pressable>
          </View>
          {zoomState ? (
            <Image source={{ uri: zoomState.uri }} style={styles.zoomImg} resizeMode="contain" />
          ) : null}
        </View>
      </Modal>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.52)',
    justifyContent: 'center',
    padding: 14,
  },
  modalCard: {
    maxHeight: '90%',
    overflow: 'hidden',
  },
  header: {
    padding: 16,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  headerBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  scroll: {
    maxHeight: 470,
  },
  scrollContent: {
    padding: 16,
    gap: 16,
  },
  banner: {
    borderWidth: 1,
    padding: 10,
  },
  section: {
    gap: 8,
  },
  mapWrap: {
    borderWidth: 1,
    overflow: 'hidden',
  },
  map: {
    height: 210,
  },
  emptyMap: {
    borderWidth: 1,
    borderStyle: 'dashed',
    padding: 18,
    alignItems: 'center',
  },
  docCard: {
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  docError: {
    gap: 8,
  },
  docImage: {
    width: '100%',
    height: 180,
  },
  footer: {
    padding: 14,
    borderTopWidth: 1,
    flexDirection: 'row',
    gap: 8,
  },
  rejectCard: {
    padding: 16,
    gap: 10,
  },
  textarea: {
    minHeight: 80,
    textAlignVertical: 'top',
  },
  charCounter: {
    alignSelf: 'flex-end',
  },
  footerRow: {
    flexDirection: 'row',
    gap: 10,
  },
  zoomBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    justifyContent: 'center',
    padding: 16,
  },
  zoomHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  zoomImg: {
    width: '100%',
    height: '75%',
  },
  flex1: {
    flex: 1,
  },
});
