import { ApiError, normalizeApiError } from '@/api/errorHandler';
import { registerHttpAuthHooks, type RefreshTokenHandler } from '@/api/httpClient';
import { clearPrivateQueryCache } from '@/api/queryClient';
import { env } from '@/config/env';
import { getActiveBookingApi } from '@/features/bookings/api/bookingApi';
import { useRescueDraftStore } from '@/features/bookings/stores/rescueDraftStore';
import { useChatStore } from '@/features/chat/services/chatStore';
import {
  clearCachedPushToken,
  getCurrentRegisteredPushToken,
} from '@/features/notifications/services/pushNotificationService';
import { useNotificationStore } from '@/features/notifications/store/notificationStore';
import { toggleProviderActiveApi } from '@/features/provider/api/providerApi';
import { stopBackgroundLocationTask } from '@/features/provider/services/providerBackgroundLocation';
import { providerLocationService } from '@/features/provider/services/providerLocationService';
import { wsClient } from '@/services/wsClient';
import { useAuthStore } from '@/stores/authStore';
import { useListViewStateStore } from '@/stores/listViewStateStore';
import { resolveActiveRole } from '@/utils/roles';
import type {
  AuthUser,
  ChangePasswordRequest,
  GoogleCompleteRegistrationRequest,
  GoogleLinkAccountRequest,
  LoginRequest,
  MobileGoogleAuthResponse,
  MobileLoginResponse,
  SwitchableRole,
  SwitchRoleResponse,
} from '@/types/auth';
import {
  changePasswordApi,
  completeGoogleRegistrationApi,
  googleAuthApi,
  linkGoogleAccountApi,
  loginApi,
  logoutApi,
  refreshApi,
  switchRoleApi,
} from '../api/authApi';
import { signOutGoogleNative } from './googleAuthService';
import {
  clearBackgroundAuthContext,
  clearStoredRefreshToken,
  getStoredRefreshToken,
  setBackgroundAuthContext,
  setStoredRefreshToken,
} from './tokenStorage';

export type RefreshOutcome = Awaited<ReturnType<RefreshTokenHandler>>;

let inFlightRefresh: Promise<RefreshOutcome> | null = null;
let bootstrapPromise: Promise<boolean> | null = null;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function syncBackgroundAuth(accessToken: string, user: AuthUser): Promise<void> {
  const role = resolveActiveRole(user) ?? 'CUSTOMER';
  if (role === 'PROVIDER') {
    await setBackgroundAuthContext({
      accessToken,
      userId: user.id,
      role,
      apiBaseUrl: env.apiBaseUrl,
    });
  } else {
    await clearBackgroundAuthContext();
    await stopBackgroundLocationTask();
  }
}

async function executeRefreshCall(startEpoch: number): Promise<RefreshOutcome> {
  const refreshToken = await getStoredRefreshToken();
  if (!refreshToken) {
    return { ok: false, reason: 'AUTH_INVALID' };
  }

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const tokenToUse = attempt === 0 ? refreshToken : await getStoredRefreshToken();
    if (!tokenToUse) {
      return { ok: false, reason: 'AUTH_INVALID' };
    }

    try {
      const response = await refreshApi({ refreshToken: tokenToUse });
      if (useAuthStore.getState().sessionEpoch !== startEpoch) {
        // Prevent a stale refresh from overwriting a newer logout / login / role switch
        return { ok: false, reason: 'STALE_EPOCH' };
      }

      await setStoredRefreshToken(response.refreshToken);
      await syncBackgroundAuth(response.accessToken, response.user);
      useAuthStore.getState().setSession(response.accessToken, response.user);
      wsClient.refreshAuthIfNeeded();
      return { ok: true, token: response.accessToken };
    } catch (error) {
      const apiError = error instanceof ApiError ? error : normalizeApiError(error);

      if (useAuthStore.getState().sessionEpoch !== startEpoch) {
        return { ok: false, reason: 'STALE_EPOCH' };
      }

      // 409 CONCURRENT means another request rotated the refresh token inside the 2s overlap window
      if (apiError.status === 409 && attempt === 0) {
        await delay(250);
        const latestState = useAuthStore.getState();
        if (
          latestState.sessionEpoch !== startEpoch &&
          latestState.status === 'authenticated' &&
          latestState.accessToken
        ) {
          return { ok: true, token: latestState.accessToken };
        }
        continue;
      }

      if (apiError.status === 401 || apiError.status === 403 || apiError.status === 400) {
        await clearStoredRefreshToken();
        await clearBackgroundAuthContext();
        await stopBackgroundLocationTask();
        return { ok: false, reason: 'AUTH_INVALID' };
      }

      // Never blindly retry on 5xx/timeout/network to avoid refresh token reuse detection
      return { ok: false, reason: 'TRANSIENT' };
    }
  }

  return { ok: false, reason: 'TRANSIENT' };
}

