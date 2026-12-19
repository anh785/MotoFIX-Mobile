import NetInfo from '@react-native-community/netinfo';
import { useEffect, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { normalizeApiError } from '@/api/errorHandler';
import { getCurrentDeviceLocation } from '@/services/deviceLocation';
import { updateProviderLocationApi } from '../api/providerApi';
import { registerBackgroundSyncListener } from './providerBackgroundLocation';
import {
  isProviderGpsStale,
  PROVIDER_GPS_MAX_ACCURACY_M,
} from './providerBackgroundLocationPure';

export const PROVIDER_GPS_SYNC_INTERVAL_MS = 30_000;
export const PROVIDER_GPS_RETRY_DELAY_MS = 12_000;

export interface ProviderLocationState {
  syncing: boolean;
  tracking: boolean;
  lastSyncedAtMs: number | null;
  lastCoord: { latitude: number; longitude: number } | null;
  accuracyM: number | null;
  isStale: boolean;
  errorMessage: string | null;
  permissionDenied: boolean;
  canAskAgain: boolean;
}

const INITIAL_STATE: ProviderLocationState = {
  syncing: false,
  tracking: false,
  lastSyncedAtMs: null,
  lastCoord: null,
  accuracyM: null,
  isStale: true,
  errorMessage: null,
  permissionDenied: false,
  canAskAgain: true,
};

class ProviderLocationService {
  private state: ProviderLocationState = { ...INITIAL_STATE };
  private listeners = new Set<(state: ProviderLocationState) => void>();
  private runId = 0;
  private activeAbort: AbortController | null = null;
  private syncTimer: ReturnType<typeof setInterval> | null = null;
  private staleTimer: ReturnType<typeof setInterval> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private appStateSub: { remove: () => void } | null = null;
  private netInfoUnsub: (() => void) | null = null;

  getState(): ProviderLocationState {
    return this.state;
  }

  subscribe(listener: (state: ProviderLocationState) => void): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private setState(patch: Partial<ProviderLocationState>): void {
    const next: ProviderLocationState = {
      ...this.state,
      ...patch,
    };
    next.isStale = isProviderGpsStale(next.lastSyncedAtMs);
    this.state = next;
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }

  private clearRetryTimer(): void {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private scheduleRetry(): void {
    this.clearRetryTimer();
    if (!this.state.tracking) return;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.state.tracking && AppState.currentState === 'active') {
        void this.syncNow({ forceFresh: true }).catch(() => {});
      }
    }, PROVIDER_GPS_RETRY_DELAY_MS);
  }

  async syncNow(options?: { forceFresh?: boolean }): Promise<{ latitude: number; longitude: number }> {
    const myRunId = ++this.runId;
    this.activeAbort?.abort();
    const controller = new AbortController();
    this.activeAbort = controller;
    this.clearRetryTimer();

    this.setState({
      syncing: true,
      errorMessage: null,
      permissionDenied: false,
      canAskAgain: true,
    });

    try {
      const deviceLoc = await getCurrentDeviceLocation({
        signal: controller.signal,
      });

      if (!deviceLoc.ok) {
        if (deviceLoc.code === 'CANCELLED') {
          this.setState({ syncing: false });
          throw new Error(deviceLoc.message);
        }
        const permDenied = deviceLoc.code === 'PERMISSION_DENIED';
        this.setState({
          syncing: false,
          errorMessage: deviceLoc.message,
          permissionDenied: permDenied,
          canAskAgain: deviceLoc.canAskAgain ?? !permDenied,
        });
        if (!permDenied && deviceLoc.code !== 'SERVICES_DISABLED') {
          this.scheduleRetry();
        }
        throw new Error(deviceLoc.message);
      }

      if (myRunId !== this.runId || controller.signal.aborted) {
        return { latitude: deviceLoc.latitude, longitude: deviceLoc.longitude };
      }

      const accuracyM = deviceLoc.reportedAccuracyM;
      const recordedAtMs = deviceLoc.recordedAtMs;
      if (accuracyM == null || !Number.isFinite(accuracyM) || accuracyM <= 0 ||
          accuracyM > PROVIDER_GPS_MAX_ACCURACY_M || !recordedAtMs || isProviderGpsStale(recordedAtMs)) {
        throw new Error('Cần vị trí GPS mới với sai số không quá 200 m.');
      }
      const lat = Number(deviceLoc.latitude.toFixed(6));
      const lng = Number(deviceLoc.longitude.toFixed(6));

      // End GPS acquisition loading immediately once coordinates arrive; upload next.
      this.setState({
        lastCoord: { latitude: lat, longitude: lng },
        accuracyM,
      });

      const saved = await updateProviderLocationApi({
        latitude: lat,
        longitude: lng,
        accuracyM,
        heading: null,
        speedMps: null,
        recordedAt: new Date(recordedAtMs).toISOString(),
      }, controller.signal);

      if (myRunId !== this.runId) {
        return { latitude: lat, longitude: lng };
      }

      if (saved.stale) throw new Error('Vị trí GPS trên máy chủ đã quá hạn.');
      this.setState({
        syncing: false,
        lastSyncedAtMs: Date.parse(saved.recordedAt),
        lastCoord: { latitude: saved.latitude, longitude: saved.longitude },
        accuracyM: saved.accuracyM,
        isStale: false,
        errorMessage: null,
        permissionDenied: false,
        canAskAgain: true,
      });

      return { latitude: lat, longitude: lng };
    } catch (error) {
      if (myRunId !== this.runId) {
        throw error;
      }

      const apiError = normalizeApiError(error);
      if (!this.state.errorMessage) {
        this.setState({
          syncing: false,
          errorMessage: apiError.message || 'Không thể đồng bộ vị trí GPS lên máy chủ.',
        });
        this.scheduleRetry();
      }
      throw error;
    } finally {
      if (this.activeAbort === controller) {
        this.activeAbort = null;
      }
      if (myRunId === this.runId && this.state.syncing) {
        this.setState({ syncing: false });
      }
    }
  }

  startTracking(): void {
    if (this.state.tracking) return;
    this.setState({ tracking: true });
    registerBackgroundSyncListener((coord) => {
      this.setState({
        lastCoord: { latitude: coord.latitude, longitude: coord.longitude },
        accuracyM: coord.accuracyM,
        lastSyncedAtMs: coord.recordedAtMs,
        isStale: false,
        errorMessage: null,
      });
    });

    void this.syncNow({ forceFresh: false }).catch(() => {});

    this.syncTimer = setInterval(() => {
      if (this.state.tracking && AppState.currentState === 'active' && !this.state.syncing) {
        void this.syncNow({ forceFresh: false }).catch(() => {});
      }
    }, PROVIDER_GPS_SYNC_INTERVAL_MS);

    this.staleTimer = setInterval(() => {
      const nextStale = isProviderGpsStale(this.state.lastSyncedAtMs);
      if (nextStale !== this.state.isStale) {
        this.setState({ isStale: nextStale });
      }
    }, 5_000);

    let wasOnline = true;
    this.netInfoUnsub = NetInfo.addEventListener((netState) => {
      const online = netState.isConnected !== false;
      if (online && !wasOnline && this.state.tracking && AppState.currentState === 'active') {
        const last = this.state.lastSyncedAtMs;
        if (!last || Date.now() - last >= 15_000 || this.state.errorMessage) {
          void this.syncNow({ forceFresh: false }).catch(() => {});
        }
      }
      wasOnline = online;
    });

    this.appStateSub = AppState.addEventListener('change', (nextStatus: AppStateStatus) => {
      if (nextStatus === 'active' && this.state.tracking) {
        const last = this.state.lastSyncedAtMs;
        if (!last || Date.now() - last >= 15_000 || this.state.errorMessage) {
          void this.syncNow({ forceFresh: false }).catch(() => {});
        }
      }
    });
  }

  stopTracking(): void {
    this.runId += 1;
    this.activeAbort?.abort();
    this.activeAbort = null;
    this.clearRetryTimer();
    registerBackgroundSyncListener(null);

    if (this.syncTimer) {
      clearInterval(this.syncTimer);
      this.syncTimer = null;
    }
    if (this.staleTimer) {
      clearInterval(this.staleTimer);
      this.staleTimer = null;
    }
    if (this.appStateSub) {
      this.appStateSub.remove();
      this.appStateSub = null;
    }
    if (this.netInfoUnsub) {
      this.netInfoUnsub();
      this.netInfoUnsub = null;
    }

    this.setState(INITIAL_STATE);
  }
}

export const providerLocationService = new ProviderLocationService();

export function useProviderLocationState(): ProviderLocationState {
  const [snapshot, setSnapshot] = useState<ProviderLocationState>(() =>
    providerLocationService.getState(),
  );

  useEffect(() => {
    return providerLocationService.subscribe(setSnapshot);
  }, []);

  return snapshot;
}
