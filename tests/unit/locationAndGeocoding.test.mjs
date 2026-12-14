import assert from 'node:assert/strict';
import test from 'node:test';
import { acquireDeviceLocation } from '../../src/services/deviceLocation.ts';
import {
  forwardGeocode,
  MapboxGeocodingError,
  reverseGeocode,
} from '../../src/services/mapboxGeocoding.ts';

function createBaseAdapter(overrides = {}) {
  return {
    hasServicesEnabledAsync: async () => true,
    getForegroundPermissionsAsync: async () => ({ status: 'granted', canAskAgain: true }),
    requestForegroundPermissionsAsync: async () => ({ status: 'granted', canAskAgain: true }),
    getCurrentPositionAsync: async () => ({
      coords: { latitude: 10.7629134, longitude: 106.6821712, accuracy: 12.4 },
      timestamp: Date.now(),
    }),
    getLastKnownPositionAsync: async () => null,
    ...overrides,
  };
}

test('acquireDeviceLocation returns SERVICES_DISABLED when GPS is off', async () => {
  const result = await acquireDeviceLocation(
    createBaseAdapter({ hasServicesEnabledAsync: async () => false }),
  );
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.code, 'SERVICES_DISABLED');
  }
});

test('acquireDeviceLocation returns PERMISSION_DENIED with canAskAgain=false', async () => {
  const result = await acquireDeviceLocation(
    createBaseAdapter({
      getForegroundPermissionsAsync: async () => ({ status: 'denied', canAskAgain: false }),
      requestForegroundPermissionsAsync: async () => ({ status: 'denied', canAskAgain: false }),
    }),
  );
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.code, 'PERMISSION_DENIED');
    assert.equal(result.canAskAgain, false);
  }
});

test('acquireDeviceLocation returns 6-decimal rounded coordinates from high accuracy', async () => {
  const result = await acquireDeviceLocation(createBaseAdapter());
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.source, 'high');
    assert.equal(result.latitude, 10.762913);
    assert.equal(result.longitude, 106.682171);
    assert.equal(result.accuracyM, 12);
  }
});

test('acquireDeviceLocation falls back to balanced accuracy when high accuracy fails', async () => {
  let calls = 0;
  const result = await acquireDeviceLocation(
    createBaseAdapter({
      getCurrentPositionAsync: async () => {
        calls += 1;
        if (calls === 1) throw new Error('GNSS unavailable');
        return {
          coords: { latitude: 10.776889, longitude: 106.700806, accuracy: 45 },
          timestamp: Date.now(),
        };
      },
    }),
  );
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.source, 'balanced');
    assert.equal(result.latitude, 10.776889);
    assert.equal(result.longitude, 106.700806);
  }
});

test('acquireDeviceLocation falls back to fresh lastKnown when current fixes fail', async () => {
  const now = 1_700_000_000_000;
  const result = await acquireDeviceLocation(
    createBaseAdapter({
      getCurrentPositionAsync: async () => {
        throw new Error('No fix');
      },
      getLastKnownPositionAsync: async () => ({
        coords: { latitude: 10.771, longitude: 106.698, accuracy: 80 },
        timestamp: now - 30_000,
      }),
    }),
    { nowMs: () => now },
  );
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.source, 'last_known');
    assert.equal(result.latitude, 10.771);
  }
});

test('acquireDeviceLocation rejects stale lastKnown and never returns hardcoded coords', async () => {
  const now = 1_700_000_000_000;
  const result = await acquireDeviceLocation(
    createBaseAdapter({
      getCurrentPositionAsync: async () => {
        throw new Error('No fix');
      },
      getLastKnownPositionAsync: async () => ({
        coords: { latitude: 10.771, longitude: 106.698, accuracy: 80 },
        timestamp: now - 300_000,
      }),
    }),
    { nowMs: () => now },
  );
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.code, 'UNAVAILABLE');
  }
});

