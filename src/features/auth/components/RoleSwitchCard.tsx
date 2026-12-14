import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { normalizeApiError } from '@/api/errorHandler';
import { AppText, Button, useToast } from '@/components/ui';
import { useAuthStore } from '@/stores/authStore';
import { useAppTheme } from '@/theme';
import type { SwitchableRole } from '@/types/auth';
import { extractUserRoles, getDefaultRouteForRole, resolveActiveRole } from '@/utils/roles';
import { performSwitchRole } from '../services/sessionManager';

export interface RoleSwitchCardProps {
  rolesOverride?: string[];
  currentRoleOverride?: string | null;
}

/**
 * Ported directly from MotoFIX-Frontend/src/features/auth/components/RoleSwitchCard.tsx
 */
export function RoleSwitchCard({ rolesOverride, currentRoleOverride }: RoleSwitchCardProps) {
  const { theme } = useAppTheme();
  const { showToast } = useToast();
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const [switching, setSwitching] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);

  const effectiveRoles = rolesOverride ?? user?.roles ?? [];
  const effectiveCurrentRole = currentRoleOverride ?? user?.currentRole ?? null;
  const activeRole = resolveActiveRole({
    roles: effectiveRoles,
    currentRole: effectiveCurrentRole,
  });

  if (activeRole !== 'CUSTOMER' && activeRole !== 'PROVIDER') {
    return null;
  }

  const normalizedRoles = extractUserRoles({
    roles: effectiveRoles,
    currentRole: effectiveCurrentRole,
  });
  const canSwitchToProvider = normalizedRoles.includes('PROVIDER');
  const targetRole: SwitchableRole = activeRole === 'CUSTOMER' ? 'PROVIDER' : 'CUSTOMER';
  const eligible = activeRole === 'PROVIDER' || canSwitchToProvider;

  if (!eligible) {
    return null;
  }

  const handleSwitch = async () => {
    if (switching) return;
    setSwitching(true);
    setSwitchError(null);

    try {
      await performSwitchRole(targetRole);
      showToast(
        targetRole === 'PROVIDER'
          ? 'Đã chuyển sang không gian Thợ sửa xe'
          : 'Đã chuyển sang không gian Khách hàng',
        'success',
      );
      router.replace(getDefaultRouteForRole(targetRole));
    } catch (error) {
      const apiError = normalizeApiError(error);
      setSwitchError(apiError.message);
    } finally {
      setSwitching(false);
    }
  };

  return (
    <View style={styles.wrap}>
      <View
        style={[
          styles.box,
          {
            backgroundColor: theme.colors.primaryLight,
            borderColor: theme.colors.primaryBorder,
            borderRadius: theme.radii.md,
          },
        ]}
      >
        <View style={styles.topRow}>
          <View
            style={[
              styles.iconBox,
              {
                backgroundColor: theme.colors.white,
                borderRadius: theme.radii.default,
              },
            ]}
          >
            <Feather name="refresh-cw" size={20} color={theme.colors.primary} />
          </View>

          <View style={styles.copy}>
            <AppText variant="bodyMedium" weight={theme.fontWeights.bold}>
              {activeRole === 'CUSTOMER' ? 'Chế độ Khách hàng' : 'Chế độ Đối tác Thợ sửa xe'}
            </AppText>
            <AppText variant="caption" tone="subtext">
              {activeRole === 'CUSTOMER'
                ? 'Chuyển sang giao diện Đối tác Thợ để nhận yêu cầu cứu hộ.'
                : 'Chuyển về giao diện Khách hàng khi bạn cần đặt cứu hộ.'}
            </AppText>
          </View>
        </View>

        <Button
          title={targetRole === 'PROVIDER' ? 'Sang chế độ Thợ' : 'Sang Khách hàng'}
          variant="secondary"
          size="sm"
          fullWidth
          loading={switching}
          rightIcon={<Feather name="arrow-right" size={14} color={theme.colors.primaryDark} />}
          onPress={() => {
            void handleSwitch();
          }}
        />
      </View>

      {switchError ? (
        <View
          accessibilityRole="alert"
          style={[
            styles.errorBox,
            {
              backgroundColor: theme.colors.errorLight,
              borderColor: theme.colors.errorBorder,
              borderRadius: theme.radii.default,
            },
          ]}
        >
          <Feather name="alert-circle" size={16} color={theme.colors.error} />
          <AppText variant="caption" tone="error" style={styles.errorText}>
            {switchError}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 8,
  },
  box: {
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  iconBox: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  copy: {
    flex: 1,
    gap: 3,
  },
  errorBox: {
    borderWidth: 1,
    padding: 10,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  errorText: {
    flex: 1,
  },
});
