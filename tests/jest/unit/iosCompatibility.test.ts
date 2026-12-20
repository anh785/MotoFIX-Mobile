import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import {
  DEFAULT_ANDROID_API_BASE_URL,
  DEFAULT_IOS_API_BASE_URL,
  isGoogleSignInConfiguredForPlatform,
  normalizePlatformDevUrl,
  resolvePlatformDefaultApiUrl,
} from '@/config/envPure';
import { buildMobileDirectionsCandidates } from '@/features/bookings/utils/navigationLinksPure';
import { registerCurrentDevicePushToken } from '@/features/notifications/services/pushNotificationService';

jest.mock('expo-device', () => ({
  isDevice: false,
  modelId: 'iPhone16,1',
  modelName: 'iPhone 15 Pro Simulator',
  osVersion: '18.0',
}));

jest.mock('expo-notifications', () => ({
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  getExpoPushTokenAsync: jest.fn(),
  setNotificationChannelAsync: jest.fn(),
  deleteNotificationChannelAsync: jest.fn(),
  setNotificationHandler: jest.fn(),
}));

describe('iOS compatibility helpers', () => {
  const originalOs = Platform.OS;

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOs, configurable: true });
    jest.clearAllMocks();
  });

  test('resolvePlatformDefaultApiUrl returns localhost for iOS and 10.0.2.2 for Android', () => {
    expect(resolvePlatformDefaultApiUrl('ios')).toBe(DEFAULT_IOS_API_BASE_URL);
    expect(resolvePlatformDefaultApiUrl('android')).toBe(DEFAULT_ANDROID_API_BASE_URL);
    expect(resolvePlatformDefaultApiUrl('web')).toBe(DEFAULT_ANDROID_API_BASE_URL);
  });

  test('normalizePlatformDevUrl remaps 10.0.2.2 to localhost only on iOS development', () => {
    expect(normalizePlatformDevUrl('http://10.0.2.2:8080/api', 'ios', 'development')).toBe(
      'http://localhost:8080/api',
    );
    expect(normalizePlatformDevUrl('ws://10.0.2.2:8080/ws', 'ios', 'development')).toBe(
      'ws://localhost:8080/ws',
    );
    expect(normalizePlatformDevUrl('http://10.0.2.2:8080/api', 'android', 'development')).toBe(
      'http://10.0.2.2:8080/api',
    );
    expect(normalizePlatformDevUrl('http://10.0.2.2:8080/api', 'ios', 'production')).toBe(
      'http://10.0.2.2:8080/api',
    );
    expect(normalizePlatformDevUrl('https://api.motofix.vn/api', 'ios', 'development')).toBe(
      'https://api.motofix.vn/api',
    );
    expect(normalizePlatformDevUrl('wss://api.motofix.vn/ws', 'ios', 'development')).toBe(
      'wss://api.motofix.vn/ws',
    );
  });

  test('isGoogleSignInConfiguredForPlatform enforces iOS client ID and non-placeholder URL scheme', () => {
    expect(
      isGoogleSignInConfiguredForPlatform('android', {
        webClientId: 'web-client.apps.googleusercontent.com',
        iosClientId: null,
        iosUrlScheme: null,
      }),
    ).toBe(true);

    expect(
      isGoogleSignInConfiguredForPlatform('ios', {
        webClientId: 'web-client.apps.googleusercontent.com',
        iosClientId: null,
        iosUrlScheme: null,
      }),
    ).toBe(false);

    expect(
      isGoogleSignInConfiguredForPlatform('ios', {
        webClientId: 'web-client.apps.googleusercontent.com',
        iosClientId: 'ios-client.apps.googleusercontent.com',
        iosUrlScheme: 'com.googleusercontent.apps.motofix-placeholder',
      }),
    ).toBe(false);

    expect(
      isGoogleSignInConfiguredForPlatform('ios', {
        webClientId: 'web-client.apps.googleusercontent.com',
        iosClientId: 'ios-client.apps.googleusercontent.com',
        iosUrlScheme: 'com.googleusercontent.apps.123456-abcdef',
      }),
    ).toBe(true);

    expect(
      isGoogleSignInConfiguredForPlatform('web', {
        webClientId: 'web-client.apps.googleusercontent.com',
        iosClientId: 'ios-client.apps.googleusercontent.com',
        iosUrlScheme: 'com.googleusercontent.apps.123456-abcdef',
      }),
    ).toBe(false);
  });

  test('buildMobileDirectionsCandidates prefers Apple Maps on iOS and Google Navigation on Android', () => {
    const iosUrls = buildMobileDirectionsCandidates(10.7769, 106.7009, 'ios');
    expect(iosUrls[0]).toBe('maps://?daddr=10.7769,106.7009&dirflg=d');
    expect(iosUrls[1]).toContain('https://www.google.com/maps/dir/');

    const androidUrls = buildMobileDirectionsCandidates(10.7769, 106.7009, 'android');
    expect(androidUrls[0]).toBe('google.navigation:q=10.7769,106.7009');
    expect(androidUrls[1]).toBe('geo:10.7769,106.7009?q=10.7769,106.7009');
    expect(androidUrls[2]).toContain('https://www.google.com/maps/dir/');
  });

  test('registerCurrentDevicePushToken returns null without calling Expo Push on iOS Simulator', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    expect(Device.isDevice).toBe(false);

    const token = await registerCurrentDevicePushToken('user-1', 'CUSTOMER');

    expect(token).toBeNull();
    expect(Notifications.getPermissionsAsync).not.toHaveBeenCalled();
    expect(Notifications.getExpoPushTokenAsync).not.toHaveBeenCalled();
  });
});
