import * as SecureStore from 'expo-secure-store';
import { ApiError } from '@/api/errorHandler';
import * as authApi from '@/features/auth/api/authApi';
import {
  bootstrapSession,
  performLogin,
  performLogout,
  refreshSessionDetailed,
} from '@/features/auth/services/sessionManager';
import { useAuthStore } from '@/stores/authStore';

jest.mock('@/features/auth/api/authApi', () => ({
  loginApi: jest.fn(),
  refreshApi: jest.fn(),
  logoutApi: jest.fn(),
  googleAuthApi: jest.fn(),
  completeGoogleRegistrationApi: jest.fn(),
  linkGoogleAccountApi: jest.fn(),
  changePasswordApi: jest.fn(),
  switchRoleApi: jest.fn(),
}));

jest.mock('@/services/wsClient', () => ({
  wsClient: {
    connect: jest.fn(),
    disconnect: jest.fn(async () => {}),
    refreshAuthIfNeeded: jest.fn(),
    reconnectWithNewToken: jest.fn(async () => {}),
    registerAuthRecovery: jest.fn(),
  },
}));

jest.mock('@/features/bookings/api/bookingApi', () => ({
  getActiveBookingApi: jest.fn(async () => null),
}));

jest.mock('@/features/provider/api/providerApi', () => ({
  toggleProviderActiveApi: jest.fn(async () => ({})),
}));

describe('Auth Session Integration Tests (Mocked API — AAA)', () => {
  const sampleUser = {
    id: 'user-1',
    fullName: 'Khách Test',
    email: 'khach@example.test',
    roles: ['CUSTOMER'],
    currentRole: 'CUSTOMER',
    gender: null,
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    useAuthStore.getState().clearSession();
    (SecureStore as unknown as { __store: Map<string, string> }).__store.clear();
  });

  it('logs in, persists refresh token in SecureStore, and updates authStore', async () => {
    // Arrange
    (authApi.loginApi as jest.Mock).mockResolvedValueOnce({
      accessToken: 'acc-1',
      tokenType: 'Bearer',
      refreshToken: 'ref-1',
      refreshExpiresAt: '2027-01-01T00:00:00Z',
      user: sampleUser,
    });

    // Act
    await performLogin({ email: 'KHACH@example.test', password: 'secret' });

    // Assert
    expect(authApi.loginApi).toHaveBeenCalledWith({ email: 'khach@example.test', password: 'secret' });
    expect(useAuthStore.getState().status).toBe('authenticated');
    expect(useAuthStore.getState().accessToken).toBe('acc-1');
    expect(SecureStore.setItemAsync).toHaveBeenCalled();
  });

  it('handles 409 refresh overlap retry and restores session during bootstrap', async () => {
    // Arrange
    await SecureStore.setItemAsync('motofix_mobile_refresh_token_v1', 'ref-initial');
    (authApi.refreshApi as jest.Mock)
      .mockRejectedValueOnce(new ApiError({ status: 409, kind: 'CONFLICT', message: 'Overlap' }))
      .mockResolvedValueOnce({
        accessToken: 'acc-rotated',
        tokenType: 'Bearer',
        refreshToken: 'ref-rotated',
        refreshExpiresAt: '2027-01-01T00:00:00Z',
        user: sampleUser,
      });

    // Act
    const outcome = await refreshSessionDetailed();

    // Assert
    expect(outcome).toEqual({ ok: true, token: 'acc-rotated' });
    expect(useAuthStore.getState().accessToken).toBe('acc-rotated');
  });

  it('preserves session when logout is blocked with 409 active booking', async () => {
    // Arrange
    useAuthStore.getState().setSession('acc-active', sampleUser);
    await SecureStore.setItemAsync('motofix_mobile_refresh_token_v1', 'ref-active');
    (authApi.logoutApi as jest.Mock).mockRejectedValueOnce(
      new ApiError({
        status: 409,
        kind: 'CONFLICT',
        message: 'Đang có đơn cứu hộ',
        bookingId: 'bk-active',
        bookingStatus: 'IN_PROGRESS',
      }),
    );

    // Act & Assert
    await expect(performLogout()).rejects.toMatchObject({ status: 409 });
    expect(useAuthStore.getState().status).toBe('authenticated');
    expect(useAuthStore.getState().accessToken).toBe('acc-active');
  });

  it('clears session and SecureStore when logout succeeds', async () => {
    // Arrange
    useAuthStore.getState().setSession('acc-clean', sampleUser);
    await SecureStore.setItemAsync('motofix_mobile_refresh_token_v1', 'ref-clean');
    (authApi.logoutApi as jest.Mock).mockResolvedValueOnce({ message: 'Logged out' });

    // Act
    await performLogout();

    // Assert
    expect(useAuthStore.getState().status).toBe('unauthenticated');
    expect(useAuthStore.getState().accessToken).toBeNull();
    expect(await SecureStore.getItemAsync('motofix_mobile_refresh_token_v1')).toBeNull();
  });

  it('returns false on bootstrapSession when no refresh token exists', async () => {
    // Arrange — empty SecureStore
    // Act
    const restored = await bootstrapSession();

    // Assert
    expect(restored).toBe(false);
    expect(useAuthStore.getState().status).toBe('unauthenticated');
  });
});