export async function refreshSessionDetailed(): Promise<RefreshOutcome> {
  if (inFlightRefresh) {
    return inFlightRefresh;
  }

  const startEpoch = useAuthStore.getState().sessionEpoch;
  inFlightRefresh = executeRefreshCall(startEpoch).finally(() => {
    inFlightRefresh = null;
  });

  return inFlightRefresh;
}

export async function refreshSessionSingleFlight(): Promise<string | null> {
  const outcome = await refreshSessionDetailed();
  return outcome.ok ? outcome.token : null;
}

function resetTransientFeatureState(): void {
  providerLocationService.stopTracking();
  void stopBackgroundLocationTask();
  useChatStore.getState().resetChatState();
  useNotificationStore.getState().resetNotifications();
  useRescueDraftStore.getState().resetDraft();
  useListViewStateStore.getState().resetListViewStates();
}

const TERMINAL_OR_SEARCH_STATUSES = new Set(['COMPLETED', 'CANCELLED', 'SEARCHING']);

async function ensureProviderOfflineBeforeExit(): Promise<void> {
  const user = useAuthStore.getState().user;
  if (resolveActiveRole(user) !== 'PROVIDER') return;

  try {
    const activeBooking = await getActiveBookingApi();
    if (activeBooking && !TERMINAL_OR_SEARCH_STATUSES.has(activeBooking.status)) {
      // Active booking exists: leave provider online so Backend 409 guard handles cleanly
      return;
    }
  } catch {
    // Best-effort check; still attempt turning offline below
  }

  providerLocationService.stopTracking();
  try {
    await toggleProviderActiveApi(false);
  } catch {
    // Best-effort: Backend auth/role endpoints also enforce offline on exit
  }
}

// Wire Phase 02 auth hooks into centralized Axios httpClient and Phase 03 WS client
registerHttpAuthHooks({
  refreshToken: refreshSessionDetailed,
  onSessionInvalidated: () => {
    void wsClient.disconnect(true);
    void clearStoredRefreshToken();
    void clearBackgroundAuthContext();
    clearPrivateQueryCache();
    resetTransientFeatureState();
  },
});

wsClient.registerAuthRecovery(refreshSessionSingleFlight);

/**
 * Restores authenticated session on cold app start using SecureStore refresh token.
 * Shared promise prevents duplicate concurrent refreshes on mount.
 */
export function bootstrapSession(): Promise<boolean> {
  if (bootstrapPromise) {
    return bootstrapPromise;
  }

  bootstrapPromise = (async () => {
    const store = useAuthStore.getState();
    if (store.accessToken && store.user) {
      store.setStatus('authenticated');
      wsClient.connect();
      return true;
    }

    store.setStatus('bootstrapping');

    const storedRefresh = await getStoredRefreshToken();
    if (!storedRefresh) {
      useAuthStore.getState().clearSession();
      return false;
    }

    const outcome = await refreshSessionDetailed();
    if (outcome.ok) {
      wsClient.connect();
      return true;
    }

    const latestAfter = useAuthStore.getState();
    if (latestAfter.status === 'authenticated' && latestAfter.accessToken && latestAfter.user) {
      wsClient.connect();
      return true;
    }

    useAuthStore.getState().clearSession();
    return false;
  })().finally(() => {
    bootstrapPromise = null;
  });

  return bootstrapPromise;
}

