export const REDACTED_VALUE = '[REDACTED]';

const EXPECTED_NON_FATAL_API_KINDS = new Set<string>([
  'CANCELED',
  'OFFLINE',
  'VALIDATION',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'CONFLICT',
  'RATE_LIMITED',
  'BUSINESS_ERROR',
]);

const SENSITIVE_KEY_PATTERNS: RegExp[] = [
  /password/i,
  /passwd/i,
  /secret/i,
  /token/i,
  /authorization/i,
  /cookie/i,
  /api[-_]?key/i,
  /credential/i,
  /private[-_]?key/i,
  /\botp\b/i,
  /reset[-_]?code/i,
  /\bauth\b/i,
  /phone/i,
  /mobile/i,
  /\bsdt\b/i,
  /email/i,
  /full[-_]?name/i,
  /citizen/i,
  /\bcccd\b/i,
  /\bcmnd\b/i,
  /license[-_]?plate/i,
  /plate[-_]?number/i,
  /avatar/i,
  /payment/i,
  /card/i,
  /\bcvv\b/i,
  /\bcvc\b/i,
  /bank/i,
  /account[-_]?number/i,
  /\biban\b/i,
  /billing/i,
  /\bpin\b/i,
  /message[-_]?content/i,
  /chat[-_]?message/i,
  /chat[-_]?text/i,
  /text[-_]?content/i,
  /review[-_]?comment/i,
  /issue[-_]?description/i,
  /cancellation[-_]?reason/i,
  /\bchat\b/i,
  /\blatitude\b/i,
  /\blongitude\b/i,
  /\blat\b/i,
  /\blng\b/i,
  /\blon\b/i,
  /coords/i,
  /coordinates/i,
  /\blocation\b/i,
  /address/i,
  /street/i,
  /\bward\b/i,
  /district/i,
  /province/i,
  /\bgeo\b/i,
];

const SENSITIVE_CONSOLE_KEYWORDS = [
  'password',
  'authorization',
  'access_token',
  'refresh_token',
  'id_token',
  'sntrys_',
  'pk.eyj',
  'sk.eyj',
  'exponentpushtoken',
  'bearer ',
];

const MAX_SCRUB_DEPTH = 6;

export function isValidSentryDsn(dsn: string | null | undefined): boolean {
  if (typeof dsn !== 'string') return false;
  const trimmed = dsn.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    const validProtocol = parsed.protocol === 'http:' || parsed.protocol === 'https:';
    const hasKey = Boolean(parsed.username);
    const hasHost = Boolean(parsed.hostname);
    const hasProjectId = /\/\d+\/?$/.test(parsed.pathname);
    return validProtocol && hasKey && hasHost && hasProjectId;
  } catch {
    return false;
  }
}

export function isExpectedNonFatalError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const err = error as Record<string, unknown>;
  if (err.name === 'ZodError' || err.name === 'CanceledError' || err.code === 'ERR_CANCELED') {
    return true;
  }
  if (err.name === 'ApiError') {
    if (err.isCanceled === true || err.isOffline === true) {
      return true;
    }
    if (typeof err.kind === 'string' && EXPECTED_NON_FATAL_API_KINDS.has(err.kind)) {
      return true;
    }
  }
  return false;
}

export function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY_PATTERNS.some((pattern) => pattern.test(key));
}

export function scrubSensitiveString(input: string): string {
  if (!input) return input;
  let result = input;

  // Authorization Bearer tokens & raw JWTs
  result = result.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, `Bearer ${REDACTED_VALUE}`);
  result = result.replace(
    /\beyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g,
    REDACTED_VALUE,
  );

  // Mapbox tokens, Expo Push tokens, Sentry auth tokens
  result = result.replace(/\b(?:pk|sk)\.eyJ[A-Za-z0-9._-]+/g, REDACTED_VALUE);
  result = result.replace(/ExponentPushToken\[[^\]]+\]/gi, `ExponentPushToken[${REDACTED_VALUE}]`);
  result = result.replace(/\bsntrys_[A-Za-z0-9_=+-]+/gi, REDACTED_VALUE);

  // Sensitive URL query params or key=value / key: value pairs
  result = result.replace(
    /((?:password|passwd|access_token|refresh_token|id_token|reset_token|token|authorization|secret|api_key|apikey|phone_number|phone|sdt|otp|latitude|longitude|lat|lng|address)\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^&\s,;]+)/gi,
    `$1${REDACTED_VALUE}`,
  );

  // Email addresses
  result = result.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, REDACTED_VALUE);

  // Vietnamese & common formatted phone numbers
  result = result.replace(
    /(?<!\d)(?:\+84|84|0)(?:[\s.-]?)(?:3|5|7|8|9)(?:[\s.-]?\d){8}(?!\d)/g,
    REDACTED_VALUE,
  );

  // Exact GPS coordinate pairs (e.g. 10.7769, 106.7009)
  result = result.replace(/-?\d{1,3}\.\d{3,}\s*,\s*-?\d{1,3}\.\d{3,}/g, REDACTED_VALUE);

  return result;
}

