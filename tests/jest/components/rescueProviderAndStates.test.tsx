import { act, fireEvent } from '@testing-library/react-native';
import NetInfo from '@react-native-community/netinfo';
import { EmptyState, ErrorState, LoadingIndicator, OfflineBanner } from '@/components/ui';
import { ProviderOnlineSwitch } from '@/features/provider/components/ProviderOnlineSwitch';
import { useHeaderOffsetStore } from '@/stores/headerOffsetStore';
import { useNetworkStore } from '@/stores/networkStore';
import { renderWithProviders } from '../testUtils';

describe('Provider Switch, Offline Banner & UI State Components (RNTL — AAA)', () => {
  beforeEach(() => {
    useNetworkStore.getState().resetNetworkState();
    useHeaderOffsetStore.getState().resetHeaders();
    jest.clearAllMocks();
  });

  it('toggles ProviderOnlineSwitch when idle and disables clicks while pending', async () => {
    // Arrange
    const onToggle = jest.fn();
    const { getByTestId, rerender } = await renderWithProviders(
      <ProviderOnlineSwitch isOnline={false} pendingTarget={null} onToggle={onToggle} />,
      { theme: 'provider' },
    );

    // Act
    await fireEvent.press(getByTestId('provider-online-switch'));

    // Assert
    expect(onToggle).toHaveBeenCalledWith(true);

    // Rerender in pending state
    await rerender(
      <ProviderOnlineSwitch isOnline={false} pendingTarget={true} onToggle={onToggle} />,
    );
    await fireEvent.press(getByTestId('provider-online-switch'));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('hides OfflineBanner when online and displays alert + retry button when offline', async () => {
    // Arrange
    const { queryByTestId, getByTestId } = await renderWithProviders(<OfflineBanner />);
    expect(queryByTestId('offline-banner')).toBeNull();

    // Act
    await act(async () => {
      useNetworkStore.getState().setOnline(false);
      useHeaderOffsetStore.getState().registerHeader('header-1', 64);
    });

    // Assert
    expect(getByTestId('offline-banner')).toBeTruthy();
    expect(getByTestId('offline-retry-btn')).toBeTruthy();

    // Act — press retry button triggers NetInfo.fetch()
    (NetInfo.fetch as jest.Mock).mockResolvedValueOnce({ isConnected: true, isInternetReachable: true });
    await act(async () => {
      await fireEvent.press(getByTestId('offline-retry-btn'));
    });

    // Assert
    expect(NetInfo.fetch).toHaveBeenCalledTimes(1);
    expect(useNetworkStore.getState().isOffline).toBe(false);
  });

  it('renders LoadingIndicator with message', async () => {
    // Arrange & Act
    const { getByText } = await renderWithProviders(<LoadingIndicator message="Đang tải dữ liệu..." />);

    // Assert
    expect(getByText('Đang tải dữ liệu...')).toBeTruthy();
  });

  it('renders ErrorState and invokes retry callback', async () => {
    // Arrange
    const onRetry = jest.fn();
    const { getByText } = await renderWithProviders(
      <ErrorState title="Lỗi tải đơn" description="Vui lòng thử lại" onRetry={onRetry} />,
    );

    // Act
    await fireEvent.press(getByText('Thử lại'));

    // Assert
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('renders EmptyState and invokes CTA callback', async () => {
    // Arrange
    const onAction = jest.fn();
    const { getByText } = await renderWithProviders(
      <EmptyState
        title="Chưa có đơn nào"
        description="Tạo yêu cầu mới ngay"
        actionLabel="Tạo yêu cầu"
        onAction={onAction}
      />,
    );

    // Act
    await fireEvent.press(getByText('Tạo yêu cầu'));

    // Assert
    expect(onAction).toHaveBeenCalledTimes(1);
  });
});
