import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useId, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText, BrandLogo } from '@/components/ui';
import { NotificationBell } from '@/features/notifications/components/NotificationBell';
import { useHeaderOffsetStore } from '@/stores/headerOffsetStore';
import { useAppTheme, type BrandThemeName } from '@/theme';

export interface HeaderProps {
  title?: string;
  subtitle?: string;
  showBrand?: boolean;
  brandTheme?: BrandThemeName;
  showBack?: boolean;
  onBack?: () => void;
  showNotifications?: boolean;
  rightSlot?: ReactNode;
}

export function Header({
  title,
  subtitle,
  showBrand = false,
  brandTheme,
  showBack = false,
  onBack,
  showNotifications = true,
  rightSlot,
}: HeaderProps) {
  const { theme } = useAppTheme();
  const router = useRouter();
  const headerId = useId();

  useEffect(() => {
    return () => {
      useHeaderOffsetStore.getState().unregisterHeader(headerId);
    };
  }, [headerId]);

  const handleBack = () => {
    if (onBack) {
      onBack();
      return;
    }
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  };

  return (
    <View
      onLayout={(evt) => {
        useHeaderOffsetStore.getState().registerHeader(headerId, evt.nativeEvent.layout.height);
      }}
      style={[
        styles.header,
        {
          backgroundColor: theme.colors.white,
          borderBottomColor: theme.colors.border,
        },
      ]}
    >
      <View style={styles.left}>
        {showBack ? (
          <Pressable
            onPress={handleBack}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Quay lại"
            style={[
              styles.backBtn,
              {
                borderColor: theme.colors.border,
                borderRadius: theme.radii.default,
              },
            ]}
          >
            <Feather name="arrow-left" size={18} color={theme.colors.text} />
          </Pressable>
        ) : null}

        {showBrand ? (
          <BrandLogo theme={brandTheme} subtitle={subtitle} />
        ) : (
          <View style={styles.titleBlock}>
            {title ? (
              <AppText variant="h3" numberOfLines={1}>
                {title}
              </AppText>
            ) : null}
            {subtitle ? (
              <AppText variant="caption" tone="subtext" numberOfLines={1}>
                {subtitle}
              </AppText>
            ) : null}
          </View>
        )}
      </View>

      {showNotifications || rightSlot ? (
        <View style={styles.right}>
          {showNotifications ? <NotificationBell /> : null}
          {rightSlot}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    minHeight: 58,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  left: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleBlock: {
    flex: 1,
    gap: 2,
  },
  right: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});
