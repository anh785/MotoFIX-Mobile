import * as Sentry from '@sentry/react-native';
import { ApiError } from '@/api/errorHandler';
import { env } from '@/config/env';
import {
  __resetSentryForTests,
  captureErrorBoundaryException,
  hasBoundaryCapturedError,
  initSentry,
  isSentryDevToolsEnabled,
  sendSentryTestError,
} from '@/monitoring/sentry';
import {
  isExpectedNonFatalError,
  isValidSentryDsn,
  REDACTED_VALUE,
  sanitizeSentryBreadcrumb,
  sanitizeSentryEvent,
  scrubSensitiveString,
} from '@/monitoring/sentrySanitizer';

const SAMPLE_VALID_DSN = 'https://publickey123@o123456.ingest.sentry.io/9876543';

describe('Sentry monitoring & sanitization', () => {
  const originalAppEnv = env.appEnv;

  beforeEach(() => {
    __resetSentryForTests();
    jest.clearAllMocks();
    (env as { appEnv: string }).appEnv = originalAppEnv;
  });

  afterEach(() => {
    (env as { appEnv: string }).appEnv = originalAppEnv;
  });

  test('isValidSentryDsn validates DSN format safely', () => {
    expect(isValidSentryDsn(SAMPLE_VALID_DSN)).toBe(true);
    expect(isValidSentryDsn('')).toBe(false);
    expect(isValidSentryDsn(null)).toBe(false);
    expect(isValidSentryDsn('not-a-url')).toBe(false);
    expect(isValidSentryDsn('https://example.com/123')).toBe(false);
    expect(isValidSentryDsn('https://key@example.com/not-a-number')).toBe(false);
  });

  test('initSentry initializes only once with privacy-safe defaults', () => {
    const first = initSentry({ dsn: SAMPLE_VALID_DSN, environment: 'development' });
    const second = initSentry({ dsn: SAMPLE_VALID_DSN, environment: 'production' });

    expect(first).toBe(true);
    expect(second).toBe(true);
    expect(Sentry.init).toHaveBeenCalledTimes(1);
    expect(Sentry.init).toHaveBeenCalledWith(
      expect.objectContaining({
        dsn: SAMPLE_VALID_DSN,
        enabled: true,
        environment: 'development',
        sendDefaultPii: false,
        tracesSampleRate: 0,
        profilesSampleRate: 0,
        replaysSessionSampleRate: 0,
        replaysOnErrorSampleRate: 0,
      }),
    );
  });

  test('initSentry gracefully no-ops when DSN is missing or invalid', () => {
    expect(initSentry({ dsn: null })).toBe(false);
    expect(Sentry.init).not.toHaveBeenCalled();

    __resetSentryForTests();
    expect(initSentry({ dsn: 'invalid-dsn' })).toBe(false);
    expect(Sentry.init).not.toHaveBeenCalled();

    const err = new Error('render boom');
    expect(captureErrorBoundaryException(err, '<Screen />')).toBeNull();
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  test('isExpectedNonFatalError filters business/validation/canceled/offline errors', () => {
    expect(
      isExpectedNonFatalError(
        new ApiError({ status: 400, kind: 'VALIDATION', message: 'Sai mật khẩu' }),
      ),
    ).toBe(true);
    expect(
      isExpectedNonFatalError(
        new ApiError({ status: 0, kind: 'CANCELED', message: 'Canceled', isCanceled: true }),
      ),
    ).toBe(true);
    expect(
      isExpectedNonFatalError(
        new ApiError({ status: 0, kind: 'OFFLINE', message: 'Offline', isOffline: true }),
      ),
    ).toBe(true);
    expect(isExpectedNonFatalError({ name: 'ZodError' })).toBe(true);
    expect(
      isExpectedNonFatalError(
        new ApiError({ status: 500, kind: 'SERVER_ERROR', message: 'Internal error' }),
      ),
    ).toBe(false);
    expect(isExpectedNonFatalError(new TypeError('Cannot read properties of undefined'))).toBe(
      false,
    );
  });

  test('scrubSensitiveString redacts tokens, emails, phones, and GPS coordinates', () => {
    const raw =
      'Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc ' +
      'email=user@motofix.vn phone=0901234567 alt=+84987654321 ' +
      'coords=10.7769, 106.7009 mapbox=pk.eyJ1IjoiaWQiLCJhIjoiYiJ9.sig ' +
      'push=ExponentPushToken[secretToken] sentry=sntrys_abc123=';

    const scrubbed = scrubSensitiveString(raw);
    expect(scrubbed).not.toContain('eyJhbGciOiJIUzI1NiJ9');
    expect(scrubbed).not.toContain('user@motofix.vn');
    expect(scrubbed).not.toContain('0901234567');
    expect(scrubbed).not.toContain('+84987654321');
    expect(scrubbed).not.toContain('10.7769');
    expect(scrubbed).not.toContain('106.7009');
    expect(scrubbed).not.toContain('pk.eyJ');
    expect(scrubbed).not.toContain('secretToken');
    expect(scrubbed).not.toContain('sntrys_abc123');
    expect(scrubbed).toContain(REDACTED_VALUE);
  });

  test('sanitizeSentryEvent removes user PII, sensitive extras, and drops expected ApiError', () => {
    const businessErr = new ApiError({
      status: 401,
      kind: 'UNAUTHORIZED',
      message: 'Email hoặc mật khẩu không chính xác.',
    });
    expect(sanitizeSentryEvent({ message: 'Login failed' }, { originalException: businessErr })).toBeNull();

    const sanitized = sanitizeSentryEvent(
      {
        user: { id: 'u1', email: 'test@example.com', ip_address: '1.2.3.4' },
        message: 'Unexpected error for 0901234567',
        request: {
          url: 'https://api.example.com/api/auth?token=abc',
          cookies: 'refresh=xyz',
          data: { password: 'secret' },
          headers: { Authorization: 'Bearer secret.jwt.token' },
        },
        contexts: {
          geo: { city: 'HCM' },
          location: { lat: 10.7769, lng: 106.7009 },
          device: { model: 'Android' },
        },
        extra: {
          password: 'my-password',
          phoneNumber: '0901234567',
          paymentInfo: { cardNumber: '4111-1111' },
          messageContent: 'Hello mechanic',
          address: '123 Nguyen Hue',
          latitude: 10.7769,
          longitude: 106.7009,
          safeTag: 'ok',
        },
        breadcrumbs: [
          { category: 'console', message: 'Authorization Bearer secret' },
          { category: 'ui.click', message: 'User tapped button 0901234567', data: { lat: 10.7769 } },
        ],
      },
      { originalException: new TypeError('Unexpected render crash') },
    );

    expect(sanitized).not.toBeNull();
    expect(sanitized?.user).toBeUndefined();
    expect((sanitized?.request as Record<string, unknown>)?.cookies).toBeUndefined();
    expect((sanitized?.request as Record<string, unknown>)?.data).toBeUndefined();
    expect((sanitized?.contexts as Record<string, unknown>)?.geo).toBeUndefined();
    expect((sanitized?.contexts as Record<string, unknown>)?.location).toBeUndefined();
    expect((sanitized?.extra as Record<string, unknown>)?.password).toBe(REDACTED_VALUE);
    expect((sanitized?.extra as Record<string, unknown>)?.phoneNumber).toBe(REDACTED_VALUE);
    expect((sanitized?.extra as Record<string, unknown>)?.paymentInfo).toBe(REDACTED_VALUE);
    expect((sanitized?.extra as Record<string, unknown>)?.messageContent).toBe(REDACTED_VALUE);
    expect((sanitized?.extra as Record<string, unknown>)?.address).toBe(REDACTED_VALUE);
    expect((sanitized?.extra as Record<string, unknown>)?.latitude).toBe(REDACTED_VALUE);
    expect((sanitized?.extra as Record<string, unknown>)?.safeTag).toBe('ok');
    expect((sanitized?.breadcrumbs as unknown[])?.length).toBe(1);
    expect(
      ((sanitized?.breadcrumbs as Record<string, unknown>[])[0].data as Record<string, unknown>).lat,
    ).toBe(REDACTED_VALUE);
  });

  test('sanitizeSentryBreadcrumb drops sensitive console logs and scrubs data', () => {
    expect(
      sanitizeSentryBreadcrumb({ category: 'console', message: 'access_token=abc' }),
    ).toBeNull();

    const cleaned = sanitizeSentryBreadcrumb({
      category: 'http',
      message: 'GET /bookings?phone=0901234567',
      data: { address: 'District 1', status_code: 500 },
    });
    expect(cleaned).not.toBeNull();
    expect(cleaned?.message).not.toContain('0901234567');
    expect((cleaned?.data as Record<string, unknown>)?.address).toBe(REDACTED_VALUE);
    expect((cleaned?.data as Record<string, unknown>)?.status_code).toBe(500);
  });

  test('deduplicates Error Boundary captures and blocks duplicate global beforeSend', () => {
    initSentry({ dsn: SAMPLE_VALID_DSN, environment: 'development' });
    const err = new Error('Unique boundary error');

    const firstId = captureErrorBoundaryException(err, '\n    at BrokenChild', 'TestBoundary');
    const secondId = captureErrorBoundaryException(err, '\n    at BrokenChild', 'TestBoundary');

    expect(firstId).toBe('mock-sentry-event-id');
    expect(secondId).toBeNull();
    expect(hasBoundaryCapturedError(err)).toBe(true);
    expect(Sentry.captureException).toHaveBeenCalledTimes(1);

    const droppedDuplicate = sanitizeSentryEvent(
      { message: err.message, tags: { error_origin: 'global_handler' } },
      { originalException: err },
      { isAlreadyCapturedByBoundary: hasBoundaryCapturedError },
    );
    expect(droppedDuplicate).toBeNull();

    const allowedBoundaryEvent = sanitizeSentryEvent(
      { message: err.message, tags: { error_origin: 'react_error_boundary' } },
      { originalException: err },
      { isAlreadyCapturedByBoundary: hasBoundaryCapturedError },
    );
    expect(allowedBoundaryEvent).not.toBeNull();
  });

  test('dev-only Sentry test error is blocked in production environment', () => {
    initSentry({ dsn: SAMPLE_VALID_DSN, environment: 'production' });
    (env as { appEnv: string }).appEnv = 'production';

    expect(isSentryDevToolsEnabled()).toBe(false);
    const result = sendSentryTestError();
    expect(result).toEqual({
      sent: false,
      eventId: null,
      reason: 'disabled_in_production',
    });
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });
});