test('reverseGeocode validates (latitude, longitude) order and passes correct query params', async () => {
  await assert.rejects(
    () => reverseGeocode(106.7, 10.77),
    (err) => err instanceof MapboxGeocodingError && err.code === 'INVALID_COORDINATES',
  );

  const originalFetch = globalThis.fetch;
  let capturedUrl = '';
  globalThis.fetch = async (input) => {
    capturedUrl = String(input);
    return new Response(
      JSON.stringify({
        features: [
          {
            id: 'f1',
            geometry: { coordinates: [106.682171, 10.762913] },
            properties: {
              name_preferred: '227 Nguyễn Văn Cừ',
              place_formatted: 'Phường 4, Quận 5, TP.HCM',
              full_address: '227 Nguyễn Văn Cừ, Phường 4, Quận 5, TP.HCM',
            },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  try {
    const res = await reverseGeocode(10.762913, 106.682171);
    assert.ok(capturedUrl.includes('latitude=10.762913'));
    assert.ok(capturedUrl.includes('longitude=106.682171'));
    assert.equal(res?.address, '227 Nguyễn Văn Cừ, Phường 4, Quận 5, TP.HCM');

    const fwd = await forwardGeocode('Nguyen Van Cu', {
      proximity: { latitude: 10.762913, longitude: 106.682171 },
    });
    assert.equal(fwd.length, 1);
    assert.equal(fwd[0]?.placeName, '227 Nguyễn Văn Cừ');
    assert.equal(fwd[0]?.context, 'Phường 4, Quận 5, TP.HCM');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('acquireDeviceLocation fast-paths High accuracy without calling Balanced or lastKnown', async () => {
  let balancedCalled = false;
  let lastKnownCalled = false;
  const result = await acquireDeviceLocation(
    createBaseAdapter({
      getCurrentPositionAsync: async ({ accuracy }) => {
        if (accuracy === 3) balancedCalled = true;
        return {
          coords: { latitude: 10.77, longitude: 106.7, accuracy: 8 },
          timestamp: Date.now(),
        };
      },
      getLastKnownPositionAsync: async () => {
        lastKnownCalled = true;
        return null;
      },
    }),
  );
  assert.equal(result.ok, true);
  assert.equal(balancedCalled, false);
  assert.equal(lastKnownCalled, false);
});

test('acquireDeviceLocation aborts immediately via AbortSignal and skips all fallbacks', async () => {
  const controller = new AbortController();
  let calls = 0;
  let lastKnownCalled = false;

  const promise = acquireDeviceLocation(
    createBaseAdapter({
      getCurrentPositionAsync: () => {
        calls += 1;
        return new Promise((resolve) => {
          setTimeout(
            () =>
              resolve({
                coords: { latitude: 10.77, longitude: 106.7, accuracy: 10 },
                timestamp: Date.now(),
              }),
            500,
          );
        });
      },
      getLastKnownPositionAsync: async () => {
        lastKnownCalled = true;
        return null;
      },
    }),
    { signal: controller.signal, highTimeoutMs: 5000, balancedTimeoutMs: 5000 },
  );

  setTimeout(() => controller.abort(), 20);
  const result = await promise;
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.code, 'CANCELLED');
  }
  assert.equal(calls, 1);
  assert.equal(lastKnownCalled, false);
});

test('acquireDeviceLocation returns TIMEOUT when both High and Balanced exceed timeout', async () => {
  const result = await acquireDeviceLocation(
    createBaseAdapter({
      getCurrentPositionAsync: () =>
        new Promise((resolve) => {
          setTimeout(
            () =>
              resolve({
                coords: { latitude: 10.77, longitude: 106.7, accuracy: 10 },
                timestamp: Date.now(),
              }),
            500,
          );
        }),
      getLastKnownPositionAsync: async () => null,
    }),
    { highTimeoutMs: 25, balancedTimeoutMs: 25 },
  );
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.code, 'TIMEOUT');
  }
});

test('reverseGeocode rejects with MapboxGeocodingError(NETWORK) when timeoutMs expires', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (_input, init) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener(
        'abort',
        () => {
          const err = new Error('Aborted');
          err.name = 'AbortError';
          reject(err);
        },
        { once: true },
      );
    });

  try {
    await assert.rejects(
      () => reverseGeocode(10.762913, 106.682171, { timeoutMs: 30 }),
      (err) => err instanceof MapboxGeocodingError && err.code === 'NETWORK',
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
