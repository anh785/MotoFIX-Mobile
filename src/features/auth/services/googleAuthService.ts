import { Platform } from 'react-native';
import { env } from '@/config/env';
import { isGoogleSignInConfiguredForPlatform } from '@/config/envPure';

export function isGoogleSignInConfigured(): boolean {
  return isGoogleSignInConfiguredForPlatform(Platform.OS, {
    webClientId: env.googleWebClientId,
    iosClientId: env.googleIosClientId,
    iosUrlScheme: env.googleIosUrlScheme,
  });
}

type GoogleSigninModule = typeof import('@react-native-google-signin/google-signin');

let configured = false;

function loadGoogleSigninModule(): GoogleSigninModule | null {
  if (Platform.OS === 'web') {
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@react-native-google-signin/google-signin') as GoogleSigninModule;
  } catch {
    return null;
  }
}

function ensureConfigured(mod: GoogleSigninModule): void {
  if (configured) return;
  mod.GoogleSignin.configure({
    webClientId: env.googleWebClientId ?? undefined,
    iosClientId: env.googleIosClientId ?? undefined,
    offlineAccess: false,
    scopes: ['profile', 'email'],
  });
  configured = true;
}

export async function signInWithGoogleNative(): Promise<{ idToken: string }> {
  if (!isGoogleSignInConfigured()) {
    throw new Error(
      Platform.OS === 'ios'
        ? 'Đăng nhập bằng Google trên iOS chưa được cấu hình đầy đủ (cần EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID, EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID và EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME).'
        : 'Đăng nhập bằng Google chưa được cấu hình (thiếu EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID).',
    );
  }

  const mod = loadGoogleSigninModule();
  if (!mod?.GoogleSignin) {
    throw new Error(
      'Mô-đun Google Sign-In chưa sẵn sàng trên bản dựng hiện tại. Cần cài đặt bản Development Build mới.',
    );
  }

  ensureConfigured(mod);

  if (Platform.OS === 'android') {
    await mod.GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  }

  const response = await mod.GoogleSignin.signIn();
  if (mod.isCancelledResponse && mod.isCancelledResponse(response)) {
    throw new Error('GOOGLE_CANCELLED');
  }

  let idToken = response.data?.idToken ?? null;
  if (!idToken) {
    const tokens = await mod.GoogleSignin.getTokens().catch(() => null);
    idToken = tokens?.idToken ?? null;
  }

  if (!idToken) {
    throw new Error('Không lấy được Google ID Token. Vui lòng kiểm tra cấu hình OAuth Client ID.');
  }

  return { idToken };
}

export async function signOutGoogleNative(): Promise<void> {
  if (Platform.OS === 'web') return;
  const mod = loadGoogleSigninModule();
  if (!mod?.GoogleSignin) return;
  try {
    ensureConfigured(mod);
    await mod.GoogleSignin.signOut();
  } catch {
    // Best-effort Google sign-out cleanup
  }
}
