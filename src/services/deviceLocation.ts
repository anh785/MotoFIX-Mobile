import * as Location from 'expo-location';
import { isValidCoordinate } from '@/utils/safeUrl';

export type DeviceLocationSource = 'high' | 'balanced' | 'last_known';

export type DeviceLocationErrorCode =
  | 'SERVICES_DISABLED'
  | 'PERMISSION_DENIED'
  | 'TIMEOUT'
  | 'UNAVAILABLE'
  | 'INVALID_COORDINATES'
  | 'CANCELLED';

export interface DeviceLocationSuccess {
  ok: true;
  latitude: number;
  longitude: number;
  accuracyM: number | null;
  recordedAtMs?: number;
  reportedAccuracyM?: number | null;
  source: DeviceLocationSource;
}

export interface DeviceLocationError {
  ok: false;
  code: DeviceLocationErrorCode;
  canAskAgain?: boolean;
  message: string;
}

export type DeviceLocationResult = DeviceLocationSuccess | DeviceLocationError;

export interface RawLocationPosition {
  coords: {
    latitude: number;
    longitude: number;
    accuracy?: number | null;
  };
  timestamp?: number;
}

export interface LocationPermissionResult {
  status: string;
  canAskAgain?: boolean;
}

export interface DeviceLocationAdapter {
  hasServicesEnabledAsync: () => Promise<boolean>;
  getForegroundPermissionsAsync: () => Promise<LocationPermissionResult>;
  requestForegroundPermissionsAsync: () => Promise<LocationPermissionResult>;
  getCurrentPositionAsync: (options: { accuracy: number }) => Promise<RawLocationPosition>;
  getLastKnownPositionAsync: (options?: {
    maxAge?: number;
    requiredAccuracy?: number;
  }) => Promise<RawLocationPosition | null>;
}

export interface AcquireLocationOptions {
  signal?: AbortSignal;
  highTimeoutMs?: number;
  balancedTimeoutMs?: number;
  lastKnownMaxAgeMs?: number;
  lastKnownMaxAccuracyM?: number;
  nowMs?: () => number;
}

const DEFAULT_HIGH_TIMEOUT_MS = 8_000;
const DEFAULT_BALANCED_TIMEOUT_MS = 5_000;
const DEFAULT_LAST_KNOWN_MAX_AGE_MS = 120_000;
const DEFAULT_LAST_KNOWN_MAX_ACCURACY_M = 500;

class LocationTimeoutError extends Error {
  constructor() {
    super('Location request timed out');
    this.name = 'LocationTimeoutError';
  }
}

class LocationCancelledError extends Error {
  constructor() {
    super('Location request cancelled');
    this.name = 'LocationCancelledError';
  }
}

function cancelledResult(): DeviceLocationError {
  return {
    ok: false,
    code: 'CANCELLED',
    message: '',
  };
}

async function withTimeoutAndSignal<T>(
  promise: Promise<T>,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<T> {
  if (signal?.aborted) {
    throw new LocationCancelledError();
  }

  let timer: ReturnType<typeof setTimeout> | null = null;
  let onAbort: (() => void) | null = null;

  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new LocationTimeoutError()), timeoutMs);
        if (signal) {
          onAbort = () => reject(new LocationCancelledError());
          signal.addEventListener('abort', onAbort, { once: true });
        }
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
    if (signal && onAbort) {
      signal.removeEventListener('abort', onAbort);
    }
  }
}

function normalizePosition(
  pos: RawLocationPosition,
  source: DeviceLocationSource,
): DeviceLocationResult {
  const lat = Number(pos.coords.latitude.toFixed(6));
  const lng = Number(pos.coords.longitude.toFixed(6));
  if (!isValidCoordinate(lat, lng)) {
    return {
      ok: false,
      code: 'INVALID_COORDINATES',
      message: 'Tọa độ GPS nhận được không hợp lệ.',
    };
  }
  const acc =
    typeof pos.coords.accuracy === 'number' && Number.isFinite(pos.coords.accuracy)
      ? Math.round(pos.coords.accuracy)
      : null;

  return {
    ok: true,
    latitude: lat,
    longitude: lng,
    accuracyM: acc,
    ...(pos.timestamp != null && Number.isFinite(pos.timestamp) ? {
      recordedAtMs: pos.timestamp,
      reportedAccuracyM: pos.coords.accuracy ?? null,
    } : {}),
    source,
  };
}

/**
 * Cancellable, testable location acquisition pipeline:
 * 1. Verify Location Services enabled.
 * 2. Check/request foreground permission (preserves canAskAgain).
 * 3. Attempt Accuracy.High with timeout (Android GNSS / emulator geo fix).
 * 4. Fallback to Accuracy.Balanced with timeout (Android 12+ Approximate-only / Wi-Fi).
 * 5. Fallback to fresh getLastKnownPositionAsync (<= 120s, <= 500m).
 * Stops immediately if aborted via AbortSignal and never returns hardcoded coordinates.
 */
