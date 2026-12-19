import { create as createAxios, type AxiosRequestConfig, type InternalAxiosRequestConfig } from 'axios';
import { env } from '@/config/env';
import { useAuthStore } from '@/stores/authStore';
import { resolveActiveRole } from '@/utils/roles';
import { ApiError, normalizeApiError, notifyApiError } from './errorHandler';

export interface MobileRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
  _epoch?: number;
  _userId?: string | null;
  _activeRole?: string | null;
  _skipAuthRefresh?: boolean;
}

export type RefreshTokenHandler = () => Promise<
  { ok: true; token: string } | { ok: false; reason: 'AUTH_INVALID' | 'TRANSIENT' | 'STALE_EPOCH' }
>;

export interface HttpAuthHooks {
  refreshToken?: RefreshTokenHandler;
  onSessionInvalidated?: () => void;
}

const CSRF_PROTECTED_AUTH_PATHS = [
  '/auth/login',
  '/auth/refresh',
  '/auth/logout',
  '/auth/google',
  '/auth/google/complete',
  '/auth/google/link',
];

function requiresCsrfHeader(url?: string): boolean {
  if (!url) return false;
  return CSRF_PROTECTED_AUTH_PATHS.some((path) => url.endsWith(path) || url.includes(`${path}?`));
}

function isAuthLifecycleEndpoint(url?: string): boolean {
  if (!url) return false;
  return (
    url.endsWith('/mobile/auth/login') ||
    url.endsWith('/mobile/auth/refresh') ||
    url.endsWith('/mobile/auth/logout') ||
    url.endsWith('/mobile/auth/google') ||
    url.endsWith('/mobile/auth/google/complete') ||
    url.endsWith('/mobile/auth/google/link') ||
    url.endsWith('/auth/login') ||
    url.endsWith('/auth/refresh') ||
    url.endsWith('/auth/logout') ||
    url.endsWith('/auth/google') ||
    url.endsWith('/auth/google/complete') ||
    url.endsWith('/auth/google/link') ||
    url.endsWith('/auth/register') ||
    url.endsWith('/auth/forgot-password') ||
    url.endsWith('/auth/reset-password-with-token')
  );
}

function isSamePrincipal(
  reqConfig: MobileRequestConfig,
  state = useAuthStore.getState(),
): boolean {
  return (
    state.status === 'authenticated' &&
    Boolean(state.accessToken) &&
    state.user?.id === reqConfig._userId &&
    resolveActiveRole(state.user) === reqConfig._activeRole
  );
}

let registeredAuthHooks: HttpAuthHooks = {};

/**
 * Integration hook point for Phase 02 Authentication.
 * Phase 02 registers SecureStore-backed single-flight refresh and cleanup callbacks here
 * without rewriting the HTTP client.
 */
export function registerHttpAuthHooks(hooks: HttpAuthHooks): void {
  registeredAuthHooks = hooks;
}

export const httpClient = createAxios({
  baseURL: env.apiBaseUrl,
  timeout: env.apiTimeoutMs,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
});

httpClient.interceptors.request.use((config: MobileRequestConfig) => {
  const state = useAuthStore.getState();

  if (config._epoch === undefined) {
    config._epoch = state.sessionEpoch;
    config._userId = state.user?.id ?? null;
    config._activeRole = resolveActiveRole(state.user);
  }

  if (state.accessToken && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${state.accessToken}`;
  }

  if (requiresCsrfHeader(config.url)) {
    config.headers['X-MotoFix-CSRF'] = '1';
  }

  return config;
});

httpClient.interceptors.response.use(
  (response) => {
    const reqConfig = response.config as MobileRequestConfig | undefined;
    if (reqConfig?._epoch !== undefined && !isAuthLifecycleEndpoint(reqConfig.url)) {
      const currentState = useAuthStore.getState();
      if (
        reqConfig._epoch !== currentState.sessionEpoch &&
        !isSamePrincipal(reqConfig, currentState)
      ) {
        return Promise.reject(
          new ApiError({
            status: 0,
            kind: 'CANCELED',
            message: 'Phiên làm việc đã thay đổi.',
            isCanceled: true,
          }),
        );
      }
    }
    return response;
  },
  async (error) => {
    const originalRequest = error?.config as MobileRequestConfig | undefined;
    const status = error?.response?.status as number | undefined;

    if (
      status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !originalRequest._skipAuthRefresh &&
      !isAuthLifecycleEndpoint(originalRequest.url) &&
      registeredAuthHooks.refreshToken
    ) {
      const currentState = useAuthStore.getState();
      if (
        originalRequest._epoch !== undefined &&
        originalRequest._epoch !== currentState.sessionEpoch
      ) {
        if (isSamePrincipal(originalRequest, currentState)) {
          originalRequest._retry = true;
          originalRequest._epoch = currentState.sessionEpoch;
          originalRequest.headers.Authorization = `Bearer ${currentState.accessToken}`;
          return httpClient(originalRequest as AxiosRequestConfig);
        }
        return Promise.reject(
          new ApiError({
            status: 0,
            kind: 'CANCELED',
            message: 'Phiên làm việc đã thay đổi.',
            isCanceled: true,
          }),
        );
      }

      originalRequest._retry = true;
      const outcome = await registeredAuthHooks.refreshToken();

      if (outcome.ok) {
        const latestState = useAuthStore.getState();
        if (!isSamePrincipal(originalRequest, latestState)) {
          return Promise.reject(
            new ApiError({
              status: 0,
              kind: 'CANCELED',
              message: 'Phiên làm việc đã thay đổi.',
              isCanceled: true,
            }),
          );
        }
        originalRequest._epoch = latestState.sessionEpoch;
        originalRequest.headers.Authorization = `Bearer ${outcome.token}`;
        return httpClient(originalRequest as AxiosRequestConfig);
      }

      if (outcome.reason === 'STALE_EPOCH') {
        const latestState = useAuthStore.getState();
        if (isSamePrincipal(originalRequest, latestState)) {
          originalRequest._epoch = latestState.sessionEpoch;
          originalRequest.headers.Authorization = `Bearer ${latestState.accessToken}`;
          return httpClient(originalRequest as AxiosRequestConfig);
        }
        return Promise.reject(
          new ApiError({
            status: 0,
            kind: 'CANCELED',
            message: 'Phiên làm việc đã thay đổi.',
            isCanceled: true,
          }),
        );
      }

      if (outcome.reason === 'AUTH_INVALID') {
        useAuthStore.getState().clearSession();
        registeredAuthHooks.onSessionInvalidated?.();
      }
    }

    const apiError = normalizeApiError(error);
    if (!apiError.isCanceled && apiError.isServerWakingUp) {
      notifyApiError(apiError);
    }

    return Promise.reject(apiError);
  },
);

export async function apiGet<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
  const response = await httpClient.get<T>(url, config);
  return response.data;
}

export async function apiPost<T, B = unknown>(
  url: string,
  body?: B,
  config?: AxiosRequestConfig,
): Promise<T> {
  const response = await httpClient.post<T>(url, body, config);
  return response.data;
}

export async function apiPut<T, B = unknown>(
  url: string,
  body?: B,
  config?: AxiosRequestConfig,
): Promise<T> {
  const response = await httpClient.put<T>(url, body, config);
  return response.data;
}

export async function apiPatch<T, B = unknown>(
  url: string,
  body?: B,
  config?: AxiosRequestConfig,
): Promise<T> {
  const response = await httpClient.patch<T>(url, body, config);
  return response.data;
}

export async function apiDelete<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
  const response = await httpClient.delete<T>(url, config);
  return response.data;
}
