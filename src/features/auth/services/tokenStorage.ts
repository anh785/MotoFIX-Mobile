import * as SecureStore from 'expo-secure-store';

const REFRESH_TOKEN_KEY = 'motofix_mobile_refresh_token_v1';

/**
 * Hardware-backed secure storage for Mobile refresh tokens (Android Keystore / iOS Keychain).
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
  await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, token, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function clearStoredRefreshToken(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
  } catch {
    // Ignore storage deletion errors on logout/revocation
  }
}
