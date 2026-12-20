import { AxiosError, AxiosHeaders } from 'axios';
import { normalizeApiError, registerOfflineDetector } from '@/api/errorHandler';
import {
  buildMobileDirectionsCandidates,
  buildRescueLocationSharePayload,
  canShowProviderDirections,
} from '@/features/bookings/utils/navigationLinksPure';
import { resolveProviderToggleVisualState } from '@/features/provider/utils/toggleVisualState';
import {
  canCustomerCancelBooking,
  canProviderCancelBooking,
  canProviderCompleteBooking,
  canProviderRollbackQuote,
  canReadBookingChat,
  canSendBookingChat,
  canTrackProviderLocation,
  canViewBookingRoute,
  findAcceptedQuote,
  findPendingQuote,
  isBookingChatReadOnly,
  isNewerLocationSample,
} from '@/utils/bookingRules';
import {
  formatBackendDateTime,
  formatCountdownSeconds,
  formatDateTimeShort,
  formatDisplayDate,
  formatDistanceMeters,
  formatIntegerWithDots,
  formatLocalDateIso,
  formatPaymentMethodLabel,
  formatRemainingReviewTime,
  formatRouteDuration,
  formatShortBookingCode,
  formatTimeClock,
  formatVnd,
  getReviewEligibility,
  normalizeSpringPage,
  parseBackendDateTime,
  parseFormattedDigits,
} from '@/utils/formatters';
import {
  getDefaultRouteForRole,
  getDefaultRouteForUser,
  getRoleLabel,
  getThemeForRole,
  hasRoleAccess,
  resolveActiveRole,
} from '@/utils/roles';

