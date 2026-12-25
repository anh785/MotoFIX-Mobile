import * as Sentry from '@sentry/react-native';
import { fireEvent, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { AppErrorBoundary } from '@/components/error/AppErrorBoundary';
import { __resetSentryForTests, initSentry } from '@/monitoring/sentry';
import { useAuthStore } from '@/stores/authStore';
import { renderWithProviders } from '../testUtils';

const SAMPLE_VALID_DSN = 'https://publickey123@o123456.ingest.sentry.io/9876543';

function ProblemChild({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) {
    throw new Error('Synthetic render failure');
  }
  return <Text>Nội dung hoạt động bình thường</Text>;
}

describe('AppErrorBoundary', () => {
  let consoleErrorSpy: jest.SpyInstance;

  beforeEach(() => {
    __resetSentryForTests();
    jest.clearAllMocks();
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    useAuthStore.setState({
      status: 'authenticated',
      accessToken: 'test-access-token',
      activeRole: 'CUSTOMER',
    });
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  test('renders children normally when no error occurs', async () => {
    initSentry({ dsn: SAMPLE_VALID_DSN, environment: 'development' });

    await renderWithProviders(
      <AppErrorBoundary>
        <ProblemChild shouldThrow={false} />
      </AppErrorBoundary>,
    );

    expect(screen.getByText('Nội dung hoạt động bình thường')).toBeTruthy();
    expect(screen.queryByTestId('error-boundary-fallback')).toBeNull();
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  test('shows Vietnamese fallback UI without logging out when child throws during render', async () => {
    initSentry({ dsn: SAMPLE_VALID_DSN, environment: 'development' });

    await renderWithProviders(
      <AppErrorBoundary boundaryName="TestBoundary">
        <ProblemChild shouldThrow />
      </AppErrorBoundary>,
    );

    expect(screen.getByTestId('error-boundary-fallback')).toBeTruthy();
    expect(screen.getByText('Ứng dụng gặp sự cố ngoài dự kiến')).toBeTruthy();
    expect(screen.getByTestId('error-boundary-retry-button')).toBeTruthy();
    expect(useAuthStore.getState().status).toBe('authenticated');
    expect(useAuthStore.getState().accessToken).toBe('test-access-token');
  });

  test('reports render error to Sentry once with boundary context', async () => {
    initSentry({ dsn: SAMPLE_VALID_DSN, environment: 'development' });

    await renderWithProviders(
      <AppErrorBoundary boundaryName="RootLayout">
        <ProblemChild shouldThrow />
      </AppErrorBoundary>,
    );

    expect(Sentry.withScope).toHaveBeenCalledTimes(1);
    expect(Sentry.captureException).toHaveBeenCalledTimes(1);
    const capturedArg = (Sentry.captureException as jest.Mock).mock.calls[0][0];
    expect(capturedArg).toBeInstanceOf(Error);
    expect(capturedArg.message).toBe('Synthetic render failure');
  });

  test('recovers cleanly when pressing retry after error condition is resolved', async () => {
    initSentry({ dsn: SAMPLE_VALID_DSN, environment: 'development' });
    let shouldThrow = true;
    const onReset = jest.fn(() => {
      shouldThrow = false;
    });

    function DynamicChild() {
      return <ProblemChild shouldThrow={shouldThrow} />;
    }

    await renderWithProviders(
      <AppErrorBoundary onReset={onReset}>
        <DynamicChild />
      </AppErrorBoundary>,
    );

    expect(screen.getByTestId('error-boundary-fallback')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('error-boundary-retry-button'));

    expect(onReset).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Nội dung hoạt động bình thường')).toBeTruthy();
    expect(screen.queryByTestId('error-boundary-fallback')).toBeNull();
  });

  test('still displays fallback UI safely when Sentry DSN is not configured', async () => {
    expect(initSentry({ dsn: null })).toBe(false);

    await renderWithProviders(
      <AppErrorBoundary>
        <ProblemChild shouldThrow />
      </AppErrorBoundary>,
    );

    expect(screen.getByTestId('error-boundary-fallback')).toBeTruthy();
    expect(screen.getByText('Ứng dụng gặp sự cố ngoài dự kiến')).toBeTruthy();
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });
});
