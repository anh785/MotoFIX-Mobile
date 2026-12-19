import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { setBackgroundAuthContext } from '@/features/auth/services/tokenStorage';
import {
  PROVIDER_BACKGROUND_LOCATION_TASK,
  registerBackgroundAuthRecovery,
  startBackgroundLocationTask,
  stopBackgroundLocationTask,
} from '@/features/provider/services/providerBackgroundLocation';

const task = jest.mocked(TaskManager.defineTask).mock.calls
  .find(([name]) => name === PROVIDER_BACKGROUND_LOCATION_TASK)![1];
const context = {
  userId: 'provider-test',
  role: 'PROVIDER',
  apiBaseUrl: 'http://127.0.0.1:8080/api',
  accessToken: 'fixture-old',
};

function fixAt(timestamp: number) {
  return task({
    data: { locations: [{ timestamp, coords: { latitude: 10.77, longitude: 106.70, accuracy: 200 } }] },
    error: null,
    executionInfo: { eventId: 'fixture-location', taskName: PROVIDER_BACKGROUND_LOCATION_TASK },
  });
}

function response(status: number, timestamp: number): Response {
  return {
    status,
    ok: status === 200,
    json: async () => ({
      latitude: 10.77, longitude: 106.70, accuracyM: 200,
      recordedAt: new Date(timestamp).toISOString(), stale: false, updated: true,
    }),
  } as Response;
}

describe('Provider native location callback', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await setBackgroundAuthContext(context);
    await startBackgroundLocationTask('IDLE_ONLINE');
  });

  afterEach(async () => {
    await stopBackgroundLocationTask();
    jest.restoreAllMocks();
  });

  it('refreshes a token through the session manager and stops when tracking ends', async () => {
    const now = Date.now();
    const send = jest.spyOn(globalThis, 'fetch')
      .mockResolvedValue(response(200, now + 1_000))
      .mockResolvedValueOnce(response(401, now))
      .mockResolvedValueOnce(response(200, now));
    const refresh = jest.fn(async () => {
      await setBackgroundAuthContext({ ...context, accessToken: 'fixture-rotated' });
      return { ok: true, token: 'fixture-rotated' } as const;
    });
    registerBackgroundAuthRecovery(refresh);

    await fixAt(now);

    expect(Location.startLocationUpdatesAsync).toHaveBeenCalledWith(
      PROVIDER_BACKGROUND_LOCATION_TASK,
      expect.objectContaining({ distanceInterval: 0, deferredUpdatesDistance: 0, timeInterval: 30_000 }),
    );
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenLastCalledWith(expect.stringContaining('/providers/me/location'),
      expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer fixture-rotated' }) }));
    const body = JSON.parse(send.mock.lastCall?.[1]?.body as string);
    expect(body.recordedAt).toBe(new Date(now).toISOString());

    await Promise.all([startBackgroundLocationTask('IDLE_ONLINE'), stopBackgroundLocationTask()]);
    await fixAt(now + 1_000);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('keeps tracking through a network outage and a transient refresh failure', async () => {
    const now = Date.now();
    const send = jest.spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new TypeError('Network request failed'))
      .mockResolvedValueOnce(response(401, now + 1_000))
      .mockResolvedValueOnce(response(200, now + 2_000));
    const refresh = jest.fn(async () => ({ ok: false, reason: 'TRANSIENT' } as const));
    registerBackgroundAuthRecovery(refresh);

    await fixAt(now);
    await fixAt(now + 1_000);
    await fixAt(now + 2_000);
    await setBackgroundAuthContext({ ...context, role: 'CUSTOMER' });
    await fixAt(now + 3_000);

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(3);
  });
});
