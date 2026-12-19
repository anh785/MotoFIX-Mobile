import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { googleRegisterSchema } from '../../src/features/auth/schemas/googleRegisterSchema.ts';
import {
  isValidExpoPushToken,
  parsePushNotificationData,
  resolvePushNavigationTarget,
  shouldDisplayForegroundNotification,
} from '../../src/features/notifications/services/pushNotificationPure.ts';
import {
  resolveProviderGpsMode,
  isProviderGpsStale,
  selectBestLocationSample,
  shouldUploadBackgroundSample,
} from '../../src/features/provider/services/providerBackgroundLocationPure.ts';

describe('Phase 08 Provider Background GPS, Native Push & Google Auth (Mobile)', () => {
  it('accepts a real stationary fix at 200 m and the inclusive five-minute age limit', () => {
    const now = 1_800_000_000_000;
    const point = { latitude: 10.772, longitude: 106.702, heading: null, speed: 0 };
    const boundary = { ...point, accuracy: 200, timestamp: now - 300_000 };
    assert.equal(isProviderGpsStale(boundary.timestamp, now), false);
    assert.equal(isProviderGpsStale(boundary.timestamp - 1, now), true);
    assert.equal(selectBestLocationSample([boundary], now), boundary);
    assert.equal(selectBestLocationSample([{ ...boundary, accuracy: 199 }], now)?.accuracy, 199);
    assert.equal(selectBestLocationSample([{ ...boundary, accuracy: 200.01 }], now), null);
    assert.equal(selectBestLocationSample([{ ...boundary, accuracy: null }], now), null);
    const previous = { ...point, uploadedAtMs: now - 30_000, recordedAtMs: now - 30_000 };
    assert.equal(shouldUploadBackgroundSample({ ...boundary, timestamp: now }, previous, 'IDLE_ONLINE', now), true);
    assert.equal(shouldUploadBackgroundSample({ ...boundary, timestamp: previous.recordedAtMs },
      previous, 'IDLE_ONLINE', now), false);
  });
  it('resolves provider GPS mode accurately across roles, approval, online, and booking status', () => {
    assert.equal(
      resolveProviderGpsMode({
        role: 'CUSTOMER',
        approvalStatus: 'APPROVED',
        isActive: true,
        bookingStatus: 'PROVIDER_EN_ROUTE',
      }),
      'OFF',
    );
    assert.equal(
      resolveProviderGpsMode({
        role: 'PROVIDER',
        approvalStatus: 'PENDING',
        isActive: true,
        bookingStatus: null,
      }),
      'OFF',
    );
    assert.equal(
      resolveProviderGpsMode({
        role: 'PROVIDER',
        approvalStatus: 'APPROVED',
        isActive: false,
        bookingStatus: 'COMPLETED',
      }),
      'OFF',
    );
    assert.equal(
      resolveProviderGpsMode({
        role: 'PROVIDER',
        approvalStatus: 'APPROVED',
        isActive: true,
        bookingStatus: null,
      }),
      'IDLE_ONLINE',
    );
    assert.equal(
      resolveProviderGpsMode({
        role: 'PROVIDER',
        approvalStatus: 'APPROVED',
        isActive: false,
        bookingStatus: 'PROVIDER_EN_ROUTE',
      }),
      'EN_ROUTE',
    );
  });

  it('filters inaccurate or stale GPS samples and deduplicates high-frequency background uploads', () => {
    const now = 1_700_000_000_000;
    const best = selectBestLocationSample(
      [
        {
          latitude: 10.77,
          longitude: 106.7,
          accuracy: 250,
          heading: null,
          speed: null,
          timestamp: now - 1000,
        },
        {
          latitude: 10.771,
          longitude: 106.701,
          accuracy: 18,
          heading: null,
          speed: null,
          timestamp: now - 400_000,
        },
        {
          latitude: 10.772,
          longitude: 106.702,
          accuracy: 12,
          heading: 90,
          speed: 5,
          timestamp: now - 5_000,
        },
      ],
      now,
    );
    assert.ok(best);
    assert.equal(best.latitude, 10.772);

    // Too soon (<20s) in IDLE_ONLINE -> skip
    assert.equal(
      shouldUploadBackgroundSample(
        best,
        { latitude: 10.772, longitude: 106.702, uploadedAtMs: now - 5_000, recordedAtMs: now - 12_000 },
        'IDLE_ONLINE',
        now,
      ),
      false,
    );
    // >=15s in EN_ROUTE -> upload
    assert.equal(
      shouldUploadBackgroundSample(
        best,
        { latitude: 10.772, longitude: 106.702, uploadedAtMs: now - 15_000, recordedAtMs: now - 20_000 },
        'EN_ROUTE',
        now,
      ),
      true,
    );
  });

  it('validates Expo push tokens, deduplicates foreground alerts, and resolves role-scoped navigation', () => {
    assert.equal(isValidExpoPushToken('ExponentPushToken[abc123]'), true);
    assert.equal(isValidExpoPushToken('ExpoPushToken[xyz]'), true);
    assert.equal(isValidExpoPushToken('fcm-raw-token'), false);

    const data = parsePushNotificationData({
      eventId: 'evt-1',
      eventType: 'CHAT_MESSAGE',
      bookingId: 'bk-1',
      targetRole: 'CUSTOMER',
      openChat: true,
    });
    assert.equal(data.openChat, true);

    // Deduplicated when already seen via STOMP
    assert.equal(
      shouldDisplayForegroundNotification({
        data,
        activeRole: 'CUSTOMER',
        seenEventIds: { 'evt-1': true },
        openChatBookingId: null,
      }),
      false,
    );
    // Suppressed when currently viewing that chat
    assert.equal(
      shouldDisplayForegroundNotification({
        data,
        activeRole: 'CUSTOMER',
        seenEventIds: {},
        openChatBookingId: 'bk-1',
      }),
      false,
    );
    // Suppressed when activeRole mismatches targetRole
    assert.equal(
      shouldDisplayForegroundNotification({
        data,
        activeRole: 'PROVIDER',
        seenEventIds: {},
        openChatBookingId: null,
      }),
      false,
    );
    assert.equal(
      shouldDisplayForegroundNotification({
        data,
        activeRole: 'CUSTOMER',
        seenEventIds: {},
        openChatBookingId: null,
      }),
      true,
    );

    const nav = resolvePushNavigationTarget(data, 'CUSTOMER');
    assert.deepEqual(nav, {
      pathname: '/customer/bookings/[bookingId]',
      params: { bookingId: 'bk-1', chat: '1' },
    });
    assert.equal(resolvePushNavigationTarget(data, 'PROVIDER'), null);
  });

  it('validates Google registration completion schema with required phone and no password', () => {
    assert.equal(
      googleRegisterSchema.safeParse({ fullName: 'Nguyen Van A', phone: '' }).success,
      false,
    );
    assert.equal(
      googleRegisterSchema.safeParse({ fullName: 'Nguyen Van A', phone: '0901234567' }).success,
      true,
    );
  });
});
