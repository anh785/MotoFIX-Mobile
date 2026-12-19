import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback, useRef, useState, type ComponentProps } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { normalizeApiError } from '@/api/errorHandler';
import { Header, Screen, type ScreenScrollRef } from '@/components/layout';
import {
  AppText,
  Avatar,
  Card,
  Dialog,
  Divider,
  ErrorState,
  LoadingIndicator,
  StatusBadge,
  useToast,
} from '@/components/ui';
import { useProviderProfile } from '@/features/provider/hooks/useProviderData';
import { useVehicles } from '@/features/vehicles/hooks/useVehicles';
import { useAuthStore } from '@/stores/authStore';
import { useAppTheme } from '@/theme';
import { getRoleLabel, resolveActiveRole } from '@/utils/roles';
import { useTabDoubleTapRefresh } from '@/utils/tabRefreshBus';
import { RoleSwitchCard } from '../components/RoleSwitchCard';
import { useCurrentUserProfile } from '../hooks/useCurrentUserProfile';
import { performLogout } from '../services/sessionManager';

type FeatherIconName = ComponentProps<typeof Feather>['name'];

interface MenuRowProps {
  icon: FeatherIconName;
  title: string;
  description: string;
  onPress: () => void;
  danger?: boolean;
  testID?: string;
}

function MenuRow({ icon, title, description, onPress, danger = false, testID }: MenuRowProps) {
  const { theme } = useAppTheme();

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={({ pressed }) => [
        styles.menuItem,
        pressed && { backgroundColor: theme.colors.gray },
      ]}
    >
      <View
        style={[
          styles.menuIconBox,
          {
            backgroundColor: danger ? theme.colors.errorLight : theme.colors.primaryLight,
            borderRadius: theme.radii.default,
          },
        ]}
      >
        <Feather
          name={icon}
          size={18}
          color={danger ? theme.colors.error : theme.colors.primary}
        />
      </View>

      <View style={styles.menuText}>
        <AppText
          variant="bodyMedium"
          weight={theme.fontWeights.semibold}
          tone={danger ? 'error' : 'default'}
        >
          {title}
        </AppText>
        <AppText variant="caption" tone="subtext">
          {description}
        </AppText>
      </View>

      <Feather name="chevron-right" size={18} color={theme.colors.subtext} />
    </Pressable>
  );
}

/**
 * Shared Account screen for CUSTOMER, PROVIDER, and ADMIN workspaces.
 * Mirrors MotoFIX-Frontend AccountPage.tsx responsive mobile layout without Web Footer.
 */
export interface AccountScreenProps {
  inTabBar?: boolean;
}

