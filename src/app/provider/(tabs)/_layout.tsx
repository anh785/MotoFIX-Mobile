import { Feather } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '@/theme';
import { emitTabRefresh, recordActiveTabTap } from '@/utils/tabRefreshBus';

/**
 * Provider Bottom Tab Bar matching MotoFIX-Frontend PROVIDER_NAV responsive mobile tabs:
 * 1. Trang chủ (/provider)
 * 2. Đơn của tôi (/provider/bookings)
 * 3. Doanh thu (/provider/revenue)
 * 4. Tài khoản (/provider/account)
 */
export default function ProviderTabsLayout() {
  const { theme } = useAppTheme();
  const insets = useSafeAreaInsets();

  return (
    <Tabs
      screenListeners={({ navigation, route }) => ({
        tabPress: () => {
          if (!navigation.isFocused()) return;
          const key = `provider:${route.name}`;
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
          title: 'Trang chủ',
          tabBarIcon: ({ color, size }) => (
            <Feather
              name="home"
              size={size - 2}
              color={typeof color === 'string' ? color : theme.colors.subtext}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="bookings"
        options={{
          title: 'Đơn của tôi',
          tabBarIcon: ({ color, size }) => (
            <Feather
              name="clipboard"
              size={size - 2}
              color={typeof color === 'string' ? color : theme.colors.subtext}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="revenue"
        options={{
          title: 'Doanh thu',
          tabBarIcon: ({ color, size }) => (
            <Feather
              name="credit-card"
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
