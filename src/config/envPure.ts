export type AppEnvName = 'development' | 'staging' | 'production';

export const DEFAULT_ANDROID_API_BASE_URL = 'http://10.0.2.2:8080/api';
export const DEFAULT_IOS_API_BASE_URL = 'http://localhost:8080/api';

export function resolvePlatformDefaultApiUrl(platformOs: string): string {
  return platformOs === 'ios' ? DEFAULT_IOS_API_BASE_URL : DEFAULT_ANDROID_API_BASE_URL;
}

export function normalizePlatformDevUrl(
  rawUrl: string,
  platformOs: string,
  appEnv: AppEnvName,
): string {
  if (platformOs !== 'ios' || appEnv !== 'development') {
    return rawUrl;
  }
  try {
    const parsed = new URL(rawUrl);
    if (
      parsed.hostname === '10.0.2.2' &&
      (parsed.protocol === 'http:' || parsed.protocol === 'ws:')
    ) {
      parsed.hostname = 'localhost';
      return parsed.toString().replace(/\/+$/, '');
    }
  } catch {
    return rawUrl;
  }
  return rawUrl;
}

export function isGoogleSignInConfiguredForPlatform(
  platformOs: string,
  opts: {
    webClientId: string | null;
    iosClientId: string | null;
    iosUrlScheme: string | null;
  },
): boolean {
  if (platformOs === 'web') {
    return false;
  }
  if (platformOs === 'ios') {
    const webId = opts.webClientId?.trim() ?? '';
    const iosId = opts.iosClientId?.trim() ?? '';
    const scheme = opts.iosUrlScheme?.trim() ?? '';
    return (
      webId.length > 0 &&
      iosId.length > 0 &&
      scheme.startsWith('com.googleusercontent.apps.') &&
      !scheme.includes('placeholder')
    );
  }
  return Boolean(opts.webClientId?.trim());
}
