export type ProviderGpsMode = 'OFF' | 'IDLE_ONLINE' | 'EN_ROUTE';
export const PROVIDER_GPS_MAX_AGE_MS = 300_000;
export const PROVIDER_GPS_MAX_ACCURACY_M = 200;

export interface BackgroundGpsProfile {
  mode: Exclude<ProviderGpsMode, 'OFF'>;
  timeIntervalMs: number;
  distanceIntervalM: number;
  minUploadIntervalMs: number;
  minMoveDistanceM: number;
  maxAccuracyM: number;
  maxAgeMs: number;
}

export const BACKGROUND_GPS_PROFILES: Record<
  Exclude<ProviderGpsMode, 'OFF'>,
  BackgroundGpsProfile
> = {
  IDLE_ONLINE: {
    mode: 'IDLE_ONLINE',
    timeIntervalMs: 30_000,
    distanceIntervalM: 0,
    minUploadIntervalMs: 20_000,
    minMoveDistanceM: 15,
    maxAccuracyM: PROVIDER_GPS_MAX_ACCURACY_M,
    maxAgeMs: PROVIDER_GPS_MAX_AGE_MS,
  },
  EN_ROUTE: {
    mode: 'EN_ROUTE',
    timeIntervalMs: 15_000,
    distanceIntervalM: 0,
    minUploadIntervalMs: 8_000,
    minMoveDistanceM: 10,
    maxAccuracyM: PROVIDER_GPS_MAX_ACCURACY_M,
    maxAgeMs: PROVIDER_GPS_MAX_AGE_MS,
  },
};

const NON_TERMINAL_PROVIDER_BOOKING_STATUSES = new Set([
  'SELECTED_PROVIDER',
  'PROVIDER_SELECTED',
  'PROVIDER_EN_ROUTE',
  'INSPECTING',
  'AWAITING_QUOTE_APPROVAL',
  'IN_PROGRESS',
  'WAITING_PAYMENT',
]);

export function resolveProviderGpsMode(params: {
  role?: string | null;
  approvalStatus?: string | null;
  isActive?: boolean | null;
  bookingStatus?: string | null;
}): ProviderGpsMode {
  if ((params.role ?? '').toUpperCase() !== 'PROVIDER') {
    return 'OFF';
  }
  if ((params.approvalStatus ?? '').toUpperCase() !== 'APPROVED') {
    return 'OFF';
  }

  const bookingStatus = (params.bookingStatus ?? '').toUpperCase();
  const hasNonTerminalBooking = NON_TERMINAL_PROVIDER_BOOKING_STATUSES.has(bookingStatus);
  if (!params.isActive && !hasNonTerminalBooking) {
    return 'OFF';
  }
  if (bookingStatus === 'PROVIDER_EN_ROUTE') {
    return 'EN_ROUTE';
  }
  return 'IDLE_ONLINE';
}

export interface BackgroundLocationSample {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  heading: number | null;
  speed: number | null;
  timestamp: number;
}

export interface UploadedSampleSnapshot {
  latitude: number;
  longitude: number;
  uploadedAtMs: number;
  recordedAtMs: number;
}

export function isProviderGpsStale(recordedAtMs: number | null, nowMs = Date.now()): boolean {
  return recordedAtMs == null || !Number.isFinite(recordedAtMs) ||
    nowMs - recordedAtMs > PROVIDER_GPS_MAX_AGE_MS;
}

export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const r = 6_371_000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return r * c;
}

export function selectBestLocationSample(
  samples: BackgroundLocationSample[],
  nowMs: number = Date.now(),
  maxAccuracyM: number = PROVIDER_GPS_MAX_ACCURACY_M,
  maxAgeMs: number = PROVIDER_GPS_MAX_AGE_MS,
): BackgroundLocationSample | null {
  let best: BackgroundLocationSample | null = null;
  for (const s of samples) {
    if (!Number.isFinite(s.latitude) || !Number.isFinite(s.longitude)) continue;
    if (s.accuracy == null || !Number.isFinite(s.accuracy) || s.accuracy <= 0 || s.accuracy > maxAccuracyM) {
      continue;
    }
    if (!Number.isFinite(s.timestamp) || s.timestamp <= 0 ||
        s.timestamp > nowMs + 60_000 || nowMs - s.timestamp > maxAgeMs) {
      continue;
    }
    if (!best || s.timestamp > best.timestamp) {
      best = s;
    }
  }
  return best;
}

export function shouldUploadBackgroundSample(
  sample: BackgroundLocationSample,
  lastUploaded: UploadedSampleSnapshot | null,
  mode: Exclude<ProviderGpsMode, 'OFF'>,
  nowMs: number = Date.now(),
): boolean {
  if (!lastUploaded) return true;
  if (sample.timestamp <= lastUploaded.recordedAtMs) return false;
  const profile = BACKGROUND_GPS_PROFILES[mode];
  const elapsedMs = nowMs - lastUploaded.uploadedAtMs;
  if (elapsedMs >= profile.timeIntervalMs) {
    return true;
  }
  if (elapsedMs < profile.minUploadIntervalMs) {
    return false;
  }
  const movedM = haversineDistanceMeters(
    lastUploaded.latitude,
    lastUploaded.longitude,
    sample.latitude,
    sample.longitude,
  );
  return movedM >= profile.minMoveDistanceM;
}
