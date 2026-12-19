import {
  CHAT_MAX_IMAGE_BYTES,
  CHAT_MAX_VIDEO_BYTES,
  formatChatDateDivider,
  formatChatTime,
  getChatDateKey,
  getChatMessagePreviewText,
  mergeChatMessages,
  resolveSearchRoundUiState,
  sanitizePhoneForDial,
  validateChatDraft,
  validateChatMediaAsset,
  validateChatSubmission,
} from '@/features/chat/utils/chatMessages';
import {
  isValidExpoPushToken,
  parsePushNotificationData,
  resolvePushNavigationTarget,
  shouldDisplayForegroundNotification,
} from '@/features/notifications/services/pushNotificationPure';
import {
  resolveProviderGpsMode,
  selectBestLocationSample,
  shouldUploadBackgroundSample,
} from '@/features/provider/services/providerBackgroundLocationPure';

describe('Chat, Search Rounds, Background GPS & Push Pure Logic (Jest Unit — AAA)', () => {
  it('resolves adaptive Smart Rescue search round UI states (<5 instant vs >=5 wait vs accepted)', () => {
    // Arrange & Act
    const instant = resolveSearchRoundUiState({
      searchRound: 1,
      currentRoundCandidatesCount: 3,
      canSearchAgain: true,
      remainingWaitSec: 0,
      acceptedOffersCount: 0,
    });
    const waiting = resolveSearchRoundUiState({
      searchRound: 1,
      currentRoundCandidatesCount: 6,
      canSearchAgain: false,
      remainingWaitSec: 240,
      acceptedOffersCount: 0,
    });
    const blockedByOffer = resolveSearchRoundUiState({
      searchRound: 1,
      currentRoundCandidatesCount: 2,
      canSearchAgain: false,
      remainingWaitSec: 0,
      acceptedOffersCount: 1,
    });

    // Assert
    expect(instant.isInstantEligible).toBe(true);
    expect(instant.buttonEnabled).toBe(true);
    expect(waiting.buttonEnabled).toBe(false);
    expect(waiting.showCountdown).toBe(true);
    expect(blockedByOffer.buttonEnabled).toBe(false);
    expect(blockedByOffer.showExpandButton).toBe(false);
  });

  it('validates chat submissions, media size limits, phone sanitization, and dedup merge', () => {
    // Arrange
    const m1 = {
      id: 'm1',
      bookingId: 'b1',
      senderId: 'u1',
      senderName: 'Khách',
      senderRole: 'CUSTOMER',
      message: 'Xin chào',
      createdAt: '2026-12-19T10:00:00Z',
    };
    const m2 = { ...m1, id: 'm2', message: 'Thợ đang tới', createdAt: '2026-12-19T10:01:00Z' };

    // Act
    const merged = mergeChatMessages([m2, m1], [m1]);

    // Assert
    expect(merged.map((m) => m.id)).toEqual(['m1', 'm2']);
    expect(validateChatSubmission('', false)).not.toBeNull();
    expect(validateChatSubmission('   ', true)).toBeNull();
    expect(sanitizePhoneForDial('+84 90-123 4567')).toBe('+84901234567');
    expect(
      validateChatMediaAsset({
        name: 'photo.jpg',
        type: 'image/jpeg',
        fileSize: CHAT_MAX_IMAGE_BYTES + 1,
      }).valid,
    ).toBe(false);
    expect(
      validateChatMediaAsset({
        name: 'clip.mp4',
        type: 'video/mp4',
        fileSize: CHAT_MAX_VIDEO_BYTES,
      }).valid,
    ).toBe(true);
    expect(
      validateChatMediaAsset({
        name: 'big.mp4',
        type: 'video/mp4',
        fileSize: CHAT_MAX_VIDEO_BYTES + 1,
      }).valid,
    ).toBe(false);
    expect(
      validateChatMediaAsset({
        name: 'doc.pdf',
        type: 'application/pdf',
        fileSize: 1024,
      }).valid,
    ).toBe(false);
    expect(validateChatDraft('')).not.toBeNull();
    expect(validateChatDraft('a'.repeat(1001))).not.toBeNull();
    expect(validateChatDraft('Chào bạn')).toBeNull();
    expect(getChatMessagePreviewText({ message: '', mediaType: 'IMAGE' })).toBe('[Hình ảnh]');
    expect(getChatMessagePreviewText({ message: '', mediaType: 'VIDEO' })).toBe('[Video]');
    expect(getChatMessagePreviewText({ message: 'Alo', mediaType: null })).toBe('Alo');
    expect(formatChatTime('2026-12-19T10:00:00Z').length).toBeGreaterThan(0);
    expect(formatChatDateDivider(getChatDateKey(new Date().toISOString()))).toBe('Hôm nay');
    expect(formatChatDateDivider('2026-01-15')).toBe('15/01/2026');
  });

  it('resolves provider background GPS modes and filters stale/inaccurate samples', () => {
    // Arrange
    const now = 1_700_000_000_000;

    // Act & Assert
    expect(
      resolveProviderGpsMode({
        role: 'CUSTOMER',
        approvalStatus: 'APPROVED',
        isActive: true,
        bookingStatus: 'PROVIDER_EN_ROUTE',
      }),
    ).toBe('OFF');
    expect(
      resolveProviderGpsMode({
        role: 'PROVIDER',
        approvalStatus: 'APPROVED',
        isActive: false,
        bookingStatus: 'PROVIDER_EN_ROUTE',
      }),
    ).toBe('EN_ROUTE');
    expect(
      resolveProviderGpsMode({
        role: 'PROVIDER',
        approvalStatus: 'APPROVED',
        isActive: true,
        bookingStatus: null,
      }),
    ).toBe('IDLE_ONLINE');

    const picked = selectBestLocationSample(
      [
        { latitude: 10.77, longitude: 106.7, accuracy: 500, heading: null, speed: null, timestamp: now - 1000 },
        { latitude: 10.78, longitude: 106.71, accuracy: 15, heading: null, speed: null, timestamp: now - 2000 },
      ],
      now,
    );
    expect(picked?.latitude).toBe(10.78);
    expect(
      shouldUploadBackgroundSample(
        picked!,
        { latitude: 10.78, longitude: 106.71, uploadedAtMs: now - 15_000, recordedAtMs: now - 20_000 },
        'EN_ROUTE',
        now,
      ),
    ).toBe(true);
  });

  it('validates Expo push tokens, suppresses duplicate foreground alerts, and uses chat=1 deep link', () => {
    // Arrange
    const raw = {
      eventId: 'evt-99',
      eventType: 'CHAT_MESSAGE',
      bookingId: 'bk-99',
      targetRole: 'PROVIDER',
      openChat: true,
    };

    // Act
    const parsed = parsePushNotificationData(raw);
    const nav = resolvePushNavigationTarget(parsed, 'PROVIDER');

    // Assert
    expect(isValidExpoPushToken('ExponentPushToken[abc123]')).toBe(true);
    expect(isValidExpoPushToken('not-expo')).toBe(false);
    expect(
      shouldDisplayForegroundNotification({
        data: parsed,
        activeRole: 'PROVIDER',
        seenEventIds: { 'evt-99': true },
      }),
    ).toBe(false);
    expect(
      shouldDisplayForegroundNotification({
        data: parsed,
        activeRole: 'PROVIDER',
        openChatBookingId: 'bk-99',
      }),
    ).toBe(false);
    expect(
      shouldDisplayForegroundNotification({
        data: parsed,
        activeRole: 'CUSTOMER',
      }),
    ).toBe(false);
    expect(nav).toEqual({
      pathname: '/provider/bookings/[bookingId]',
      params: { bookingId: 'bk-99', chat: '1' },
    });
  });
});
