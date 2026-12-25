import * as Sentry from '@sentry/react-native';
import type { ComponentType } from 'react';
import { env } from '@/config/env';
import {
  isValidSentryDsn,
  sanitizeSentryBreadcrumb,
  sanitizeSentryEvent,
  scrubSensitiveString,
} from './sentrySanitizer';

let initialized = false;
let enabled = false;
let capturedBoundaryErrors = new WeakSet<object>();

export interface InitSentryOverrides {
  dsn?: string | null;
  environment?: string;
}

export interface SentryStatusSnapshot {
  initialized: boolean;
  enabled: boolean;
  environment: string;
  dsnConfigured: boolean;
}

export interface SendSentryTestErrorResult {
  sent: boolean;
  eventId: string | null;
  reason?: 'disabled_in_production' | 'dsn_not_configured' | 'capture_failed';
}

export function hasBoundaryCapturedError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && capturedBoundaryErrors.has(error);
}

export function initSentry(overrides?: InitSentryOverrides): boolean {
  if (initialized) {
    return enabled;
  }
  initialized = true;

  const dsn = overrides?.dsn !== undefined ? overrides.dsn : env.sentryDsn;
  if (!isValidSentryDsn(dsn)) {
    enabled = false;
    return false;
  }

  try {
    Sentry.init({
      dsn: dsn as string,
      enabled: true,
      environment: overrides?.environment ?? env.appEnv,
      debug: false,
      sendDefaultPii: false,
      attachStacktrace: true,
      tracesSampleRate: 0,
      profilesSampleRate: 0,
      replaysSessionSampleRate: 0,
      replaysOnErrorSampleRate: 0,
      beforeSend: (event, hint) =>
        sanitizeSentryEvent(event as unknown as Record<string, unknown>, hint, {
          isAlreadyCapturedByBoundary: hasBoundaryCapturedError,
        }) as unknown as typeof event | null,
      beforeBreadcrumb: (breadcrumb) =>
        sanitizeSentryBreadcrumb(
          breadcrumb as unknown as Record<string, unknown>,
        ) as unknown as typeof breadcrumb | null,
    });
    enabled = true;
  } catch {
    enabled = false;
  }

  return enabled;
}

export function captureErrorBoundaryException(
  error: Error,
  componentStack?: string | null,
  boundaryName = 'AppErrorBoundary',
): string | null {
  if (hasBoundaryCapturedError(error)) {
    return null;
  }
  capturedBoundaryErrors.add(error);

  if (!enabled) {
    return null;
  }

  try {
    let eventId: string | null = null;
    Sentry.withScope((scope) => {
      scope.setLevel('error');
      scope.setTag('error_origin', 'react_error_boundary');
      scope.setTag('error_boundary', boundaryName);
      if (componentStack) {
        scope.setContext('react', {
          componentStack: scrubSensitiveString(componentStack),
        });
      }
      const captured = Sentry.captureException(error);
      eventId = typeof captured === 'string' ? captured : null;
    });
    return eventId;
  } catch {
    return null;
  }
}

export function wrapRootWithSentry<P extends Record<string, unknown>>(
  Component: ComponentType<P>,
): ComponentType<P> {
  try {
    if (typeof Sentry.wrap === 'function') {
      return Sentry.wrap(Component);
    }
  } catch {
    // Fallback safely if Sentry wrapper is unavailable in the runtime
  }
  return Component;
}

export function isSentryDevToolsEnabled(): boolean {
  return typeof __DEV__ !== 'undefined' && __DEV__ === true && env.appEnv !== 'production';
}

export function getSentryStatus(): SentryStatusSnapshot {
  return {
    initialized,
    enabled,
    environment: env.appEnv,
    dsnConfigured: isValidSentryDsn(env.sentryDsn),
  };
}

export function sendSentryTestError(): SendSentryTestErrorResult {
  if (!isSentryDevToolsEnabled()) {
    return { sent: false, eventId: null, reason: 'disabled_in_production' };
  }
  if (!enabled) {
    return { sent: false, eventId: null, reason: 'dsn_not_configured' };
  }

  try {
    let eventId: string | null = null;
    Sentry.withScope((scope) => {
      scope.setLevel('error');
      scope.setTag('test_trigger', 'dev_harness');
      scope.setTag('error_origin', 'dev_test_harness');
      const captured = Sentry.captureException(
        new Error('[MotoFIX][DEV] Sentry verification test error'),
      );
      eventId = typeof captured === 'string' ? captured : null;
    });
    return { sent: true, eventId };
  } catch {
    return { sent: false, eventId: null, reason: 'capture_failed' };
  }
}

export function __resetSentryForTests(): void {
  initialized = false;
  enabled = false;
  capturedBoundaryErrors = new WeakSet<object>();
}
