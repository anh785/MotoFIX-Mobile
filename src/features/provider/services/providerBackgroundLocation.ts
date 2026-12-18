import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import {
  clearBackgroundAuthContext,
  clearStoredRefreshToken,
  getBackgroundAuthContext,
  getStoredRefreshToken,
  setBackgroundAuthContext,
  setStoredRefreshToken,
  type BackgroundAuthContext,
} from '@/features/auth/services/tokenStorage';
import {
  BACKGROUND_GPS_PROFILES,
  type BackgroundLocationSample,
  type ProviderGpsMode,
  type UploadedSampleSnapshot,
  selectBestLocationSample,
  shouldUploadBackgroundSample,
} from './providerBackgroundLocationPure';

export const PROVIDER_BACKGROUND_LOCATION_TASK = 'motofix-provider-background-location-v1';

let activeMode: ProviderGpsMode = 'OFF';
let lastUploadedSample: UploadedSampleSnapshot | null = null;
let bgRefreshInFlight: Promise<string | null> | null = null;

type ExternalSyncListener = (coord: {
  latitude: number;
  longitude: number;
  accuracyM: number;
  syncedAtMs: number;
}) => void;

let externalSyncListener: ExternalSyncListener | null = null;

export function registerBackgroundSyncListener(listener: ExternalSyncListener | null): void {
  externalSyncListener = listener;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function refreshTokenForBackground(ctx: BackgroundAuthContext): Promise<string | null> {
  if (bgRefreshInFlight) {
    return bgRefreshInFlight;
  }

  bgRefreshInFlight = (async () => {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const refreshToken = await getStoredRefreshToken();
      if (!refreshToken) {
        return null;
      }

      try {
        const res = await fetch(`${ctx.apiBaseUrl}/mobile/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
        });

        if (res.status === 409 && attempt === 0) {
          await delay(300);
          const latestCtx = await getBackgroundAuthContext();
          if (latestCtx && latestCtx.accessToken !== ctx.accessToken) {
            return latestCtx.accessToken;
          }
          continue;
        }

        if (res.status === 401 || res.status === 403 || res.status === 400) {
          await clearStoredRefreshToken();
          await clearBackgroundAuthContext();
          return null;
        }

        if (!res.ok) {
          return null;
        }

        const data = (await res.json()) as {
          accessToken?: string;
          refreshToken?: string;
        };
        if (!data.accessToken || !data.refreshToken) {
          return null;
        }

        await setStoredRefreshToken(data.refreshToken);
        await setBackgroundAuthContext({
          ...ctx,
          accessToken: data.accessToken,
        });
        return data.accessToken;
      } catch {
        return null;
      }
    }
    return null;
  })().finally(() => {
    bgRefreshInFlight = null;
  });

  return bgRefreshInFlight;
}

async function postProviderLocationFromBackground(
  ctx: BackgroundAuthContext,
  sample: BackgroundLocationSample,
): Promise<'OK' | 'AUTH_REVOKED' | 'FAILED'> {
  const accuracyM = Math.max(1, Math.round((sample.accuracy ?? 25) * 10) / 10);
  const latitude = Number(sample.latitude.toFixed(6));
  const longitude = Number(sample.longitude.toFixed(6));
  const payload = JSON.stringify({
    latitude,
    longitude,
    accuracyM,
    heading: sample.heading != null && Number.isFinite(sample.heading) ? sample.heading : null,
    speedMps: sample.speed != null && Number.isFinite(sample.speed) ? sample.speed : null,
    recordedAt: new Date(sample.timestamp || Date.now()).toISOString(),
  });

  const sendWithToken = async (token: string) =>
    fetch(`${ctx.apiBaseUrl}/providers/me/location`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: payload,
    });

  try {
    let response = await sendWithToken(ctx.accessToken);
    if (response.status === 401) {
      const nextToken = await refreshTokenForBackground(ctx);
      if (!nextToken) {
        return 'AUTH_REVOKED';
      }
      response = await sendWithToken(nextToken);
    }

    if (response.status === 401 || response.status === 403) {
      return 'AUTH_REVOKED';
    }
    if (!response.ok) {
      return 'FAILED';
    }

    const nowMs = Date.now();
    lastUploadedSample = {
      latitude,
      longitude,
      uploadedAtMs: nowMs,
    };
    externalSyncListener?.({
      latitude,
      longitude,
      accuracyM,
      syncedAtMs: nowMs,
    });
    return 'OK';
  } catch {
    return 'FAILED';
  }
}

// Top-level TaskManager definition so headless Android/iOS background launches can handle updates.
if (Platform.OS !== 'web' && typeof TaskManager.defineTask === 'function') {
  TaskManager.defineTask(PROVIDER_BACKGROUND_LOCATION_TASK, async ({ data, error }) => {
    if (error || !data) {
      return;
    }

    const ctx = await getBackgroundAuthContext();
    if (!ctx || ctx.role.toUpperCase() !== 'PROVIDER') {
      await stopBackgroundLocationTask();
      return;
    }

    const rawLocations = (data as { locations?: Location.LocationObject[] }).locations ?? [];
    const samples: BackgroundLocationSample[] = rawLocations.map((loc) => ({
      latitude: loc.coords.latitude,
      longitude: loc.coords.longitude,
      accuracy: loc.coords.accuracy ?? null,
      heading: loc.coords.heading ?? null,
      speed: loc.coords.speed ?? null,
      timestamp: loc.timestamp ?? Date.now(),
    }));

    const modeForFilter: Exclude<ProviderGpsMode, 'OFF'> =
      activeMode === 'EN_ROUTE' ? 'EN_ROUTE' : 'IDLE_ONLINE';
    const profile = BACKGROUND_GPS_PROFILES[modeForFilter];
    const best = selectBestLocationSample(
      samples,
      Date.now(),
      profile.maxAccuracyM,
      profile.maxAgeMs,
    );
    if (!best) {
      return;
    }
    if (!shouldUploadBackgroundSample(best, lastUploadedSample, modeForFilter)) {
      return;
    }

    const outcome = await postProviderLocationFromBackground(ctx, best);
    if (outcome === 'AUTH_REVOKED') {
      await clearBackgroundAuthContext();
      await stopBackgroundLocationTask();
    }
  });
}

export interface BackgroundLocationPermissionStatus {
  foregroundGranted: boolean;
  backgroundGranted: boolean;
  canAskAgain: boolean;
}

export async function getBackgroundLocationStatus(): Promise<BackgroundLocationPermissionStatus> {
  if (Platform.OS === 'web') {
    return { foregroundGranted: false, backgroundGranted: false, canAskAgain: false };
  }
  try {
    const fg = await Location.getForegroundPermissionsAsync();
    if (fg.status !== 'granted') {
      return {
        foregroundGranted: false,
        backgroundGranted: false,
        canAskAgain: fg.canAskAgain ?? true,
      };
    }
    const bg = await Location.getBackgroundPermissionsAsync();
    return {
      foregroundGranted: true,
      backgroundGranted: bg.status === 'granted',
      canAskAgain: bg.canAskAgain ?? true,
    };
  } catch {
    return { foregroundGranted: false, backgroundGranted: false, canAskAgain: true };
  }
}

export async function requestBackgroundLocationPermission(): Promise<BackgroundLocationPermissionStatus> {
  if (Platform.OS === 'web') {
    return { foregroundGranted: false, backgroundGranted: false, canAskAgain: false };
  }
  try {
    let fg = await Location.getForegroundPermissionsAsync();
    if (fg.status !== 'granted') {
      fg = await Location.requestForegroundPermissionsAsync();
    }
    if (fg.status !== 'granted') {
      return {
        foregroundGranted: false,
        backgroundGranted: false,
        canAskAgain: fg.canAskAgain ?? false,
      };
    }

    let bg = await Location.getBackgroundPermissionsAsync();
    if (bg.status !== 'granted') {
      bg = await Location.requestBackgroundPermissionsAsync();
    }
    return {
      foregroundGranted: true,
      backgroundGranted: bg.status === 'granted',
      canAskAgain: bg.canAskAgain ?? false,
    };
  } catch {
    return { foregroundGranted: false, backgroundGranted: false, canAskAgain: false };
  }
}

export async function startBackgroundLocationTask(
  mode: Exclude<ProviderGpsMode, 'OFF'>,
): Promise<boolean> {
  if (Platform.OS === 'web') {
    return false;
  }

  try {
    const status = await getBackgroundLocationStatus();
    if (!status.foregroundGranted || !status.backgroundGranted) {
      return false;
    }

    const alreadyStarted = await Location.hasStartedLocationUpdatesAsync(
      PROVIDER_BACKGROUND_LOCATION_TASK,
    );
    if (alreadyStarted && activeMode === mode) {
      return true;
    }

    const profile = BACKGROUND_GPS_PROFILES[mode];
    await Location.startLocationUpdatesAsync(PROVIDER_BACKGROUND_LOCATION_TASK, {
      accuracy: mode === 'EN_ROUTE' ? Location.Accuracy.High : Location.Accuracy.Balanced,
      timeInterval: profile.timeIntervalMs,
      distanceInterval: profile.distanceIntervalM,
      deferredUpdatesInterval: profile.timeIntervalMs,
      deferredUpdatesDistance: profile.distanceIntervalM,
      showsBackgroundLocationIndicator: true,
      pausesUpdatesAutomatically: false,
      activityType: Location.ActivityType.AutomotiveNavigation,
      foregroundService: {
        notificationTitle:
          mode === 'EN_ROUTE'
            ? 'MotoFix • Đang di chuyển cứu hộ'
            : 'MotoFix • Đang trực nhận đơn cứu hộ',
        notificationBody:
          mode === 'EN_ROUTE'
            ? 'Đang chia sẻ vị trí trực tiếp cho khách hàng.'
            : 'Đang cập nhật vị trí sẵn sàng nhận yêu cầu cứu hộ.',
        notificationColor: '#2563EB',
      },
    });

    activeMode = mode;
    return true;
  } catch {
    // Graceful no-op if native TaskManager/ForegroundService is unavailable in older APK
    return false;
  }
}

export async function stopBackgroundLocationTask(): Promise<void> {
  activeMode = 'OFF';
  lastUploadedSample = null;
  if (Platform.OS === 'web') {
    return;
  }
  try {
    const started = await Location.hasStartedLocationUpdatesAsync(
      PROVIDER_BACKGROUND_LOCATION_TASK,
    );
    if (started) {
      await Location.stopLocationUpdatesAsync(PROVIDER_BACKGROUND_LOCATION_TASK);
    }
  } catch {
    // Ignore cleanup errors when native task is already stopped or unavailable
  }
}
