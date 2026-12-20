import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';
import { Pressable, Text } from 'react-native';
import { ToastProvider } from '@/components/ui';
import {
  acceptVoiceCallApi,
  endVoiceCallApi,
  getVoiceConfigApi,
  issueVoiceTokenApi,
  startVoiceCallApi,
} from '@/features/voice/api/voiceApi';
import { VoiceCallProvider, useVoiceCall } from '@/features/voice/context/VoiceCallProvider';
import { useVoiceCallStore } from '@/features/voice/stores/voiceCallStore';
import { useAuthStore } from '@/stores/authStore';
import { MotoFixThemeProvider } from '@/theme';
import type { VoiceCallResponse } from '@/types/voice';

const mockDisconnectUser = jest.fn().mockResolvedValue(undefined);
const mockJoin = jest.fn();
const mockLeave = jest.fn().mockResolvedValue(undefined);
const mockCameraDisable = jest.fn().mockResolvedValue(undefined);
const mockMicEnable = jest.fn().mockResolvedValue(undefined);
const mockSubscribe = jest.fn(() => ({ unsubscribe: jest.fn() }));

jest.mock('@stream-io/video-react-native-sdk', () => ({
  CallingState: {
    RECONNECTING: 'reconnecting',
    JOINED: 'joined',
  },
  StreamVideo: ({ children }: { children: React.ReactNode }) => children,
  StreamVideoClient: {
    getOrCreateInstance: jest.fn(() => ({
      disconnectUser: mockDisconnectUser,
      call: jest.fn(() => ({
        camera: { disable: mockCameraDisable },
        microphone: { enable: mockMicEnable, toggle: jest.fn() },
        state: { callingState$: { subscribe: mockSubscribe } },
        join: mockJoin,
        leave: mockLeave,
      })),
    })),
  },
  callManager: {
    speaker: {
      setForceSpeakerphoneOn: jest.fn(),
    },
  },
}));

jest.mock('@/features/voice/api/voiceApi', () => ({
  getVoiceConfigApi: jest.fn(),
  issueVoiceTokenApi: jest.fn(),
  startVoiceCallApi: jest.fn(),
  acceptVoiceCallApi: jest.fn(),
  rejectVoiceCallApi: jest.fn(),
  endVoiceCallApi: jest.fn(),
}));

const sampleCall: VoiceCallResponse = {
  id: 'call-1',
  bookingId: 'booking-1',
  streamCallType: 'audio_call',
  streamCallId: 'booking-call-1',
  callerId: 'user-1',
  callerName: 'Khach Test',
  callerRole: 'CUSTOMER',
  calleeId: 'user-2',
  calleeName: 'Tho Test',
  calleeRole: 'PROVIDER',
  status: 'RINGING',
  startedAt: new Date().toISOString(),
  answeredAt: null,
  endedAt: null,
  durationSeconds: 0,
  endReason: null,
};

function Harness() {
  const { startCall } = useVoiceCall();
  return (
    <Pressable testID="start-call-btn" onPress={() => void startCall('booking-1')}>
      <Text>Start</Text>
    </Pressable>
  );
}

function renderWithProvider() {
  return render(
    <MotoFixThemeProvider forcedTheme="customer">
      <ToastProvider>
        <VoiceCallProvider>
          <Harness />
        </VoiceCallProvider>
      </ToastProvider>
    </MotoFixThemeProvider>,
  );
}

describe('VoiceCallProvider resilience', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAuthStore.setState({
      status: 'authenticated',
      user: {
        id: 'user-1',
        fullName: 'Khach Test',
        email: 'khach@example.test',
        phone: '0900000001',
        roles: ['CUSTOMER'],
        currentRole: 'CUSTOMER',
        status: 'active',
      },
    } as never);
    useVoiceCallStore.getState().reset();
    (getVoiceConfigApi as jest.Mock).mockResolvedValue({
      enabled: true,
      apiKey: 'stream-test-key',
      callType: 'audio_call',
      ringTimeoutSeconds: 45,
    });
    (issueVoiceTokenApi as jest.Mock).mockResolvedValue({
      apiKey: 'stream-test-key',
      token: 'jwt-test',
      userId: 'user-1',
      userName: 'Khach Test',
      userImage: null,
      callType: 'audio_call',
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    });
    (endVoiceCallApi as jest.Mock).mockResolvedValue({ ...sampleCall, status: 'CANCELLED' });
    mockJoin.mockRejectedValue(new Error('Network Error'));
  });

  test('ends backend call with JOIN_FAILED and resets Stream client when startCall join fails', async () => {
    (startVoiceCallApi as jest.Mock).mockResolvedValue(sampleCall);

    const { getByTestId } = await renderWithProvider();
    await waitFor(() => expect(getVoiceConfigApi).toHaveBeenCalled());

    await fireEvent.press(getByTestId('start-call-btn'));

    await waitFor(() => {
      expect(endVoiceCallApi).toHaveBeenCalledWith('booking-1', 'call-1', 'JOIN_FAILED');
    });
    expect(mockDisconnectUser).toHaveBeenCalled();
    expect(useVoiceCallStore.getState().activeCall).toBeNull();
  });

  test('ends backend call with JOIN_FAILED and resets Stream client when accept join fails', async () => {
    const incomingCall: VoiceCallResponse = {
      ...sampleCall,
      callerId: 'user-2',
      calleeId: 'user-1',
      status: 'RINGING',
    };
    const acceptedCall: VoiceCallResponse = { ...incomingCall, status: 'ACTIVE' };
    (acceptVoiceCallApi as jest.Mock).mockResolvedValue(acceptedCall);

    const { getByTestId } = await renderWithProvider();
    await waitFor(() => expect(getVoiceConfigApi).toHaveBeenCalled());

    await act(async () => {
      useVoiceCallStore.getState().setActiveCall(incomingCall, true);
    });

    await fireEvent.press(getByTestId('voice-call-accept-btn'));

    await waitFor(() => {
      expect(endVoiceCallApi).toHaveBeenCalledWith('booking-1', 'call-1', 'JOIN_FAILED');
    });
    expect(mockDisconnectUser).toHaveBeenCalled();
    expect(useVoiceCallStore.getState().activeCall).toBeNull();
  });
});
