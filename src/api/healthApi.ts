import type { AxiosRequestConfig } from 'axios';
import { env } from '@/config/env';
import { httpClient } from './httpClient';

export interface BackendHealthResponse {
  status: string;
}

export interface HealthCheckResult {
  status: string;
  url: string;
  latencyMs: number;
  checkedAt: string;
}

/**
 * Calls Backend read-only GET /health (root path, outside /api).
 * Safe on all environments: HealthController returns {"status":"UP"} without touching DB.
 */
export async function checkBackendHealth(signal?: AbortSignal): Promise<HealthCheckResult> {
  const startedAt = Date.now();
  const config: AxiosRequestConfig & { _skipAuthRefresh?: boolean } = {
    baseURL: env.apiOrigin,
    signal,
    _skipAuthRefresh: true,
    headers: {
      'Cache-Control': 'no-cache',
    },
  };

  const response = await httpClient.get<BackendHealthResponse>('/health', config);
  const latencyMs = Math.max(1, Date.now() - startedAt);

  return {
    status: response.data?.status ?? 'UNKNOWN',
    url: env.healthCheckUrl,
    latencyMs,
    checkedAt: new Date().toISOString(),
  };
}