export async function acquireDeviceLocation(
  adapter: DeviceLocationAdapter,
  options: AcquireLocationOptions = {},
): Promise<DeviceLocationResult> {
  const { signal } = options;
  const highTimeoutMs = options.highTimeoutMs ?? DEFAULT_HIGH_TIMEOUT_MS;
  const balancedTimeoutMs = options.balancedTimeoutMs ?? DEFAULT_BALANCED_TIMEOUT_MS;
  const lastKnownMaxAgeMs = options.lastKnownMaxAgeMs ?? DEFAULT_LAST_KNOWN_MAX_AGE_MS;
  const lastKnownMaxAccuracyM = options.lastKnownMaxAccuracyM ?? DEFAULT_LAST_KNOWN_MAX_ACCURACY_M;
  const nowMs = options.nowMs ?? Date.now;

  if (signal?.aborted) return cancelledResult();

  const servicesEnabled = await adapter.hasServicesEnabledAsync();
  if (signal?.aborted) return cancelledResult();
  if (!servicesEnabled) {
    return {
      ok: false,
      code: 'SERVICES_DISABLED',
      message:
        'Dịch vụ vị trí (GPS) đang tắt. Vui lòng bật GPS trên thiết bị hoặc chọn vị trí thủ công trên bản đồ.',
    };
  }

  let perm = await adapter.getForegroundPermissionsAsync();
  if (signal?.aborted) return cancelledResult();
  if (perm.status !== 'granted') {
    perm = await adapter.requestForegroundPermissionsAsync();
    if (signal?.aborted) return cancelledResult();
  }
  if (perm.status !== 'granted') {
    return {
      ok: false,
      code: 'PERMISSION_DENIED',
      canAskAgain: perm.canAskAgain,
      message:
        'Bạn chưa cấp quyền truy cập vị trí cho MotoFix. Bạn vẫn có thể tìm kiếm địa chỉ hoặc chạm lên bản đồ.',
    };
  }

  let sawTimeout = false;

  try {
    const highPos = await withTimeoutAndSignal(
      adapter.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
      highTimeoutMs,
      signal,
    );
    const normalized = normalizePosition(highPos, 'high');
    if (normalized.ok) return normalized;
  } catch (err) {
    if (err instanceof LocationCancelledError || signal?.aborted) {
      return cancelledResult();
    }
    if (err instanceof LocationTimeoutError) {
      sawTimeout = true;
    }
  }

  if (signal?.aborted) return cancelledResult();

  try {
    const balancedPos = await withTimeoutAndSignal(
      adapter.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      balancedTimeoutMs,
      signal,
    );
    const normalized = normalizePosition(balancedPos, 'balanced');
    if (normalized.ok) return normalized;
  } catch (err) {
    if (err instanceof LocationCancelledError || signal?.aborted) {
      return cancelledResult();
    }
    if (err instanceof LocationTimeoutError) {
      sawTimeout = true;
    }
  }

  if (signal?.aborted) return cancelledResult();

  try {
    const lastKnown = await withTimeoutAndSignal(
      adapter.getLastKnownPositionAsync({
        maxAge: lastKnownMaxAgeMs,
        requiredAccuracy: lastKnownMaxAccuracyM,
      }),
      2_000,
      signal,
    );
    if (lastKnown) {
      const ageOk =
        typeof lastKnown.timestamp !== 'number' ||
        nowMs() - lastKnown.timestamp <= lastKnownMaxAgeMs;
      const accOk =
        typeof lastKnown.coords.accuracy !== 'number' ||
        lastKnown.coords.accuracy <= lastKnownMaxAccuracyM;

      if (ageOk && accOk) {
        const normalized = normalizePosition(lastKnown, 'last_known');
        if (normalized.ok) return normalized;
      }
    }
  } catch (err) {
    if (err instanceof LocationCancelledError || signal?.aborted) {
      return cancelledResult();
    }
  }

  if (sawTimeout) {
    return {
      ok: false,
      code: 'TIMEOUT',
      message:
        'Hết thời gian chờ tín hiệu GPS. Vui lòng thử lại ở nơi thoáng hơn hoặc tìm kiếm địa chỉ thủ công.',
    };
  }

  return {
    ok: false,
    code: 'UNAVAILABLE',
    message:
      'Không thể lấy vị trí GPS hiện tại. Vui lòng thử lại hoặc tìm kiếm địa chỉ thủ công trên bản đồ.',
  };
}

export async function getCurrentDeviceLocation(
  options?: AcquireLocationOptions,
): Promise<DeviceLocationResult> {
  return acquireDeviceLocation(
    {
      hasServicesEnabledAsync: () => Location.hasServicesEnabledAsync(),
      getForegroundPermissionsAsync: () => Location.getForegroundPermissionsAsync(),
      requestForegroundPermissionsAsync: () => Location.requestForegroundPermissionsAsync(),
      getCurrentPositionAsync: (opts) => Location.getCurrentPositionAsync(opts),
      getLastKnownPositionAsync: (opts) => Location.getLastKnownPositionAsync(opts),
    },
    options,
  );
}
