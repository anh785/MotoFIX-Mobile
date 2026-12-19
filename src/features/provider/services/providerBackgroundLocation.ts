import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import type { RefreshTokenHandler } from '@/api/httpClient';
import { getBackgroundAuthContext, type BackgroundAuthContext } from '@/features/auth/services/tokenStorage';
import type { ProviderLocationResponse } from '@/types/provider';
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
let recoverSession: RefreshTokenHandler | undefined;
let activeUpload: AbortController | null = null;
let taskTransition: Promise<unknown> = Promise.resolve();
let trackingStopped = false;

type ExternalSyncListener = (coord: {
  latitude: number;
  longitude: number;
  accuracyM: number;
  recordedAtMs: number;
}) => void;

let externalSyncListener: ExternalSyncListener | null = null;

export function registerBackgroundSyncListener(listener: ExternalSyncListener | null): void {
  externalSyncListener = listener;
}

export function registerBackgroundAuthRecovery(handler: RefreshTokenHandler): void {
  recoverSession = handler;
}

async function postProviderLocationFromBackground(
  ctx: BackgroundAuthContext,
  sample: BackgroundLocationSample,
  signal: AbortSignal,
): Promise<void> {
  const payload = JSON.stringify({
    latitude: Number(sample.latitude.toFixed(6)),
    longitude: Number(sample.longitude.toFixed(6)),
    accuracyM: sample.accuracy,
    heading: sample.heading != null && sample.heading >= 0 && sample.heading <= 360
      ? sample.heading : null,
    speedMps: sample.speed != null && Number.isFinite(sample.speed) && sample.speed >= 0
      ? sample.speed : null,
    recordedAt: new Date(sample.timestamp).toISOString(),
  });

  const send = (token: string) => fetch(`${ctx.apiBaseUrl}/providers/me/location`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: payload,
    signal,
  });

  let response = await send(ctx.accessToken);
  if (response.status === 401 && !signal.aborted) {
    const latest = await getBackgroundAuthContext();
    if (!latest || latest.userId !== ctx.userId || latest.role !== 'PROVIDER') return;
    if (latest.accessToken === ctx.accessToken) {
      // Share the foreground refresh. A network error keeps tracking eligible for the next fix.
      const outcome = await recoverSession?.();
      if (!outcome?.ok) {
        if (outcome?.reason === 'AUTH_INVALID' && !signal.aborted) await stopBackgroundLocationTask();
        return;
      }
    }
    const refreshed = await getBackgroundAuthContext();
    if (signal.aborted || !refreshed || refreshed.userId !== ctx.userId || refreshed.role !== 'PROVIDER') return;
    response = await send(refreshed.accessToken);
  }

  if (response.status === 403 && !signal.aborted) {
    await stopBackgroundLocationTask();
    return;
  }
  if (!response.ok || signal.aborted) return;

  const saved = (await response.json()) as ProviderLocationResponse;
  if (signal.aborted) return;
  const recordedAtMs = Date.parse(saved.recordedAt);
  if (saved.stale || !Number.isFinite(recordedAtMs)) return;
  lastUploadedSample = {
    latitude: saved.latitude,
    longitude: saved.longitude,
    uploadedAtMs: Date.now(),
    recordedAtMs,
  };
  externalSyncListener?.({
    latitude: saved.latitude,
    longitude: saved.longitude,
    accuracyM: saved.accuracyM,
    recordedAtMs,
  });
}

// Top-level TaskManager definition so headless Android/iOS background launches can handle updates.
if (Platform.OS !== 'web' && typeof TaskManager.defineTask === 'function') {
  TaskManager.defineTask(PROVIDER_BACKGROUND_LOCATION_TASK, async ({ data, error }) => {
    if (error || !data || trackingStopped) {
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
      timestamp: loc.timestamp,
    }));

    const savedOptions = activeMode === 'OFF'
      ? await TaskManager.getTaskOptionsAsync(PROVIDER_BACKGROUND_LOCATION_TASK).catch(() => null)
      : null;
    const modeForFilter = activeMode === 'EN_ROUTE' ||
      (savedOptions && typeof savedOptions === 'object' && 'timeInterval' in savedOptions &&
        savedOptions.timeInterval === BACKGROUND_GPS_PROFILES.EN_ROUTE.timeIntervalMs)
      ? 'EN_ROUTE' : 'IDLE_ONLINE';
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

    if (activeUpload || trackingStopped) return;
    const controller = new AbortController();
    activeUpload = controller;
    const timeout = setTimeout(() => controller.abort(), 25_000);
    try {
      await postProviderLocationFromBackground(ctx, best, controller.signal);
    } catch {
      // No synthetic fix or queued replay. The next native sample retries after recovery.
    } finally {
      clearTimeout(timeout);
      if (activeUpload === controller) activeUpload = null;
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

export function startBackgroundLocationTask(
  mode: Exclude<ProviderGpsMode, 'OFF'>,
): Promise<boolean> {
  const next = taskTransition.then(() => startLocationUpdates(mode));
  taskTransition = next;
  return next;
}

async function startLocationUpdates(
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
      trackingStopped = false;
      return true;
    }

    const profile = BACKGROUND_GPS_PROFILES[mode];
    await Location.startLocationUpdatesAsync(PROVIDER_BACKGROUND_LOCATION_TASK, {
      accuracy: Location.Accuracy.High,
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
    trackingStopped = false;
    return true;
  } catch {
    // Graceful no-op if native TaskManager/ForegroundService is unavailable in older APK
    return false;
  }
}

export function stopBackgroundLocationTask(): Promise<void> {
  trackingStopped = true;
  activeUpload?.abort();
  const next = taskTransition.then(stopLocationUpdates);
  taskTransition = next;
  return next;
}

async function stopLocationUpdates(): Promise<void> {
  trackingStopped = true;
  activeUpload?.abort();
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
