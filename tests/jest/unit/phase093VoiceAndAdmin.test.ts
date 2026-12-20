import {
  formatCallDuration,
  getVoiceCallStatusLabel,
  isDuplicateIncomingCall,
  isValidWebAdminUrl,
} from '@/features/voice/utils/voiceCallPure';
import {
  parsePushNotificationData,
  resolvePushNavigationTarget,
} from '@/features/notifications/services/pushNotificationPure';

describe('Phase 09.3 — Voice Call & Admin pure logic (Jest Unit — AAA)', () => {
  it('formats call duration as MM:SS safely', () => {
    expect(formatCallDuration(0)).toBe('00:00');
    expect(formatCallDuration(65)).toBe('01:05');
    expect(formatCallDuration(-10)).toBe('00:00');
    expect(formatCallDuration(Number.NaN)).toBe('00:00');
  });

  it('computes Vietnamese status labels for voice call states', () => {
    expect(
      getVoiceCallStatusLabel({
        status: 'ACTIVE',
        isIncoming: false,
        isConnecting: false,
        isReconnecting: false,
        elapsedSeconds: 125,
      }),
    ).toBe('02:05');
    expect(
      getVoiceCallStatusLabel({
        status: 'RINGING',
        isIncoming: true,
        isConnecting: false,
        isReconnecting: false,
        elapsedSeconds: 0,
      }),
    ).toBe('Cuộc gọi thoại đến...');
    expect(
      getVoiceCallStatusLabel({
        status: 'RINGING',
        isIncoming: false,
        isConnecting: true,
        isReconnecting: false,
        elapsedSeconds: 0,
      }),
    ).toBe('Đang kết nối...');
    expect(
      getVoiceCallStatusLabel({
        status: 'ACTIVE',
        isIncoming: false,
        isConnecting: false,
        isReconnecting: true,
        elapsedSeconds: 10,
      }),
    ).toBe('Đang kết nối lại...');
  });

  it('deduplicates repeated or already-ended incoming call IDs', () => {
    const ended = new Set(['call-ended']);
    expect(isDuplicateIncomingCall('call-1', ended, 'call-1')).toBe(true);
    expect(isDuplicateIncomingCall('call-1', ended, 'call-ended')).toBe(true);
    expect(isDuplicateIncomingCall(null, ended, '')).toBe(true);
    expect(isDuplicateIncomingCall('call-1', ended, 'call-2')).toBe(false);
  });

  it('validates Web Admin URL and rejects embedded tokens', () => {
    expect(isValidWebAdminUrl('http://10.0.2.2:5173/admin')).toBe(true);
    expect(isValidWebAdminUrl('https://motofix.example.com/admin')).toBe(true);
    expect(isValidWebAdminUrl('http://evil.local/admin?access_token=abc')).toBe(false);
    expect(isValidWebAdminUrl('https://evil.local/admin?jwt=xyz')).toBe(false);
    expect(isValidWebAdminUrl('javascript:alert(1)')).toBe(false);
    expect(isValidWebAdminUrl('')).toBe(false);
  });

  it('parses callId and openCall in push notification payload', () => {
    const parsed = parsePushNotificationData({
      eventId: 'evt-call-1',
      eventType: 'VOICE_CALL_RINGING',
      bookingId: 'bk-99',
      callId: 'call-99',
      targetRole: 'PROVIDER',
      openCall: true,
    });
    expect(parsed.callId).toBe('call-99');
    expect(parsed.openCall).toBe(true);
    expect(resolvePushNavigationTarget(parsed, 'PROVIDER')).toEqual({
      pathname: '/provider/bookings/[bookingId]',
      params: { bookingId: 'bk-99' },
    });
  });
});
