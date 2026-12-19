import { fireEvent } from '@testing-library/react-native';
import LoginScreen from '@/app/(auth)/login';
import RegisterScreen from '@/app/(auth)/register';
import * as googleAuthService from '@/features/auth/services/googleAuthService';
import * as sessionManager from '@/features/auth/services/sessionManager';
import { renderWithProviders } from '../testUtils';

jest.mock('@/features/auth/services/googleAuthService', () => ({
  signInWithGoogleNative: jest.fn(),
  isGoogleSignInConfigured: jest.fn(() => true),
  signOutGoogleNative: jest.fn(async () => {}),
}));

jest.mock('@/features/auth/services/sessionManager', () => ({
  performLogin: jest.fn(),
  performGoogleLogin: jest.fn(),
  performGoogleCompleteRegistration: jest.fn(),
  performGoogleLinkAccount: jest.fn(),
}));

describe('Auth Forms Component Tests (RNTL — AAA)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('shows inline validation errors when LoginScreen is submitted empty', async () => {
    // Arrange
    const { getByTestId, findByText } = await renderWithProviders(<LoginScreen />);

    // Act
    await fireEvent.press(getByTestId('login-submit-btn'));

    // Assert
    expect(await findByText('Vui lòng nhập email')).toBeTruthy();
    expect(await findByText('Vui lòng nhập mật khẩu')).toBeTruthy();
    expect(sessionManager.performLogin).not.toHaveBeenCalled();
  });

  it('transitions LoginScreen into Google REGISTRATION_REQUIRED form without password', async () => {
    // Arrange
    (googleAuthService.signInWithGoogleNative as jest.Mock).mockResolvedValueOnce({
      idToken: 'mock-id-token',
    });
    (sessionManager.performGoogleLogin as jest.Mock).mockResolvedValueOnce({
      status: 'REGISTRATION_REQUIRED',
      googleProfile: {
        email: 'new.google@example.com',
        fullName: 'New Google User',
        avatarUrl: null,
      },
    });
    const { getByTestId, findByText, queryByText } = await renderWithProviders(<LoginScreen />);

    // Act
    await fireEvent.press(getByTestId('login-google-btn'));

    // Assert
    expect(await findByText('Hoàn tất đăng ký Google')).toBeTruthy();
    expect(getByTestId('google-register-phone-input')).toBeTruthy();
    expect(queryByText('Mật khẩu')).toBeNull();
  });

  it('transitions LoginScreen into Google LINK_REQUIRED form requiring current password', async () => {
    // Arrange
    (googleAuthService.signInWithGoogleNative as jest.Mock).mockResolvedValueOnce({
      idToken: 'mock-id-token',
    });
    (sessionManager.performGoogleLogin as jest.Mock).mockResolvedValueOnce({
      status: 'LINK_REQUIRED',
      googleProfile: {
        email: 'existing@example.com',
        fullName: 'Existing User',
        avatarUrl: null,
      },
      message: 'Email đã tồn tại. Vui lòng nhập mật khẩu hiện tại.',
    });
    const { getByTestId, findByText } = await renderWithProviders(<LoginScreen />);

    // Act
    await fireEvent.press(getByTestId('login-google-btn'));

    // Assert
    expect(await findByText('Liên kết tài khoản Google')).toBeTruthy();
    expect(getByTestId('google-link-password-input')).toBeTruthy();
  });

  it('shows password mismatch validation error on RegisterScreen', async () => {
    // Arrange
    const { getByTestId, findByText } = await renderWithProviders(<RegisterScreen />);

    // Act
    await fireEvent.changeText(getByTestId('register-fullname-input'), 'Nguyen Van B');
    await fireEvent.changeText(getByTestId('register-email-input'), 'b@example.com');
    await fireEvent.changeText(getByTestId('register-phone-input'), '0901234567');
    await fireEvent.changeText(getByTestId('register-password-input'), 'Password123');
    await fireEvent.changeText(getByTestId('register-confirm-password-input'), 'Password999');
    await fireEvent.press(getByTestId('register-submit-btn'));

    // Assert
    expect(await findByText('Mật khẩu xác nhận không khớp')).toBeTruthy();
  });
});
