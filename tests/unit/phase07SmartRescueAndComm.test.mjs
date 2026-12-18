import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildMobileDirectionsCandidates,
  buildRescueLocationSharePayload,
  canShowProviderDirections,
} from '../../src/features/bookings/utils/navigationLinksPure.ts';
import {
  CHAT_MAX_IMAGE_BYTES,
  CHAT_MAX_VIDEO_BYTES,
  getChatMessagePreviewText,
  resolveSearchRoundUiState,
  sanitizePhoneForDial,
  validateChatMediaAsset,
  validateChatSubmission,
} from '../../src/features/chat/utils/chatMessages.ts';

describe('Phase 07 Smart Rescue, Directions, Share & Chat Media (Mobile)', () => {
  it('resolves adaptive search round UI state for <5 instant expand vs >=5 countdown vs accepted offer', () => {
    const instant = resolveSearchRoundUiState({
      searchRound: 1,
      currentRoundCandidatesCount: 3,
      canSearchAgain: true,
      remainingWaitSec: 0,
      acceptedOffersCount: 0,
    });
    assert.equal(instant.isInstantEligible, true);
    assert.equal(instant.showExpandButton, true);
    assert.equal(instant.buttonEnabled, true);
    assert.equal(instant.showCountdown, false);

    const waiting = resolveSearchRoundUiState({
      searchRound: 1,
      currentRoundCandidatesCount: 5,
      canSearchAgain: false,
      remainingWaitSec: 295,
      acceptedOffersCount: 0,
    });
    assert.equal(waiting.isInstantEligible, false);
    assert.equal(waiting.showExpandButton, true);
    assert.equal(waiting.buttonEnabled, false);
    assert.equal(waiting.showCountdown, true);

    const blockedByAccepted = resolveSearchRoundUiState({
      searchRound: 1,
      currentRoundCandidatesCount: 2,
      canSearchAgain: false,
      remainingWaitSec: 0,
      acceptedOffersCount: 1,
    });
    assert.equal(blockedByAccepted.showExpandButton, false);
    assert.equal(blockedByAccepted.isInstantEligible, false);

    const maxRound = resolveSearchRoundUiState({
      searchRound: 3,
      currentRoundCandidatesCount: 0,
      canSearchAgain: false,
      remainingWaitSec: null,
      acceptedOffersCount: 0,
    });
    assert.equal(maxRound.hasNextRound, false);
    assert.equal(maxRound.showExpandButton, false);
  });

  it('validates chat media limits (5MB image, 50MB video) and submission payload', () => {
    assert.deepEqual(
      validateChatMediaAsset({ name: 'pic.jpg', type: 'image/jpeg', fileSize: 2048 }),
      { valid: true, mediaType: 'IMAGE' },
    );
    assert.equal(
      validateChatMediaAsset({
        name: 'big.png',
        type: 'image/png',
        fileSize: CHAT_MAX_IMAGE_BYTES + 1,
      }).valid,
      false,
    );
    assert.deepEqual(
      validateChatMediaAsset({ name: 'vid.mp4', type: 'video/mp4', fileSize: 1024 * 1024 }),
      { valid: true, mediaType: 'VIDEO' },
    );
    assert.equal(
      validateChatMediaAsset({
        name: 'huge.mp4',
        type: 'video/mp4',
        fileSize: CHAT_MAX_VIDEO_BYTES + 1,
      }).valid,
      false,
    );
    assert.equal(
      validateChatMediaAsset({ name: 'bad.txt', type: 'text/plain', fileSize: 10 }).valid,
      false,
    );

    assert.equal(validateChatSubmission('', true), null);
    assert.notEqual(validateChatSubmission('   ', false), null);
    assert.notEqual(validateChatSubmission('a'.repeat(1001), true), null);
  });

  it('sanitizes phone numbers and formats chat media previews', () => {
    assert.equal(sanitizePhoneForDial('0901 234 567'), '0901234567');
    assert.equal(sanitizePhoneForDial('+84 912-345-678'), '+84912345678');
    assert.equal(sanitizePhoneForDial('12'), null);
    assert.equal(getChatMessagePreviewText({ message: '', mediaType: 'IMAGE' }), '[Hình ảnh]');
    assert.equal(getChatMessagePreviewText({ message: '', mediaType: 'VIDEO' }), '[Video]');
  });

  it('builds native directions candidates and rescue share payload safely', () => {
    assert.equal(canShowProviderDirections('SELECTED_PROVIDER'), true);
    assert.equal(canShowProviderDirections('PROVIDER_SELECTED'), true);
    assert.equal(canShowProviderDirections('PROVIDER_EN_ROUTE'), true);
    assert.equal(canShowProviderDirections('INSPECTING'), false);

    const androidUrls = buildMobileDirectionsCandidates(10.7769, 106.7009, 'android');
    assert.equal(androidUrls[0], 'google.navigation:q=10.7769,106.7009');
    assert.equal(androidUrls[1], 'geo:10.7769,106.7009?q=10.7769,106.7009');
    assert.ok(androidUrls[2].includes('https://www.google.com/maps/dir/'));

    const iosUrls = buildMobileDirectionsCandidates(10.7769, 106.7009, 'ios');
    assert.equal(iosUrls[0], 'maps://?daddr=10.7769,106.7009&dirflg=d');

    const sharePayload = buildRescueLocationSharePayload({
      address: '123 Lê Lợi',
      latitude: 10.7769,
      longitude: 106.7009,
    });
    assert.ok(sharePayload);
    assert.ok(sharePayload.message.includes('123 Lê Lợi'));
    assert.ok(sharePayload.message.includes('https://www.google.com/maps/search/?api=1&query=10.7769,106.7009'));
  });
});