export function AccountScreen({ inTabBar = false }: AccountScreenProps = {}) {
  const { theme, themeName } = useAppTheme();
  const { showToast } = useToast();
  const router = useRouter();
  const scrollRef = useRef<ScreenScrollRef | null>(null);
  const sessionUser = useAuthStore((state) => state.user);
  const { data: profile, isLoading, isError, error, refetch } = useCurrentUserProfile();

  const activeRole = resolveActiveRole(profile ?? sessionUser);
  const isCustomer = activeRole === 'CUSTOMER';
  const isProvider = activeRole === 'PROVIDER';
  const isAdmin = activeRole === 'ADMIN';

  const { data: vehicles = [] } = useVehicles(isCustomer);
  const { data: providerProfile } = useProviderProfile(isCustomer || isProvider);

  const [logoutOpen, setLogoutOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const workspaceSubtitle = isAdmin
    ? 'QUẢN TRỊ VIÊN'
    : isProvider
      ? 'ĐỐI TÁC THỢ'
      : 'KHÁCH HÀNG';

  const displayName =
    (isProvider ? providerProfile?.businessName : null) ||
    profile?.fullName ||
    sessionUser?.fullName ||
    'Tài khoản MotoFix';
  const contactLine = [profile?.phone, profile?.email || sessionUser?.email]
    .filter(Boolean)
    .join(' · ');

  const openProfile = () => {
    if (isAdmin) router.push('/admin/profile');
    else if (isProvider) router.push('/provider/profile');
    else router.push('/customer/profile');
  };

  const openChangePassword = () => {
    if (isAdmin) router.push('/admin/change-password');
    else if (isProvider) router.push('/provider/change-password');
    else router.push('/customer/change-password');
  };

  const openInfo = (topic: 'about' | 'terms' | 'privacy' | 'helpcenter' | 'faq' | 'contact') => {
    if (isProvider) {
      router.push({ pathname: '/provider/info/[topic]', params: { topic } });
    } else {
      router.push({ pathname: '/customer/info/[topic]', params: { topic } });
    }
  };

  const handleLogoutConfirm = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await performLogout();
      setLogoutOpen(false);
      showToast('Đã đăng xuất', 'success');
      router.replace('/login');
    } catch (err) {
      setLogoutOpen(false);
      const apiErr = normalizeApiError(err);
      showToast(apiErr.message || 'Không thể đăng xuất lúc này.', 'error');
    } finally {
      setLoggingOut(false);
    }
  };

  const accountTabKey = inTabBar && activeRole ? `${activeRole.toLowerCase()}:account` : null;
  const handleDoubleTapRefresh = useCallback(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: true });
    void refetch();
  }, [refetch]);
  useTabDoubleTapRefresh(accountTabKey, handleDoubleTapRefresh);

  return (
    <Screen
      edges={inTabBar ? ['top', 'left', 'right'] : ['top', 'bottom', 'left', 'right']}
      scrollRef={scrollRef}
      header={<Header showBrand brandTheme={themeName} subtitle={workspaceSubtitle} />}
    >
      <View testID="account-screen" style={styles.container}>
        <View style={styles.pageHead}>
          <AppText variant="h1">Tài khoản</AppText>
          <AppText variant="body" tone="subtext">
            Thông tin và các tiện ích của bạn.
          </AppText>
        </View>

        {isLoading ? (
          <Card padding="md">
            <LoadingIndicator message="Đang tải thông tin tài khoản..." />
          </Card>
        ) : isError ? (
          <Card padding="md">
            <ErrorState
              title="Không thể tải thông tin tài khoản"
              description={normalizeApiError(error).message}
              onRetry={() => {
                void refetch();
              }}
            />
          </Card>
        ) : (
          <Card padding="md" style={styles.heroCard}>
            <Avatar name={displayName} src={profile?.avatarUrl} size="lg" />
            <View style={styles.heroMeta}>
              <AppText variant="h3" numberOfLines={1}>
                {displayName}
              </AppText>
              <AppText variant="caption" tone="subtext" numberOfLines={2}>
                {contactLine}
              </AppText>
              <View style={styles.badgeRow}>
                <StatusBadge label={getRoleLabel(activeRole)} tone="primary" dot />
                {isProvider && providerProfile && providerProfile.approvalStatus !== 'APPROVED' ? (
                  <StatusBadge
                    label={providerProfile.approvalStatus === 'REJECTED' ? 'Bị từ chối' : 'Chờ duyệt'}
                    tone={providerProfile.approvalStatus === 'REJECTED' ? 'danger' : 'warning'}
                  />
                ) : null}
              </View>
            </View>
            <Pressable
              onPress={openProfile}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Chỉnh sửa hồ sơ"
              style={[
                styles.editBtn,
                {
                  borderColor: theme.colors.border,
                  borderRadius: theme.radii.default,
                },
              ]}
            >
              <Feather name="edit-2" size={16} color={theme.colors.text} />
            </Pressable>
          </Card>
        )}

        <RoleSwitchCard
          rolesOverride={profile?.roles ?? sessionUser?.roles}
          currentRoleOverride={profile?.currentRole ?? sessionUser?.currentRole}
        />

        <Card padding="none" style={styles.menuCard}>
          <View style={styles.groupHeader}>
            <AppText variant="label" tone="subtext">
              CÁ NHÂN
            </AppText>
          </View>

          <MenuRow
            icon="user"
            title="Thông tin cá nhân"
            description="Chỉnh sửa hồ sơ và ảnh đại diện"
            onPress={openProfile}
          />
          <Divider />

          {isCustomer ? (
            <>
              <MenuRow
                icon="truck"
                title="Xe của tôi"
                description={`${vehicles.length} xe đã lưu · thêm, sửa, xóa`}
                onPress={() => router.push('/customer/vehicles')}
              />
              <Divider />
              <MenuRow
                icon="tool"
                title={providerProfile ? 'Hồ sơ thợ sửa xe' : 'Đăng ký làm thợ sửa xe'}
                description={
                  providerProfile
                    ? providerProfile.approvalStatus === 'APPROVED'
                      ? 'Đã duyệt · có thể chuyển sang chế độ Thợ'
                      : providerProfile.approvalStatus === 'REJECTED'
                        ? 'Bị từ chối · xem lý do và cập nhật hồ sơ'
                        : 'Đang chờ Admin xét duyệt hồ sơ'
                    : 'Gửi hồ sơ cơ sở và giấy tờ xác minh KYC'
                }
                onPress={() => router.push('/customer/provider-register')}
              />
              <Divider />
            </>
          ) : null}

          {isProvider ? (
            <>
              <MenuRow
                icon="tool"
                title="Hồ sơ thợ sửa xe"
                description={
                  providerProfile
                    ? `${providerProfile.businessName || 'Cơ sở sửa xe'} · Bán kính ${providerProfile.serviceRadiusKm ?? 5} km`
                    : 'Thiết lập thông tin cơ sở và tài liệu KYC'
                }
                onPress={() => router.push('/provider/provider-profile')}
              />
              <Divider />
              {providerProfile ? (
                <>
                  <MenuRow
                    icon="star"
                    title="Đánh giá khách hàng"
                    description={`${(providerProfile.ratingAvg ?? 0).toFixed(1)} / 5.0 · ${providerProfile.ratingCount} lượt đánh giá`}
                    onPress={() => router.push('/provider/reviews')}
                  />
                  <Divider />
                </>
              ) : null}
            </>
          ) : null}

          <MenuRow
            icon="key"
            title="Đổi mật khẩu"
            description="Cập nhật mật khẩu bảo vệ tài khoản MotoFix"
            onPress={openChangePassword}
          />

          {!isAdmin ? (
            <>
              <Divider />
              <View style={styles.groupHeader}>
                <AppText variant="label" tone="subtext">
                  HỖ TRỢ & THÔNG TIN
                </AppText>
              </View>

              <MenuRow
                icon="info"
                title="Giới thiệu MotoFix"
                description="Thông tin nền tảng cứu hộ xe máy lưu động"
                onPress={() => openInfo('about')}
              />
              <Divider />

              <MenuRow
                icon="file-text"
                title="Điều khoản sử dụng"
                description="Phạm vi dịch vụ, báo giá, thanh toán và hủy đơn"
                onPress={() => openInfo('terms')}
              />
              <Divider />

              <MenuRow
                icon="shield"
                title="Chính sách bảo mật"
                description="Quy định bảo mật thông tin tài khoản và dữ liệu"
                onPress={() => openInfo('privacy')}
              />
              <Divider />

              <MenuRow
                icon="life-buoy"
                title="Trung tâm trợ giúp"
                description="Hướng dẫn gửi cứu hộ, báo giá và quản lý xe"
                onPress={() => openInfo('helpcenter')}
              />
              <Divider />

              <MenuRow
                icon="help-circle"
                title="Câu hỏi thường gặp"
                description="Giải đáp nhanh các thắc mắc phổ biến"
                onPress={() => openInfo('faq')}
              />
              <Divider />

              <MenuRow
                icon="phone"
                title="Liên hệ hỗ trợ"
                description="Hotline 24/7, email và địa chỉ hỗ trợ MotoFix"
                onPress={() => openInfo('contact')}
              />
            </>
          ) : null}

          <Divider />
          <MenuRow
            testID="account-logout-btn"
            icon="log-out"
            title="Đăng xuất"
            description="Kết thúc phiên đăng nhập trên thiết bị này"
            danger
            onPress={() => setLogoutOpen(true)}
          />
        </Card>
      </View>

      <Dialog
        visible={logoutOpen}
        title="Đăng xuất tài khoản"
        description="Bạn có chắc chắn muốn kết thúc phiên đăng nhập hiện tại trên MotoFix?"
        confirmLabel="Đăng xuất"
        cancelLabel="Ở lại"
        confirmVariant="danger"
        loading={loggingOut}
        onConfirm={() => {
          void handleLogoutConfirm();
        }}
        onClose={() => setLogoutOpen(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 16,
    paddingBottom: 16,
  },
  pageHead: {
    gap: 4,
  },
  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  heroMeta: {
    flex: 1,
    gap: 5,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  editBtn: {
    width: 36,
    height: 36,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  menuCard: {
    overflow: 'hidden',
  },
  groupHeader: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 8,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  menuIconBox: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  menuText: {
    flex: 1,
    gap: 2,
  },
});
