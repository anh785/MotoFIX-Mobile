import { Feather } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '@/theme';
import { emitTabRefresh, recordActiveTabTap } from '@/utils/tabRefreshBus';

/**
 * Admin Bottom Tab Bar matching MotoFIX-Frontend ADMIN_NAV responsive mobile tabs:
 * 1. Tổng quan (/admin)
 * 2. Xét duyệt (/admin/providers)
 * 3. Tài khoản (/admin/account)
 */
export default function AdminTabsLayout() {
  const { theme } = useAppTheme();
  const insets = useSafeAreaInsets();

  return (
    <Tabs
      screenListeners={({ navigation, route }) => ({
        tabPress: () => {
          if (!navigation.isFocused()) return;
          const key = `admin:${route.name}`;
          if (recordActiveTabTap(key)) {
            emitTabRefresh(key);
          }
        },
      })}
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.colors.primary,
        tabBarInactiveTintColor: theme.colors.subtext,
        tabBarStyle: {
          backgroundColor: theme.colors.surface,
          borderTopColor: theme.colors.border,
          borderTopWidth: 1,
          height: 60 + insets.bottom,
          paddingBottom: Math.max(insets.bottom, 6),
          paddingTop: 6,
        },
        tabBarLabelStyle: {
          fontSize: 12,
          fontWeight: '600',
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Tổng quan',
          tabBarIcon: ({ color, size }) => (
            <Feather
              name="grid"
              size={size - 2}
              color={typeof color === 'string' ? color : theme.colors.subtext}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="providers"
        options={{
          title: 'Xét duyệt',
          tabBarIcon: ({ color, size }) => (
            <Feather
              name="shield"
              size={size - 2}
              color={typeof color === 'string' ? color : theme.colors.subtext}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="account"
        options={{
          title: 'Tài khoản',
          tabBarIcon: ({ color, size }) => (
            <Feather
              name="user"
              size={size - 2}
              color={typeof color === 'string' ? color : theme.colors.subtext}
            />
          ),
        }}
      />
    </Tabs>
  );
}
