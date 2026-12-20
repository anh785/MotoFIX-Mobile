import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { env } from '@/config/env';
import { useChatStore } from '@/features/chat/services/chatStore';
import { useAuthStore } from '@/stores/authStore';
import { resolveActiveRole } from '@/utils/roles';
import { registerPushTokenApi, unregisterPushTokenApi } from '../api/pushTokenApi';
import { useNotificationStore } from '../store/notificationStore';
import {
  isValidExpoPushToken,
  parsePushNotificationData,
  shouldDisplayForegroundNotification,
} from './pushNotificationPure';

let channelsConfigured = false;
let currentRegisteredToken: string | null = null;
let lastRegistrationKey: string | null = null;

export function getCurrentRegisteredPushToken(): string | null {
  return currentRegisteredToken;
}

export function clearCachedPushToken(): void {
  currentRegisteredToken = null;
  lastRegistrationKey = null;
}

export function configureNativePushHandler(): void {
  if (Platform.OS === 'web') return;

  void ensureAndroidChannels().catch(() => {});

  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      const authState = useAuthStore.getState();
      const activeRole = resolveActiveRole(authState.user);
      const data = parsePushNotificationData(notification.request.content.data);
      const seenEventIds = useNotificationStore.getState().seenEventIds;
      const openChatBookingId = useChatStore.getState().openChatBookingId;

      const shouldShow = shouldDisplayForegroundNotification({
        data,
        activeRole,
        seenEventIds,
        openChatBookingId,
      });

      return {
        shouldShowBanner: shouldShow,
        shouldShowList: shouldShow,
        shouldPlaySound: shouldShow,
        shouldSetBadge: false,
      };
    },
  });
}

async function ensureAndroidChannels(): Promise<void> {
  if (Platform.OS !== 'android' || channelsConfigured) {
    return;
  }
  channelsConfigured = true;
  // AndroidNotificationVisibility.PUBLIC = 1
  const publicVisibility = 1 as Notifications.AndroidNotificationVisibility;
  await Promise.all([
    Notifications.deleteNotificationChannelAsync('rescue_offers').catch(() => {}),
    Notifications.deleteNotificationChannelAsync('chat_messages').catch(() => {}),
    Notifications.deleteNotificationChannelAsync('booking_updates').catch(() => {}),
    Notifications.setNotificationChannelAsync('rescue_offers_v2', {
      name: 'Yêu cầu cứu hộ mới',
      // AndroidImportance.MAX = 7 (omit `sound` to use system default notification sound)
      importance: 7 as Notifications.AndroidImportance,
      enableVibrate: true,
      vibrationPattern: [0, 250, 250, 250],
      enableLights: true,
      lightColor: '#2563EB',
      showBadge: true,
      lockscreenVisibility: publicVisibility,
    }),
    Notifications.setNotificationChannelAsync('chat_messages_v2', {
      name: 'Tin nhắn cứu hộ',
      // AndroidImportance.HIGH = 6
      importance: 6 as Notifications.AndroidImportance,
      enableVibrate: true,
      vibrationPattern: [0, 250, 250, 250],
      enableLights: true,
      lightColor: '#F97316',
      showBadge: true,
      lockscreenVisibility: publicVisibility,
    }),
    Notifications.setNotificationChannelAsync('booking_updates_v2', {
      name: 'Cập nhật đơn cứu hộ',
      // AndroidImportance.HIGH = 6
      importance: 6 as Notifications.AndroidImportance,
      enableVibrate: true,
      vibrationPattern: [0, 250, 250, 250],
      enableLights: true,
      lightColor: '#F97316',
      showBadge: true,
      lockscreenVisibility: publicVisibility,
    }),
    Notifications.setNotificationChannelAsync('voice_calls_v1', {
      name: 'Cuộc gọi thoại cứu hộ',
      // AndroidImportance.MAX = 7
      importance: 7 as Notifications.AndroidImportance,
      enableVibrate: true,
      vibrationPattern: [0, 400, 200, 400],
      enableLights: true,
      lightColor: '#16A34A',
      showBadge: true,
      lockscreenVisibility: publicVisibility,
    }),
  ]);
}

export async function registerCurrentDevicePushToken(
  userId: string,
  role: string,
): Promise<string | null> {
  if (Platform.OS === 'web') {
    return null;
  }
  // iOS Simulator does not support APNs; keep Android Emulator FCM registration intact.
  if (Platform.OS === 'ios' && !Device.isDevice) {
    return null;
  }

  const normalizedRole = role.toUpperCase();
  if (normalizedRole !== 'CUSTOMER' && normalizedRole !== 'PROVIDER') {
    return null;
  }

  const sessionKey = `${userId}:${normalizedRole}`;
  if (lastRegistrationKey === sessionKey && currentRegisteredToken) {
    return currentRegisteredToken;
  }

  try {
    await ensureAndroidChannels();

    const existingPerm = await Notifications.getPermissionsAsync();
    let finalStatus = existingPerm.status;
    if (finalStatus !== 'granted') {
      const requested = await Notifications.requestPermissionsAsync();
      finalStatus = requested.status;
    }
    if (finalStatus !== 'granted') {
      return null;
    }

    const tokenResponse = await Notifications.getExpoPushTokenAsync({
      projectId: env.easProjectId,
    });
    const expoPushToken = tokenResponse?.data?.trim() ?? '';
    if (!isValidExpoPushToken(expoPushToken)) {
      return null;
    }

    const platform: 'ANDROID' | 'IOS' = Platform.OS === 'ios' ? 'IOS' : 'ANDROID';
    const deviceId =
      Device.modelId || Device.modelName || `${Platform.OS}-${Device.osVersion ?? 'device'}`;

    await registerPushTokenApi({
      expoPushToken,
      platform,
      deviceId: String(deviceId).slice(0, 128),
    });

    currentRegisteredToken = expoPushToken;
    lastRegistrationKey = sessionKey;
    return expoPushToken;
  } catch (err) {
    if (__DEV__) {
      const msg = err instanceof Error ? err.message : 'Unknown error';
      console.warn(`[Push] Registration skipped: ${msg}`);
    }
    return null;
  }
}

export async function unregisterCurrentDevicePushToken(): Promise<void> {
  const token = currentRegisteredToken;
  clearCachedPushToken();
  if (Platform.OS === 'web' || !token) {
    return;
  }
  try {
    await unregisterPushTokenApi(token);
  } catch {
    // Best-effort cleanup before logout completes
  }
}