describe('Booking, Navigation, Error & Role Logic (Jest Unit — AAA)', () => {
  afterEach(() => {
    registerOfflineDetector(null);
  });

  it('enforces booking state machine transitions accurately', () => {
    // Arrange
    const pendingQuote = { id: 'q-p', status: 'PENDING' } as never;
    const acceptedQuote = { id: 'q-a', status: 'ACCEPTED' } as never;

    // Act & Assert
    expect(canCustomerCancelBooking({ status: 'SEARCHING' }, [])).toBe(true);
    expect(canCustomerCancelBooking({ status: 'IN_PROGRESS' }, [])).toBe(false);
    expect(canCustomerCancelBooking({ status: 'IN_PROGRESS' }, [pendingQuote])).toBe(true);
    expect(canProviderCancelBooking({ status: 'PROVIDER_EN_ROUTE' })).toBe(true);
    expect(canProviderCancelBooking({ status: 'COMPLETED' })).toBe(false);
    expect(canProviderCompleteBooking({ status: 'IN_PROGRESS' }, [acceptedQuote])).toBe(true);
    expect(canProviderCompleteBooking({ status: 'INSPECTING' }, [acceptedQuote])).toBe(false);
    expect(
      canProviderRollbackQuote({ status: 'IN_PROGRESS' }, [acceptedQuote, pendingQuote]),
    ).toBe(true);
    expect(canProviderRollbackQuote({ status: 'INSPECTING' }, [pendingQuote])).toBe(false);

    expect(findPendingQuote([acceptedQuote, pendingQuote])).toBe(pendingQuote);
    expect(findAcceptedQuote([acceptedQuote, pendingQuote])).toBe(acceptedQuote);
    expect(canTrackProviderLocation({ status: 'PROVIDER_EN_ROUTE' })).toBe(true);
    expect(canTrackProviderLocation({ status: 'INSPECTING' })).toBe(false);
    expect(canViewBookingRoute({ status: 'PROVIDER_EN_ROUTE' }, 'CUSTOMER')).toBe(true);
    expect(canViewBookingRoute({ status: 'PROVIDER_SELECTED' }, 'PROVIDER')).toBe(true);
    expect(canViewBookingRoute({ status: 'SEARCHING' }, 'ADMIN')).toBe(false);
    expect(canReadBookingChat({ status: 'SEARCHING' })).toBe(false);
    expect(canReadBookingChat({ status: 'IN_PROGRESS' })).toBe(true);
    expect(canSendBookingChat({ status: 'IN_PROGRESS' })).toBe(true);
    expect(canSendBookingChat({ status: 'COMPLETED' })).toBe(false);
    expect(isBookingChatReadOnly({ status: 'CANCELLED' })).toBe(true);
    expect(isBookingChatReadOnly({ status: 'IN_PROGRESS' })).toBe(false);
  });

  it('guards live tracking against stale out-of-order GPS samples', () => {
    // Arrange
    const current = {
      latitude: 10.77,
      longitude: 106.7,
      recordedAt: '2026-12-19T10:00:30Z',
    };
    const stale = {
      latitude: 10.76,
      longitude: 106.69,
      recordedAt: '2026-12-19T10:00:10Z',
    };
    const fresh = {
      latitude: 10.78,
      longitude: 106.71,
      recordedAt: '2026-12-19T10:00:45Z',
    };

    // Act & Assert (signature: isNewerLocationSample(incoming, current))
    expect(isNewerLocationSample(stale, current)).toBe(false);
    expect(isNewerLocationSample(fresh, current)).toBe(true);
    expect(isNewerLocationSample({ latitude: 999, longitude: 106.7 }, current)).toBe(false);
    expect(
      isNewerLocationSample(
        { latitude: 10.78, longitude: 106.71, updatedAt: '2026-12-19T10:01:00Z' },
        { latitude: 10.77, longitude: 106.7, updatedAt: '2026-12-19T10:00:00Z' },
      ),
    ).toBe(true);
  });

  it('builds directions candidates and rescue location share payload safely', () => {
    // Arrange & Act
    const candidates = buildMobileDirectionsCandidates(10.7769, 106.7009, 'android');
    const share = buildRescueLocationSharePayload({
      latitude: 10.7769,
      longitude: 106.7009,
      address: '123 Lê Lợi, Q1',
    });

    // Assert
    expect(candidates.length).toBeGreaterThan(0);
    expect(canShowProviderDirections('PROVIDER_EN_ROUTE')).toBe(true);
    expect(canShowProviderDirections('COMPLETED')).toBe(false);
    expect(buildMobileDirectionsCandidates(10.77, 106.7, 'ios')[0]).toContain('maps://');
    expect(buildMobileDirectionsCandidates(10.77, 106.7, 'web')[0]).toContain('https://');
    expect(buildMobileDirectionsCandidates(999, 106.7, 'android')).toEqual([]);
    expect(buildRescueLocationSharePayload({ latitude: 999, longitude: 106.7 })).toBeNull();
    expect(share?.message).toContain('123 Lê Lợi, Q1');
    expect(share?.message).toContain('10.7769');
    expect(share?.message).not.toContain('Bearer');
  });

  it('formats currency, distance, countdown, and Spring pages', () => {
    // Arrange & Act & Assert
    expect(formatVnd(120000)).toContain('120');
    expect(formatDistanceMeters(650)).toBe('650 m');
    expect(formatDistanceMeters(2350)).toBe('2.4 km');
    expect(formatCountdownSeconds(125)).toBe('2:05');

    const viaDto = normalizeSpringPage<{ id: string }>(
      { content: [{ id: '1' }], page: { totalElements: 1, totalPages: 1, number: 0, size: 10 } },
      0,
      10,
    );
    expect(viaDto.totalElements).toBe(1);
    expect(viaDto.content).toHaveLength(1);

    expect(parseBackendDateTime('2026-12-19 10:30:00')).toBeGreaterThan(0);
    expect(parseBackendDateTime('invalid-date')).toBeNull();
    expect(formatRouteDuration(125)).toBe('~2 phút');
    expect(formatRouteDuration(0)).toBeNull();
    expect(formatIntegerWithDots('00125000')).toBe('125.000');
    expect(parseFormattedDigits('125.000 đ')).toBe(125000);
    expect(parseFormattedDigits('abc')).toBeUndefined();
    expect(formatTimeClock(Date.UTC(2026, 11, 19, 10, 0, 0)).length).toBeGreaterThan(0);
    expect(formatTimeClock(null)).toBe('Chưa có');
    expect(formatDateTimeShort('2026-12-19T10:00:00Z').length).toBeGreaterThan(0);
    expect(formatPaymentMethodLabel('CASH')).toBe('Tiền mặt');
    expect(formatPaymentMethodLabel('BANK_TRANSFER')).toBe('Chuyển khoản');
    expect(formatPaymentMethodLabel(null)).toBe('Chưa xác định');
    expect(formatLocalDateIso(new Date(2026, 11, 19))).toBe('2026-12-19');
    expect(formatDisplayDate('2026-12-19')).toBe('19/12/2026');
    expect(formatDisplayDate(null)).toBe('—');
    expect(formatBackendDateTime('2026-12-19T10:00:00Z').length).toBeGreaterThan(0);
    expect(formatRemainingReviewTime(0)).toBe('Đã hết hạn đánh giá');
    expect(formatRemainingReviewTime(30 * 60_000)).toContain('30 phút');
    expect(formatRemainingReviewTime(5 * 3_600_000)).toContain('5 giờ');
    expect(formatRemainingReviewTime(49 * 3_600_000)).toContain('2 ngày 1 giờ');
    expect(formatShortBookingCode('abcdef12-3456-7890')).toBe('#ABCDEF12');

    const completedAt = '2026-12-19T10:00:00Z';
    const completedMs = Date.parse(completedAt);
    expect(getReviewEligibility({ status: 'IN_PROGRESS' }, completedMs).state).toBe('NOT_APPLICABLE');
    expect(
      getReviewEligibility({ status: 'COMPLETED', isReviewed: true, completedAt }, completedMs).state,
    ).toBe('REVIEWED');
    expect(
      getReviewEligibility({ status: 'COMPLETED', isReviewed: false, completedAt }, completedMs + 1000)
        .state,
    ).toBe('ELIGIBLE');
    expect(
      getReviewEligibility(
        { status: 'COMPLETED', isReviewed: false, completedAt },
        completedMs + 200 * 3_600_000,
      ).state,
    ).toBe('EXPIRED');
  });

  it('normalizes offline, 409 conflict, and timeout API errors properly', () => {
    // Arrange
    registerOfflineDetector(() => true);
    const offlineErr = new AxiosError('Network Error');

    // Act
    const normalizedOffline = normalizeApiError(offlineErr);

    // Assert
    expect(normalizedOffline.kind).toBe('OFFLINE');

    // Arrange 409 conflict
    registerOfflineDetector(() => false);
    const conflictErr = new AxiosError(
      'Conflict',
      'ERR_BAD_REQUEST',
      undefined,
      undefined,
      {
        status: 409,
        statusText: 'Conflict',
        headers: new AxiosHeaders(),
        config: { headers: new AxiosHeaders() },
        data: { message: 'Đang có đơn cứu hộ', bookingId: 'b-1', bookingStatus: 'IN_PROGRESS' },
      },
    );
    const normalizedConflict = normalizeApiError(conflictErr);
    expect(normalizedConflict.status).toBe(409);
    expect(normalizedConflict.bookingId).toBe('b-1');

    // Arrange timeout, network, 502/503/504, 503 with message, 403, 500, and unknown errors
    const timeoutErr = new AxiosError('timeout', 'ECONNABORTED');
    const normalizedTimeout = normalizeApiError(timeoutErr);
    expect(normalizedTimeout.kind).toBe('TIMEOUT');
    expect(normalizedTimeout.message).not.toMatch(/render|ngủ đông/i);

    const networkErr = new AxiosError('Network Error', 'ERR_NETWORK');
    const normalizedNetwork = normalizeApiError(networkErr);
    expect(normalizedNetwork.kind).toBe('NETWORK_UNAVAILABLE');
    expect(normalizedNetwork.message).not.toMatch(/render|ngủ đông/i);

    for (const status of [502, 503, 504]) {
      const gwErr = new AxiosError('Bad Gateway', 'ERR_BAD_RESPONSE', undefined, undefined, {
        status,
        statusText: 'Bad Gateway',
        headers: new AxiosHeaders(),
        config: { headers: new AxiosHeaders() },
        data: {},
      });
      const normalizedGw = normalizeApiError(gwErr);
      expect(normalizedGw.kind).toBe('BACKEND_UNAVAILABLE');
      expect(normalizedGw.message).toBe('Máy chủ tạm thời không khả dụng. Vui lòng thử lại sau.');
      expect(normalizedGw.message).not.toMatch(/render|ngủ đông/i);
    }

    const safe503 = new AxiosError('Service Unavailable', 'ERR_BAD_RESPONSE', undefined, undefined, {
      status: 503,
      statusText: 'Service Unavailable',
      headers: new AxiosHeaders(),
      config: { headers: new AxiosHeaders() },
      data: { message: 'Dịch vụ gọi thoại chưa được cấu hình' },
    });
    expect(normalizeApiError(safe503).message).toBe('Dịch vụ gọi thoại chưa được cấu hình');

    const forbiddenErr = new AxiosError('Forbidden', 'ERR_BAD_REQUEST', undefined, undefined, {
      status: 403,
      statusText: 'Forbidden',
      headers: new AxiosHeaders(),
      config: { headers: new AxiosHeaders() },
      data: { message: 'Không có quyền truy cập' },
    });
    expect(normalizeApiError(forbiddenErr).status).toBe(403);

    const serverErr = new AxiosError('Server Error', 'ERR_BAD_RESPONSE', undefined, undefined, {
      status: 500,
      statusText: 'Internal Server Error',
      headers: new AxiosHeaders(),
      config: { headers: new AxiosHeaders() },
      data: {},
    });
    expect(normalizeApiError(serverErr).status).toBe(500);
    expect(normalizeApiError(new Error('Boom')).message).toBeTruthy();
  });

  it('resolves user roles, default routes, and Provider toggle visual states', () => {
    // Arrange & Act & Assert
    expect(
      resolveActiveRole({
        id: 'u1',
        fullName: 'A',
        email: 'a@b.com',
        roles: ['ADMIN'],
        currentRole: 'ADMIN',
        gender: null,
      }),
    ).toBe('ADMIN');
    expect(
      getDefaultRouteForUser({
        id: 'u2',
        fullName: 'B',
        email: 'b@c.com',
        roles: ['CUSTOMER', 'PROVIDER'],
        currentRole: 'PROVIDER',
        gender: null,
      }),
    ).toBe('/provider');

    expect(resolveProviderToggleVisualState(false, null)).toEqual({
      phase: 'OFF',
      thumbOnRight: false,
      trackTone: 'off',
    });
    expect(resolveProviderToggleVisualState(false, true)).toEqual({
      phase: 'TURNING_ON',
      thumbOnRight: true,
      trackTone: 'pending_green',
    });
    expect(resolveProviderToggleVisualState(true, null)).toEqual({
      phase: 'ON',
      thumbOnRight: true,
      trackTone: 'active_green',
    });
    expect(resolveProviderToggleVisualState(true, false)).toEqual({
      phase: 'TURNING_OFF',
      thumbOnRight: true,
      trackTone: 'pending_green',
    });

    expect(getDefaultRouteForRole('CUSTOMER')).toBe('/customer');
    expect(getDefaultRouteForRole('PROVIDER')).toBe('/provider');
    expect(getDefaultRouteForRole('ADMIN')).toBe('/admin');
    expect(getDefaultRouteForRole(null)).toBe('/login');
    expect(getThemeForRole('ADMIN')).toBe('admin');
    expect(getThemeForRole('PROVIDER')).toBe('provider');
    expect(getThemeForRole('CUSTOMER')).toBe('customer');
    expect(getRoleLabel('ADMIN')).toBe('Quản trị viên');
    expect(getRoleLabel('PROVIDER')).toBe('Đối tác thợ sửa xe');
    expect(getRoleLabel('CUSTOMER')).toBe('Khách hàng');
    expect(getRoleLabel(null)).toBe('Người dùng');
    expect(
      hasRoleAccess(
        { roles: ['ADMIN', 'CUSTOMER'], currentRole: 'CUSTOMER' },
        ['ADMIN'],
      ),
    ).toBe(true);
    expect(hasRoleAccess(null, ['CUSTOMER'])).toBe(false);
  });
});