export function scrubSensitiveObject(
  value: unknown,
  depth = 0,
  seen: WeakSet<object> = new WeakSet<object>(),
): unknown {
  if (typeof value === 'string') {
    return scrubSensitiveString(value);
  }
  if (value === null || value === undefined || typeof value !== 'object') {
    return value;
  }
  if (depth >= MAX_SCRUB_DEPTH) {
    return REDACTED_VALUE;
  }
  if (seen.has(value)) {
    return '[Circular]';
  }
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => scrubSensitiveObject(item, depth + 1, seen));
  }

  const output: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (isSensitiveKey(key)) {
      output[key] = REDACTED_VALUE;
    } else {
      output[key] = scrubSensitiveObject(entry, depth + 1, seen);
    }
  }
  return output;
}

export interface SanitizeEventOptions {
  isAlreadyCapturedByBoundary?: (error: unknown) => boolean;
}

export function sanitizeSentryBreadcrumb<T extends Record<string, unknown>>(
  breadcrumb: T,
): T | null {
  if (!breadcrumb || typeof breadcrumb !== 'object') {
    return null;
  }
  const category = typeof breadcrumb.category === 'string' ? breadcrumb.category.toLowerCase() : '';
  const rawMessage = typeof breadcrumb.message === 'string' ? breadcrumb.message : '';

  if (category === 'console' && rawMessage) {
    const lower = rawMessage.toLowerCase();
    if (SENSITIVE_CONSOLE_KEYWORDS.some((keyword) => lower.includes(keyword))) {
      return null;
    }
  }

  const next: Record<string, unknown> = { ...breadcrumb };

  if (typeof next.message === 'string') {
    next.message = scrubSensitiveString(next.message);
  }

  if (next.data && typeof next.data === 'object') {
    next.data = scrubSensitiveObject(next.data);
  }

  return next as T;
}

export function sanitizeSentryEvent<T extends Record<string, unknown>>(
  event: T,
  hint?: { originalException?: unknown },
  options?: SanitizeEventOptions,
): T | null {
  const originalException = hint?.originalException;

  if (isExpectedNonFatalError(originalException)) {
    return null;
  }

  const tags =
    event.tags && typeof event.tags === 'object' ? (event.tags as Record<string, unknown>) : null;
  const isBoundaryEvent = tags?.error_origin === 'react_error_boundary';

  if (
    originalException &&
    !isBoundaryEvent &&
    options?.isAlreadyCapturedByBoundary?.(originalException)
  ) {
    return null;
  }

  const next: Record<string, unknown> = { ...event };

  // Never attach user PII (email, phone, IP, username, geo)
  delete next.user;

  if (typeof next.message === 'string') {
    next.message = scrubSensitiveString(next.message);
  }

  if (next.request && typeof next.request === 'object') {
    const req = { ...(next.request as Record<string, unknown>) };
    delete req.cookies;
    delete req.data;
    if (typeof req.url === 'string') {
      req.url = scrubSensitiveString(req.url);
    }
    if (typeof req.query_string === 'string') {
      req.query_string = scrubSensitiveString(req.query_string);
    } else if (req.query_string && typeof req.query_string === 'object') {
      req.query_string = scrubSensitiveObject(req.query_string);
    }
    if (req.headers && typeof req.headers === 'object') {
      req.headers = scrubSensitiveObject(req.headers);
    }
    next.request = req;
  }

  if (next.extra && typeof next.extra === 'object') {
    next.extra = scrubSensitiveObject(next.extra);
  }

  if (next.tags && typeof next.tags === 'object') {
    next.tags = scrubSensitiveObject(next.tags);
  }

  if (next.contexts && typeof next.contexts === 'object') {
    const contexts = { ...(next.contexts as Record<string, unknown>) };
    delete contexts.geo;
    delete contexts.location;
    next.contexts = scrubSensitiveObject(contexts);
  }

  if (next.exception && typeof next.exception === 'object') {
    const exception = next.exception as Record<string, unknown>;
    if (Array.isArray(exception.values)) {
      next.exception = {
        ...exception,
        values: exception.values.map((item) => {
          if (!item || typeof item !== 'object') return item;
          const record = { ...(item as Record<string, unknown>) };
          if (typeof record.value === 'string') {
            record.value = scrubSensitiveString(record.value);
          }
          return record;
        }),
      };
    }
  }

  if (Array.isArray(next.breadcrumbs)) {
    next.breadcrumbs = next.breadcrumbs
      .map((crumb) =>
        crumb && typeof crumb === 'object'
          ? sanitizeSentryBreadcrumb(crumb as Record<string, unknown>)
          : null,
      )
      .filter((crumb): crumb is Record<string, unknown> => crumb !== null);
  }

  return next as T;
}
