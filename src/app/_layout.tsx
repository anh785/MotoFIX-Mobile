import { QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { queryClient, subscribeAppStateFocus } from '@/api/queryClient';
import { ToastProvider } from '@/components/ui';
import { MotoFixThemeProvider } from '@/theme';

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  useEffect(() => {
    const unsubscribeFocus = subscribeAppStateFocus();
    void SplashScreen.hideAsync();
    return () => {
      unsubscribeFocus();
    };
  }, []);

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <MotoFixThemeProvider initialTheme="customer">
          <ToastProvider>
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
              <Stack.Screen name="+not-found" />
            </Stack>
          </ToastProvider>
        </MotoFixThemeProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
