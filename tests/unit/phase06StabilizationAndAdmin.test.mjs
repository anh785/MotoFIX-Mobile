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
import {
  buildCalendarMonthGrid,
  clampDateIso,
  sortRevenueBookingsNewestFirst,
} from '../../src/features/provider/utils/calendarUtils.ts';
import { resolveProviderToggleVisualState } from '../../src/features/provider/utils/toggleVisualState.ts';
import { normalizeMediaItems } from '../../src/features/media/utils/mediaUtils.ts';
import { useListViewStateStore } from '../../src/stores/listViewStateStore.ts';
import {
  DOUBLE_TAP_WINDOW_MS,
  createDoubleTapDetector,
  emitTabRefresh,
  subscribeTabRefresh,
} from '../../src/utils/tabRefreshBus.ts';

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

test('Double-tap tab refresh triggers once within 450ms window and resets', () => {
  const detector = createDoubleTapDetector(DOUBLE_TAP_WINDOW_MS);
  assert.equal(detector.recordTap('customer:bookings', 1000), false);
  assert.equal(detector.recordTap('customer:bookings', 1350), true);
  // 3rd rapid tap starts a fresh pair rather than firing again immediately
  assert.equal(detector.recordTap('customer:bookings', 1500), false);
  // Exceeding window does not trigger
  assert.equal(detector.recordTap('customer:bookings', 2200), false);
  // Switching tabs does not trigger
  assert.equal(detector.recordTap('customer:index', 2300), false);

  let count = 0;
  const unsub = subscribeTabRefresh('provider:revenue', () => {
    count += 1;
  });
  emitTabRefresh('provider:revenue');
  emitTabRefresh('provider:index');
  unsub();
  emitTabRefresh('provider:revenue');
  assert.equal(count, 1);
});

test('calendarUtils builds 42-cell Monday-first month grid and clamps future dates', () => {
  const cells = buildCalendarMonthGrid(2026, 11); // December 2026 (Dec 1 is Tuesday -> 1 leading Nov cell)
  assert.equal(cells.length, 42);
  assert.equal(cells[0].iso, '2026-11-30');
  assert.equal(cells[0].inMonth, false);
  assert.equal(cells[1].iso, '2026-12-01');
  assert.equal(cells[1].inMonth, true);
  assert.equal(clampDateIso('2026-12-20', '2026-12-15'), '2026-12-15');
  assert.equal(clampDateIso('2026-12-10', '2026-12-15'), '2026-12-10');
});

test('listViewStateStore preserves tab, filter, page, and revenue date across navigation', () => {
  const store = useListViewStateStore.getState();
  store.resetListViewStates();

  store.setCustomerBookingsState({ tab: 'history', filter: 'COMPLETED', page: 2 });
  assert.deepEqual(useListViewStateStore.getState().customerBookings, {
    tab: 'history',
    filter: 'COMPLETED',
    page: 2,
  });

  store.setProviderBookingsState({ tab: 'history', filter: 'CANCELLED', page: 1 });
  assert.deepEqual(useListViewStateStore.getState().providerBookings, {
    tab: 'history',
    filter: 'CANCELLED',
    page: 1,
  });

  store.setProviderRevenueDate('2026-12-10');
  assert.equal(useListViewStateStore.getState().providerRevenueDate, '2026-12-10');
});

test('resolveProviderToggleVisualState handles OFF, TURNING_ON, ON, and TURNING_OFF', () => {
  assert.deepEqual(resolveProviderToggleVisualState(false, null), {
    phase: 'OFF',
    thumbOnRight: false,
    trackTone: 'off',
  });
  assert.deepEqual(resolveProviderToggleVisualState(false, true), {
    phase: 'TURNING_ON',
    thumbOnRight: true,
    trackTone: 'pending_green',
  });
  assert.deepEqual(resolveProviderToggleVisualState(true, null), {
    phase: 'ON',
    thumbOnRight: true,
    trackTone: 'active_green',
  });
  assert.deepEqual(resolveProviderToggleVisualState(true, false), {
    phase: 'TURNING_OFF',
    thumbOnRight: true,
    trackTone: 'pending_green',
  });
});

test('sortRevenueBookingsNewestFirst sorts completed transactions descending', () => {
  const sorted = sortRevenueBookingsNewestFirst([
    { id: '1', completedAt: '2026-12-15T06:00:00Z' },
    { id: '2', completedAt: '2026-12-15T08:30:00Z' },
    { id: '3', completedAt: '2026-12-15T07:15:00Z' },
  ]);
  assert.deepEqual(
    sorted.map((x) => x.id),
    ['2', '3', '1'],
  );
});

test('normalizeMediaItems filters invalid URLs and detects IMAGE vs VIDEO', () => {
  const normalized = normalizeMediaItems([
    { url: ' https://example.com/a.jpg ', type: 'IMAGE' },
    { url: 'https://example.com/clip.mp4', type: null },
    { url: '', type: 'IMAGE' },
    { url: 'file:///local-only.jpg', type: 'IMAGE' },
    { url: 'https://example.com/v', type: 'video' },
  ]);
  assert.deepEqual(normalized, [
    { url: 'https://example.com/a.jpg', type: 'IMAGE' },
    { url: 'https://example.com/clip.mp4', type: 'VIDEO' },
    { url: 'https://example.com/v', type: 'VIDEO' },
  ]);
});
