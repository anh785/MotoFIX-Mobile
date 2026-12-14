import { focusManager, QueryClient } from '@tanstack/react-query';
import { AppState, Platform, type AppStateStatus } from 'react-native';
import { ApiError, normalizeApiError } from './errorHandler';

/**
 * Safe retry policy inherited from MotoFIX-Frontend:
 * - Never retry canceled requests, 4xx client/business errors, or Render cold starts
 *   (cold start requires user wait + manual retry rather than silent hammering).
 * - Never auto-retry mutations to prevent duplicate side effects.
 */
export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  if (failureCount >= 1) return false;
  const normalized = error instanceof ApiError ? error : normalizeApiError(error);
  if (normalized.isCanceled || normalized.isOffline || normalized.isServerWakingUp) {
    return false;
  }
  if (normalized.status >= 400 && normalized.status < 500) {
    return false;
  }
  return normalized.isNetworkError || normalized.isTimeout || normalized.status >= 500;
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 300_000,
      retry: shouldRetryQuery,
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
    },
    mutations: {
      retry: false,
    },
  },
});

export function clearPrivateQueryCache(): void {
  void queryClient.cancelQueries();
  queryClient.clear();
}

/**
 * Connects React Native AppState to TanStack Query's focusManager.
 */
export function subscribeAppStateFocus(): () => void {
  if (Platform.OS === 'web') {
    return () => {};
  }
  const subscription = AppState.addEventListener('change', (status: AppStateStatus) => {
    focusManager.setFocused(status === 'active');
  });
  return () => {
    subscription.remove();
  };
}
