import assert from 'node:assert/strict';
import test from 'node:test';

import {
  REJECT_REASON_MAX_LENGTH,
  rejectProviderSchema,
} from '../../src/features/admin/schemas/rejectProviderSchema.ts';
import {
  getFocusedRescueRedirectBookingId,
  shouldRedirectMissingRescueLocation,
} from '../../src/features/bookings/utils/navigationGuards.ts';
import {
  getActiveHeaderHeight,
  useHeaderOffsetStore,
} from '../../src/stores/headerOffsetStore.ts';

test('Feedback 2.6: navigationGuards never redirect unfocused RescueLocationScreen in background stack', () => {
  // Unfocused screen in stack MUST NOT kick user off /customer/bookings/[id] when booking transitions
  assert.equal(getFocusedRescueRedirectBookingId(false, { id: 'bk-123' }), null);
  assert.equal(getFocusedRescueRedirectBookingId(true, null), null);
  assert.equal(getFocusedRescueRedirectBookingId(true, { id: 'bk-123' }), 'bk-123');

  // Missing draft location guard also respects focus
  assert.equal(shouldRedirectMissingRescueLocation(false, false, null, false), false);
  assert.equal(shouldRedirectMissingRescueLocation(true, true, null, false), false);
  assert.equal(shouldRedirectMissingRescueLocation(true, false, { id: 'bk-1' }, false), false);
  assert.equal(shouldRedirectMissingRescueLocation(true, false, null, false), true);
  assert.equal(shouldRedirectMissingRescueLocation(true, false, null, true), false);
});

test('Feedback 2.7: headerOffsetStore tracks active Header height and cleans up on unmount', () => {
  const store = useHeaderOffsetStore.getState();
  store.resetHeaders();
  assert.equal(getActiveHeaderHeight(useHeaderOffsetStore.getState().heights), 0);

  store.registerHeader('hdr-1', 62.4);
  assert.equal(getActiveHeaderHeight(useHeaderOffsetStore.getState().heights), 62);

  store.registerHeader('hdr-2', 58);
  assert.equal(getActiveHeaderHeight(useHeaderOffsetStore.getState().heights), 62);

  store.unregisterHeader('hdr-1');
  assert.equal(getActiveHeaderHeight(useHeaderOffsetStore.getState().heights), 58);

  store.unregisterHeader('hdr-2');
  assert.equal(getActiveHeaderHeight(useHeaderOffsetStore.getState().heights), 0);
});

test('Admin rejectProviderSchema enforces non-empty trimmed reason up to 500 chars', () => {
  assert.equal(rejectProviderSchema.safeParse({ reason: '   ' }).success, false);
  assert.equal(
    rejectProviderSchema.safeParse({ reason: 'a'.repeat(REJECT_REASON_MAX_LENGTH) }).success,
    true,
  );
  assert.equal(
    rejectProviderSchema.safeParse({ reason: 'a'.repeat(REJECT_REASON_MAX_LENGTH + 1) }).success,
    false,
  );
});