async function applyMobileLoginSession(response: MobileLoginResponse): Promise<void> {
  clearPrivateQueryCache();
  resetTransientFeatureState();
  await setStoredRefreshToken(response.refreshToken);
  await syncBackgroundAuth(response.accessToken, response.user);
  useAuthStore.getState().setSession(response.accessToken, response.user);
  wsClient.connect();
}

export async function performLogin(payload: LoginRequest): Promise<MobileLoginResponse> {
  const response = await loginApi({
    email: payload.email.trim().toLowerCase(),
    password: payload.password,
  });

  await applyMobileLoginSession(response);
  return response;
}

export async function performGoogleLogin(idToken: string): Promise<MobileGoogleAuthResponse> {
  const response = await googleAuthApi({ idToken });
  if (
    response.status === 'AUTHENTICATED' &&
    response.accessToken &&
    response.refreshToken &&
    response.user
  ) {
    await applyMobileLoginSession({
      accessToken: response.accessToken,
      tokenType: response.tokenType ?? 'Bearer',
      refreshToken: response.refreshToken,
      refreshExpiresAt: response.refreshExpiresAt ?? '',
      user: response.user,
    });
  }
  return response;
}

export async function performGoogleCompleteRegistration(
  payload: GoogleCompleteRegistrationRequest,
): Promise<MobileLoginResponse> {
  const response = await completeGoogleRegistrationApi({
    ...payload,
    fullName: payload.fullName.trim(),
    phone: payload.phone.trim(),
  });
  await applyMobileLoginSession(response);
  return response;
}

export async function performGoogleLinkAccount(
  payload: GoogleLinkAccountRequest,
): Promise<MobileLoginResponse> {
  const response = await linkGoogleAccountApi(payload);
  await applyMobileLoginSession(response);
  return response;
}

export async function performLogout(): Promise<void> {
  await ensureProviderOfflineBeforeExit();
  const refreshToken = await getStoredRefreshToken();
  const expoPushToken = getCurrentRegisteredPushToken();

  try {
    await logoutApi({ refreshToken, expoPushToken });
  } catch (error) {
    const apiError = normalizeApiError(error);
    // 409 means Backend blocked logout due to an active booking: preserve session & token!
    if (apiError.status === 409) {
      throw apiError;
    }
    if (apiError.status !== 401) {
      throw apiError;
    }
  }

  clearCachedPushToken();

  await wsClient.disconnect(true);
  await clearStoredRefreshToken();
  await clearBackgroundAuthContext();
  await signOutGoogleNative();
  clearPrivateQueryCache();
  resetTransientFeatureState();
  useAuthStore.getState().clearSession();
}

export async function performChangePassword(payload: ChangePasswordRequest): Promise<string> {
  const response = await changePasswordApi(payload);
  await wsClient.disconnect(true);
  await clearStoredRefreshToken();
  await clearBackgroundAuthContext();
  clearPrivateQueryCache();
  resetTransientFeatureState();
  useAuthStore.getState().clearSession();
  return response.message;
}

export async function performSwitchRole(targetRole: SwitchableRole): Promise<SwitchRoleResponse> {
  if (targetRole !== 'CUSTOMER' && targetRole !== 'PROVIDER') {
    throw new ApiError({
      status: 400,
      kind: 'VALIDATION',
      message: 'Chỉ hỗ trợ chuyển đổi giữa vai trò Khách hàng và Thợ sửa xe.',
    });
  }

  if (targetRole === 'CUSTOMER') {
    await ensureProviderOfflineBeforeExit();
  }

  const response = await switchRoleApi({ targetRole });
  const nextRole: SwitchableRole =
    response.currentRole?.toUpperCase() === 'PROVIDER' ? 'PROVIDER' : 'CUSTOMER';

  clearPrivateQueryCache();
  resetTransientFeatureState();
  useAuthStore.getState().updateRoleSession(response.token, nextRole);
  const updatedUser = useAuthStore.getState().user;
  if (updatedUser) {
    await syncBackgroundAuth(response.token, updatedUser);
  }
  await wsClient.reconnectWithNewToken();
  return response;
}
