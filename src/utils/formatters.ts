import type { ActiveBooking, PaymentMethod, RawSpringPage, SpringPage } from '@/types/booking';

const REVIEW_WINDOW_MS = 168 * 60 * 60 * 1000;

/**
 * Parses Backend timestamps cleanly whether timezone offset is present (Instant)
 * or omitted (Java LocalDateTime formatted in server local time).
 */
export function parseBackendDateTime(raw?: string | null): number | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const hasExplicitZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed);
  if (hasExplicitZone) {
    const ts = Date.parse(trimmed);
    return Number.isFinite(ts) ? ts : null;
  }

  const normalized = trimmed.replace(' ', 'T');
  const match = normalized.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?$/,
  );
  if (match) {
    const [, y, m, d, hh, mm, ss = '0', frac = '0'] = match;
    const ms = Number(frac.slice(0, 3).padEnd(3, '0'));
    const localDate = new Date(
      Number(y),
      Number(m) - 1,
      Number(d),
      Number(hh),
      Number(mm),
      Number(ss),
      ms,
    );
    const ts = localDate.getTime();
    return Number.isFinite(ts) ? ts : null;
  }

  const fallback = Date.parse(trimmed);
  return Number.isFinite(fallback) ? fallback : null;
}

export function formatDistanceMeters(distanceM?: number | null): string | null {
  if (distanceM == null || !Number.isFinite(distanceM) || distanceM < 0) return null;
  if (distanceM < 1000) {
    return `${Math.round(distanceM)} m`;
  }
  const km = distanceM / 1000;
  return `${km >= 10 ? km.toFixed(0) : km.toFixed(1)} km`;
}

export function formatRouteDuration(seconds?: number | null): string | null {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return null;
  const mins = Math.max(1, Math.round(seconds / 60));
  return `~${mins} phút`;
}

export function formatIntegerWithDots(value?: number | string | null): string {
  if (value == null || value === '') return '';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '';
    const rounded = Math.round(value);
    const sign = rounded < 0 ? '-' : '';
    const digits = String(Math.abs(rounded));
    return `${sign}${digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
  }
  const digits = value.replace(/\D/g, '');
  if (!digits) return '';
  const normalized = digits.replace(/^0+(?=\d)/, '');
  return normalized.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function parseFormattedDigits(raw: string): number | undefined {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return undefined;
  const parsed = Number(digits);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function formatVnd(amount?: number | null): string {
  if (amount == null || !Number.isFinite(amount)) return '—';
  return `${formatIntegerWithDots(Math.round(amount))} đ`;
}

export function formatCountdownSeconds(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatTimeClock(timestampMs: number | null): string {
  if (!timestampMs || !Number.isFinite(timestampMs)) return 'Chưa có';
  return new Date(timestampMs).toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatDateTimeShort(raw?: string | null): string {
  const ms = parseBackendDateTime(raw);
  if (!ms) return '—';
  return new Date(ms).toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function normalizeSpringPage<T>(
  raw: RawSpringPage<T> | null | undefined,
  fallbackPage = 0,
  fallbackSize = 10,
): SpringPage<T> {
  const content = Array.isArray(raw?.content) ? raw.content : [];
  const meta = raw?.page;
  const page = typeof meta?.number === 'number' ? meta.number : (raw?.number ?? fallbackPage);
  const size = typeof meta?.size === 'number' ? meta.size : (raw?.size ?? fallbackSize);
  const totalElements =
    typeof meta?.totalElements === 'number'
      ? meta.totalElements
      : (raw?.totalElements ?? content.length);
  const totalPages =
    typeof meta?.totalPages === 'number'
      ? meta.totalPages
      : (raw?.totalPages ?? Math.max(1, Math.ceil(totalElements / Math.max(1, size))));
  const first = raw?.first ?? page <= 0;
  const last = raw?.last ?? page >= Math.max(0, totalPages - 1);

  return {
    content,
    page,
    size,
    totalElements,
    totalPages,
    first,
    last,
  };
}

export function formatPaymentMethodLabel(method?: PaymentMethod | null): string {
  if (method === 'CASH') return 'Tiền mặt';
  if (method === 'BANK_TRANSFER') return 'Chuyển khoản';
  return 'Chưa xác định';
}

export function formatLocalDateIso(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatDisplayDate(isoDate?: string | null): string {
  if (!isoDate) return '—';
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  const ms = parseBackendDateTime(isoDate);
  if (!ms) return isoDate;
  return new Date(ms).toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function formatBackendDateTime(raw?: string | null): string {
  const ms = parseBackendDateTime(raw);
  if (!ms) return '—';
  return new Date(ms).toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export type ReviewEligibilityState = 'NOT_APPLICABLE' | 'REVIEWED' | 'EXPIRED' | 'ELIGIBLE';

export interface ReviewEligibility {
  state: ReviewEligibilityState;
  deadlineMs: number | null;
  remainingMs: number;
  remainingText: string;
}

export function formatRemainingReviewTime(remainingMs: number): string {
  if (remainingMs <= 0) return 'Đã hết hạn đánh giá';
  const totalMinutes = Math.floor(remainingMs / 60_000);
  if (totalMinutes < 60) {
    const mins = Math.max(1, totalMinutes);
    return `Còn ${mins} phút để đánh giá`;
  }
  const totalHours = Math.floor(remainingMs / 3_600_000);
  if (totalHours < 24) {
    return `Còn ${totalHours} giờ để đánh giá`;
  }
  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  return remHours > 0
    ? `Còn ${days} ngày ${remHours} giờ để đánh giá`
    : `Còn ${days} ngày để đánh giá`;
}

export function getReviewEligibility(
  booking: Pick<
    ActiveBooking,
    'status' | 'isReviewed' | 'reviewDeadline' | 'completedAt' | 'updatedAt' | 'createdAt'
  >,
  nowMs: number = Date.now(),
): ReviewEligibility {
  if (booking.status !== 'COMPLETED') {
    return { state: 'NOT_APPLICABLE', deadlineMs: null, remainingMs: 0, remainingText: '' };
  }

  const explicitDeadlineMs = parseBackendDateTime(booking.reviewDeadline);
  const fallbackCompletedMs = parseBackendDateTime(
    booking.completedAt ?? booking.updatedAt ?? booking.createdAt,
  );
  const deadlineMs =
    explicitDeadlineMs ??
    (fallbackCompletedMs != null ? fallbackCompletedMs + REVIEW_WINDOW_MS : null);

  if (booking.isReviewed) {
    return {
      state: 'REVIEWED',
      deadlineMs,
      remainingMs: 0,
      remainingText: 'Đã đánh giá',
    };
  }

  if (deadlineMs == null || nowMs >= deadlineMs) {
    return {
      state: 'EXPIRED',
      deadlineMs,
      remainingMs: 0,
      remainingText: 'Đã hết hạn đánh giá (168 giờ)',
    };
  }

  const remainingMs = deadlineMs - nowMs;
  return {
    state: 'ELIGIBLE',
    deadlineMs,
    remainingMs,
    remainingText: formatRemainingReviewTime(remainingMs),
  };
}

export function formatShortBookingCode(bookingId: string): string {
  const cleaned = bookingId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  if (cleaned.length <= 8) return `#${cleaned}`;
  return `#${cleaned.slice(0, 8)}`;
}
