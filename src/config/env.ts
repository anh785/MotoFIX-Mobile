import { Platform } from 'react-native';
import {
  normalizePlatformDevUrl,
  resolvePlatformDefaultApiUrl,
  type AppEnvName,
} from './envPure';

export type { AppEnvName };

export interface AppEnvConfig {
  appEnv: AppEnvName;
  apiBaseUrl: string;
  apiOrigin: string;
  healthCheckUrl: string;
  wsUrl: string;
  apiTimeoutMs: number;
  mapboxPublicToken: string | null;
  googleWebClientId: string | null;
  googleIosClientId: string | null;
  googleIosUrlScheme: string | null;
  webAdminUrl: string | null;
  sentryDsn: string | null;
  easProjectId: string;
  validationWarnings: string[];
}

const DEFAULT_API_TIMEOUT_MS = 15_000;

function getRuntimePlatformOs(): string {
  try {
    return Platform?.OS ?? 'android';
  } catch {
    return 'android';
  }
}

function trimOrNull(value: string | undefined): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeUrlWithoutTrailingSlash(raw: string): string {
  return raw.replace(/\/+$/, '');
}

function parseAppEnv(raw: string | null): AppEnvName {
  if (raw === 'production' || raw === 'staging' || raw === 'development') {
    return raw;
  }
  return __DEV__ ? 'development' : 'production';
}

function deriveOrigin(urlString: string): string {
  try {
    const parsed = new URL(urlString);
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return urlString.replace(/\/api(?:\/.*)?$/, '');
  }
}

function deriveWsUrl(apiOrigin: string, configuredWs: string | null): string {
  if (configuredWs) {
    if (configuredWs.startsWith('ws://') || configuredWs.startsWith('wss://')) {
      return normalizeUrlWithoutTrailingSlash(configuredWs);
    }
    if (configuredWs.startsWith('http://') || configuredWs.startsWith('https://')) {
      return normalizeUrlWithoutTrailingSlash(configuredWs.replace(/^http/i, 'ws'));
    }
    const path = configuredWs.startsWith('/') ? configuredWs : `/${configuredWs}`;
    return `${apiOrigin.replace(/^http/i, 'ws')}${path}`;
  }
  return `${apiOrigin.replace(/^http/i, 'ws')}/ws`;
}

function loadEnvConfig(): AppEnvConfig {
  const warnings: string[] = [];

  const appEnv = parseAppEnv(trimOrNull(process.env.EXPO_PUBLIC_APP_ENV));
  const platformOs = getRuntimePlatformOs();
  const defaultApiBaseUrl = resolvePlatformDefaultApiUrl(platformOs);

  const rawApiBase = trimOrNull(process.env.EXPO_PUBLIC_API_BASE_URL);
  let apiBaseUrl = defaultApiBaseUrl;

  if (rawApiBase) {
    try {
      const parsed = new URL(rawApiBase);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        warnings.push('EXPO_PUBLIC_API_BASE_URL phải sử dụng giao thức http:// hoặc https://.');
      } else {
        apiBaseUrl = normalizePlatformDevUrl(
          normalizeUrlWithoutTrailingSlash(rawApiBase),
          platformOs,
          appEnv,
        );
      }
    } catch {
      warnings.push('EXPO_PUBLIC_API_BASE_URL không phải URL hợp lệ; đang dùng mặc định.');
    }
  } else {
    warnings.push(
      `Chưa cấu hình EXPO_PUBLIC_API_BASE_URL; đang dùng mặc định local (${defaultApiBaseUrl}).`,
    );
  }

  const apiOrigin = deriveOrigin(apiBaseUrl);
  const healthCheckUrl = `${apiOrigin}/health`;
  const rawWsUrl = trimOrNull(process.env.EXPO_PUBLIC_WS_URL);
  const normalizedRawWsUrl = rawWsUrl
    ? normalizePlatformDevUrl(rawWsUrl, platformOs, appEnv)
    : null;
  const wsUrl = deriveWsUrl(apiOrigin, normalizedRawWsUrl);

  const rawTimeout = trimOrNull(process.env.EXPO_PUBLIC_API_TIMEOUT_MS);
  const parsedTimeout = rawTimeout ? Number(rawTimeout) : DEFAULT_API_TIMEOUT_MS;
  const apiTimeoutMs =
    Number.isFinite(parsedTimeout) && parsedTimeout >= 1_000 && parsedTimeout <= 120_000
      ? parsedTimeout
      : DEFAULT_API_TIMEOUT_MS;

  if (rawTimeout && apiTimeoutMs !== parsedTimeout) {
    warnings.push('EXPO_PUBLIC_API_TIMEOUT_MS ngoài phạm vi 1000–120000ms; đang dùng 15000ms.');
  }

  const rawMapbox = trimOrNull(process.env.EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN);
  let mapboxPublicToken: string | null = null;
  if (rawMapbox) {
    if (rawMapbox.startsWith('sk.')) {
      warnings.push('Từ chối EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN dạng secret (sk.*). Chỉ dùng token công khai pk.*.');
    } else if (rawMapbox.startsWith('pk.')) {
      mapboxPublicToken = rawMapbox;
    } else {
      warnings.push('EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN không bắt đầu bằng pk.*.');
    }
  }

  const googleWebClientId = trimOrNull(process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID);
  const googleIosClientId = trimOrNull(process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID);
  const googleIosUrlScheme = trimOrNull(process.env.EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME);
  const rawWebAdminUrl = trimOrNull(process.env.EXPO_PUBLIC_WEB_ADMIN_URL);
  let webAdminUrl: string | null = null;
  if (rawWebAdminUrl) {
    try {
      const parsed = new URL(rawWebAdminUrl);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        webAdminUrl = normalizePlatformDevUrl(
          normalizeUrlWithoutTrailingSlash(rawWebAdminUrl),
          platformOs,
          appEnv,
        );
      } else {
        warnings.push('EXPO_PUBLIC_WEB_ADMIN_URL phải sử dụng http:// hoặc https://.');
      }
    } catch {
      warnings.push('EXPO_PUBLIC_WEB_ADMIN_URL không phải URL hợp lệ.');
    }
  }
  const rawSentryDsn = trimOrNull(process.env.EXPO_PUBLIC_SENTRY_DSN);
  let sentryDsn: string | null = null;
  if (rawSentryDsn) {
    try {
      const parsed = new URL(rawSentryDsn);
      if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.username && parsed.hostname) {
        sentryDsn = rawSentryDsn;
      } else {
        warnings.push('EXPO_PUBLIC_SENTRY_DSN không đúng định dạng DSN hợp lệ; Sentry sẽ tạm tắt.');
      }
    } catch {
      warnings.push('EXPO_PUBLIC_SENTRY_DSN không phải URL DSN hợp lệ; Sentry sẽ tạm tắt.');
    }
  }

  const easProjectId = '6d52891d-f774-4a76-8a31-f234d62065a2';

  return {
    appEnv,
    apiBaseUrl,
    apiOrigin,
    healthCheckUrl,
    wsUrl,
    apiTimeoutMs,
    mapboxPublicToken,
    googleWebClientId,
    googleIosClientId,
    googleIosUrlScheme,
    webAdminUrl,
    sentryDsn,
    easProjectId,
    validationWarnings: warnings,
  };
}

export const env: AppEnvConfig = loadEnvConfig();
