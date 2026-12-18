import * as SecureStore from 'expo-secure-store';

const REFRESH_TOKEN_KEY = 'motofix_mobile_refresh_token_v1';
const BACKGROUND_AUTH_CONTEXT_KEY = 'motofix_mobile_bg_auth_context_v1';

export interface BackgroundAuthContext {
  accessToken: string;
  userId: string;
  role: string;
  apiBaseUrl: string;
}

const SECURE_STORE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

/**
 * Hardware-backed secure storage for Mobile refresh tokens (Android Keystore / iOS Keychain).
 * Uses AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY so background location tasks can read tokens when locked.
 * Never uses plain AsyncStorage and never logs token values.
 */
export async function getStoredRefreshToken(): Promise<string | null> {
  try {
    const value = await SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
    return value && value.trim().length > 0 ? value : null;
  } catch {
    return null;
  }
}

export async function setStoredRefreshToken(token: string): Promise<void> {
  await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, token, SECURE_STORE_OPTIONS);
}

export async function clearStoredRefreshToken(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
  } catch {
    // Ignore storage deletion errors on logout/revocation
  }
}

export async function getBackgroundAuthContext(): Promise<BackgroundAuthContext | null> {
  try {
    const raw = await SecureStore.getItemAsync(BACKGROUND_AUTH_CONTEXT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BackgroundAuthContext>;
    if (
      typeof parsed.accessToken === 'string' &&
      parsed.accessToken.length > 0 &&
      typeof parsed.userId === 'string' &&
      parsed.userId.length > 0 &&
      typeof parsed.role === 'string' &&
      parsed.role.length > 0 &&
      typeof parsed.apiBaseUrl === 'string' &&
      parsed.apiBaseUrl.length > 0
    ) {
      return {
        accessToken: parsed.accessToken,
        userId: parsed.userId,
        role: parsed.role,
        apiBaseUrl: parsed.apiBaseUrl,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function setBackgroundAuthContext(ctx: BackgroundAuthContext): Promise<void> {
  try {
    await SecureStore.setItemAsync(
      BACKGROUND_AUTH_CONTEXT_KEY,
      JSON.stringify(ctx),
      SECURE_STORE_OPTIONS,
    );
  } catch {
    // Ignore background context write errors on unsupported platforms
  }
}

export async function clearBackgroundAuthContext(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(BACKGROUND_AUTH_CONTEXT_KEY);
  } catch {
    // Ignore storage deletion errors
  }
}
