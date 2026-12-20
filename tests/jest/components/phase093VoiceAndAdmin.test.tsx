import { fireEvent } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { VoiceCallModal } from '@/features/voice/components/VoiceCallModal';
import { AdminDashboardScreen } from '@/features/admin/screens/AdminDashboardScreen';
import type { VoiceCallResponse } from '@/types/voice';
import { renderWithProviders } from '../testUtils';

jest.mock('@/config/env', () => ({
  env: {
    apiBaseUrl: 'http://10.0.2.2:8080/api',
    wsUrl: 'ws://10.0.2.2:8080/ws',
    webAdminUrl: 'http://10.0.2.2:5173/admin',
    apiTimeoutMs: 15000,
    appEnv: 'development',
    mapboxAccessToken: '',
    googleWebClientId: '',
    easProjectId: '6d52891d-f774-4a76-8a31-f234d62065a2',
  },
}));

jest.mock('@/features/admin/hooks/useAdminProviders', () => ({
  usePendingProviders: () => ({
    data: { content: [], page: 0, size: 10, totalElements: 0, totalPages: 0, first: true, last: true },
    isLoading: false,
    isRefetching: false,
    isError: false,
    refetch: jest.fn(),
  }),
  useApproveProviderMutation: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useRejectProviderMutation: () => ({ mutateAsync: jest.fn(), isPending: false }),
}));

jest.mock('@/features/auth/services/sessionManager', () => ({
  logoutSession: jest.fn(async () => {}),
}));

const sampleCall: VoiceCallResponse = {
  id: 'call-1',
  bookingId: 'bk-1',
  streamCallType: 'audio_call',
  streamCallId: 'motofix_call-1',
  callerId: 'u1',
  callerName: 'Khách A',
  callerRole: 'CUSTOMER',
  calleeId: 'u2',
  calleeName: 'Thợ B',
  calleeRole: 'PROVIDER',
  status: 'ACTIVE',
  startedAt: '2026-12-20T05:00:00Z',
  answeredAt: '2026-12-20T05:00:05Z',
};

describe('Phase 09.3 — VoiceCallModal & AdminDashboardScreen (RNTL)', () => {
  it('renders audio-only active call controls and fires mute/speaker/hangup callbacks', async () => {
    const onToggleMute = jest.fn();
    const onToggleSpeaker = jest.fn();
    const onHangup = jest.fn();

    const { getByTestId, getByText, queryByText } = await renderWithProviders(
      <VoiceCallModal
        call={sampleCall}
        isIncoming={false}
        isMuted={false}
        isSpeakerOn={false}
        isConnecting={false}
        isReconnecting={false}
        elapsedSeconds={75}
        errorMessage={null}
        counterpartName="Thợ B"
        onAccept={jest.fn()}
        onReject={jest.fn()}
        onHangup={onHangup}
        onToggleMute={onToggleMute}
        onToggleSpeaker={onToggleSpeaker}
      />,
    );

    expect(getByText('Thợ B')).toBeTruthy();
    expect(getByTestId('voice-call-status')).toHaveTextContent('01:15');
    expect(queryByText(/camera/i)).toBeNull();
    expect(queryByText(/video/i)).toBeNull();

    await fireEvent.press(getByTestId('voice-call-mute-btn'));
    await fireEvent.press(getByTestId('voice-call-speaker-btn'));
    await fireEvent.press(getByTestId('voice-call-hangup-btn'));

    expect(onToggleMute).toHaveBeenCalledTimes(1);
    expect(onToggleSpeaker).toHaveBeenCalledTimes(1);
    expect(onHangup).toHaveBeenCalledTimes(1);
  });

  it('renders Accept/Reject buttons for incoming ringing call', async () => {
    const onAccept = jest.fn();
    const onReject = jest.fn();

    const { getByTestId } = await renderWithProviders(
      <VoiceCallModal
        call={{ ...sampleCall, status: 'RINGING' }}
        isIncoming
        isMuted={false}
        isSpeakerOn={false}
        isConnecting={false}
        isReconnecting={false}
        elapsedSeconds={0}
        errorMessage={null}
        counterpartName="Khách A"
        onAccept={onAccept}
        onReject={onReject}
        onHangup={jest.fn()}
        onToggleMute={jest.fn()}
        onToggleSpeaker={jest.fn()}
      />,
    );

    await fireEvent.press(getByTestId('voice-call-accept-btn'));
    await fireEvent.press(getByTestId('voice-call-reject-btn'));

    expect(onAccept).toHaveBeenCalledTimes(1);
    expect(onReject).toHaveBeenCalledTimes(1);
  });

  it('AdminDashboardScreen opens Web Admin URL without tokens', async () => {
    const openSpy = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);

    const { getByTestId } = await renderWithProviders(<AdminDashboardScreen />);
    await fireEvent.press(getByTestId('admin-open-web-btn'));

    expect(openSpy).toHaveBeenCalledTimes(1);
    const openedUrl = String(openSpy.mock.calls[0][0]);
    expect(openedUrl).toMatch(/^https?:\/\//i);
    expect(openedUrl).not.toMatch(/token=|jwt=/i);

    openSpy.mockRestore();
  });
});
