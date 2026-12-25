// Top-level import ensures TaskManager.defineTask runs on headless background launches
import '@/features/provider/services/providerBackgroundLocation';
import NetInfo from '@react-native-community/netinfo';
import { onlineManager, QueryClientProvider } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { DevSettings } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { registerOfflineDetector } from '@/api/errorHandler';
import { queryClient, subscribeAppStateFocus } from '@/api/queryClient';
import { AppErrorBoundary } from '@/components/error/AppErrorBoundary';
import { OfflineBanner, ToastProvider } from '@/components/ui';
import { bootstrapSession } from '@/features/auth/services/sessionManager';
import { usePushNotifications } from '@/features/notifications/hooks/usePushNotifications';
import { VoiceCallProvider } from '@/features/voice/context/VoiceCallProvider';
import {
  initSentry,
  isSentryDevToolsEnabled,
  wrapRootWithSentry,
} from '@/monitoring/sentry';
import { wsClient } from '@/services/wsClient';
import { useAuthStore } from '@/stores/authStore';
import { useNetworkStore } from '@/stores/networkStore';
import { MotoFixThemeProvider } from '@/theme';

function PushNotificationBridge() {
  usePushNotifications();
  return null;
}

initSentry();
void SplashScreen.preventAutoHideAsync();

let devSentryMenuRegistered = false;

function RootLayout() {
  useEffect(() => {
    let isDeviceOffline = false;
    registerOfflineDetector(() => isDeviceOffline);

    const unsubscribeNetInfo = NetInfo.addEventListener((state) => {
      // Use isConnected (not isInternetReachable) so local/dev LAN or Emulator Wi-Fi
      // without Google connectivity-check ping never falsely pauses TanStack Query mutations.
      const online = state.isConnected !== false;
      const wasOfflineNow = isDeviceOffline;
      isDeviceOffline = !online;
      onlineManager.setOnline(online);
      useNetworkStore.getState().setOnline(online);
      if (online && wasOfflineNow) {
        void queryClient.invalidateQueries({ refetchType: 'active' });
        if (useAuthStore.getState().status === 'authenticated') {
          wsClient.connect();
        }
      }
    });

    const unsubscribeFocus = subscribeAppStateFocus();
    void bootstrapSession().finally(() => {
      void SplashScreen.hideAsync();
    });

    if (
      !devSentryMenuRegistered &&
      isSentryDevToolsEnabled() &&
      typeof DevSettings?.addMenuItem === 'function'
    ) {
      devSentryMenuRegistered = true;
      try {
        DevSettings.addMenuItem('Kiểm thử Sentry & Error Boundary', () => {
          router.push('/dev-sentry' as never);
        });
      } catch {
        // Ignore DevSettings failures in unsupported environments
      }
    }

    return () => {
      unsubscribeNetInfo();
      unsubscribeFocus();
      registerOfflineDetector(null);
    };
  }, []);

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <MotoFixThemeProvider initialTheme="customer">
          <AppErrorBoundary boundaryName="RootLayout">
            <ToastProvider>
              <VoiceCallProvider>
                <PushNotificationBridge />
                <OfflineBanner />
                <StatusBar style="dark" />
                <Stack
                  screenOptions={{
                    headerShown: false,
                    animation: 'slide_from_right',
                  }}
                >
                  <Stack.Screen name="index" />
                  <Stack.Screen name="(auth)" />
                  <Stack.Screen name="customer" />
                  <Stack.Screen name="provider" />
                  <Stack.Screen name="admin" />
                  <Stack.Screen name="forbidden" />
                  <Stack.Screen name="dev-sentry" />
                  <Stack.Screen name="+not-found" />
                </Stack>
              </VoiceCallProvider>
            </ToastProvider>
          </AppErrorBoundary>
        </MotoFixThemeProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

export default wrapRootWithSentry(RootLayout);
