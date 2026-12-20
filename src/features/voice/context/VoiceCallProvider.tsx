import {
  CallingState,
  StreamVideo,
  StreamVideoClient,
  callManager,
  type Call,
} from '@stream-io/video-react-native-sdk';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { PermissionsAndroid, Platform } from 'react-native';
import { normalizeApiError } from '@/api/errorHandler';
import { useToast } from '@/components/ui';
import { useAuthStore } from '@/stores/authStore';
import type { VoiceCallResponse } from '@/types/voice';
import {
  acceptVoiceCallApi,
  endVoiceCallApi,
  getVoiceConfigApi,
  issueVoiceTokenApi,
  rejectVoiceCallApi,
  startVoiceCallApi,
} from '../api/voiceApi';
import { VoiceCallModal } from '../components/VoiceCallModal';
import { useVoiceCallStore } from '../stores/voiceCallStore';
import { isDuplicateIncomingCall } from '../utils/voiceCallPure';

interface VoiceCallContextValue {
  voiceEnabled: boolean;
  isStarting: boolean;
  activeCall: VoiceCallResponse | null;
  startCall: (bookingId: string) => Promise<void>;
  handleIncomingEvent: (call: VoiceCallResponse) => void;
  handleCallAcceptedEvent: (call: VoiceCallResponse) => void;
  handleCallEndedEvent: (call: VoiceCallResponse) => void;
}

const VoiceCallContext = createContext<VoiceCallContextValue>({
  voiceEnabled: false,
  isStarting: false,
  activeCall: null,
  startCall: async () => { },
  handleIncomingEvent: () => { },
  handleCallAcceptedEvent: () => { },
  handleCallEndedEvent: () => { },
});

async function ensureMicrophonePermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  const granted = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
  if (granted) return true;
  const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO, {
    title: 'Quyền truy cập micro',
    message: 'MotoFix cần quyền micro để thực hiện cuộc gọi thoại giữa khách hàng và thợ sửa xe.',
    buttonPositive: 'Cho phép',
    buttonNegative: 'Từ chối',
  });
  return result === PermissionsAndroid.RESULTS.GRANTED;
}

export function VoiceCallProvider({ children }: { children: ReactNode }) {
  const user = useAuthStore((s) => s.user);
  const status = useAuthStore((s) => s.status);
  const { showToast } = useToast();

  const activeCall = useVoiceCallStore((s) => s.activeCall);
  const isIncoming = useVoiceCallStore((s) => s.isIncoming);
  const isMuted = useVoiceCallStore((s) => s.isMuted);
  const isSpeakerOn = useVoiceCallStore((s) => s.isSpeakerOn);
  const isConnecting = useVoiceCallStore((s) => s.isConnecting);
  const isReconnecting = useVoiceCallStore((s) => s.isReconnecting);
  const elapsedSeconds = useVoiceCallStore((s) => s.elapsedSeconds);
  const errorMessage = useVoiceCallStore((s) => s.errorMessage);

  const [voiceConfigEnabled, setVoiceConfigEnabled] = useState(false);
  const voiceEnabled = status === 'authenticated' && Boolean(user) && Platform.OS !== 'web' && voiceConfigEnabled;
  const [isStarting, setIsStarting] = useState(false);
  const [streamClient, setStreamClient] = useState<StreamVideoClient | null>(null);

  const streamClientRef = useRef<StreamVideoClient | null>(null);
  const currentStreamCallRef = useRef<Call | null>(null);
  const unsubCallRef = useRef<(() => void) | null>(null);
  const handledEndedCallIdsRef = useRef<Set<string>>(new Set());

  const teardownStreamCall = useCallback(async () => {
    if (unsubCallRef.current) {
      unsubCallRef.current();
      unsubCallRef.current = null;
    }
    try {
      callManager.speaker.setForceSpeakerphoneOn(false);
    } catch {
      // Ignore speaker reset errors outside an active call
    }
    const sc = currentStreamCallRef.current;
    currentStreamCallRef.current = null;
    if (sc) {
      try {
        await sc.leave();
      } catch {
        // Ignore leave errors during cleanup
      }
    }
  }, []);

  const resetStreamClient = useCallback(async () => {
    const client = streamClientRef.current;
    streamClientRef.current = null;
    setStreamClient(null);
    if (client) {
      try {
        await client.disconnectUser();
      } catch {
        // Ignore disconnect errors during recovery
      }
    }
  }, []);

  const ensureStreamClient = useCallback(async (): Promise<StreamVideoClient> => {
    if (streamClientRef.current) {
      return streamClientRef.current;
    }
    const tokenRes = await issueVoiceTokenApi();
    const client = StreamVideoClient.getOrCreateInstance({
      apiKey: tokenRes.apiKey,
      user: {
        id: tokenRes.userId,
        name: tokenRes.userName,
        ...(tokenRes.userImage ? { image: tokenRes.userImage } : {}),
      },
      token: tokenRes.token,
      tokenProvider: async () => {
        const next = await issueVoiceTokenApi();
        return next.token;
      },
    });
    streamClientRef.current = client;
    setStreamClient(client);
    return client;
  }, []);

  const joinAudioOnlyCall = useCallback(
    async (callMeta: VoiceCallResponse) => {
      const store = useVoiceCallStore.getState();
      store.setConnecting(true);
      store.setErrorMessage(null);
      try {
        const hasMic = await ensureMicrophonePermission();
        if (!hasMic) {
          store.setErrorMessage('Vui lòng cấp quyền micro để nói chuyện.');
          store.setMuted(true);
        }

        const client = await ensureStreamClient();
        const sc = client.call(callMeta.streamCallType || 'audio_call', callMeta.streamCallId);
        currentStreamCallRef.current = sc;

        // Enforce audio-only call (never enable camera)
        try {
          await sc.camera.disable();
        } catch {
          // Camera may already be disabled on audio_call
        }

        const unsubState = sc.state.callingState$.subscribe((state) => {
          if (state === CallingState.RECONNECTING) {
            useVoiceCallStore.getState().setReconnecting(true);
          } else if (state === CallingState.JOINED) {
            useVoiceCallStore.getState().setReconnecting(false);
            useVoiceCallStore.getState().setConnecting(false);
          }
        });
        unsubCallRef.current = () => unsubState.unsubscribe();

        await sc.join({ create: false });
        try {
          callManager.speaker.setForceSpeakerphoneOn(false);
          useVoiceCallStore.getState().setSpeakerOn(false);
        } catch {
          // Ignore speaker setup errors
        }

        if (hasMic) {
          try {
            await sc.microphone.enable();
            useVoiceCallStore.getState().setMuted(false);
          } catch {
            useVoiceCallStore
              .getState()
              .setErrorMessage('Không thể bật micro. Bạn vẫn có thể gọi qua SĐT thông thường.');
            useVoiceCallStore.getState().setMuted(true);
          }
        }
      } catch (err) {
        useVoiceCallStore
          .getState()
          .setErrorMessage('Không thể kết nối âm thanh cuộc gọi. Vui lòng thử lại hoặc dùng nút Gọi SĐT.');
        throw err;
      } finally {
        useVoiceCallStore.getState().setConnecting(false);
      }
    },
    [ensureStreamClient],
  );

  // Check voice config on auth / role-switch; full teardown on logout
  useEffect(() => {
    if (status !== 'authenticated' || !user) {
      void teardownStreamCall();
      if (streamClientRef.current) {
        void streamClientRef.current.disconnectUser().catch(() => { });
        streamClientRef.current = null;
        setStreamClient(null);
      }
      handledEndedCallIdsRef.current.clear();
      useVoiceCallStore.getState().reset();
      return;
    }

    if (Platform.OS === 'web') {
      return;
    }

    const controller = new AbortController();
    getVoiceConfigApi(controller.signal)
      .then((cfg) => {
        setVoiceConfigEnabled(Boolean(cfg.enabled && cfg.apiKey));
      })
      .catch(() => {
        setVoiceConfigEnabled(false);
      });

    return () => {
      controller.abort();
    };
  }, [status, user, teardownStreamCall]);

  // Live duration timer while ACTIVE
  useEffect(() => {
    if (!activeCall || activeCall.status !== 'ACTIVE') {
      return;
    }
    const baseMs = activeCall.answeredAt ? Date.parse(activeCall.answeredAt) : Date.now();
    const tick = () => {
      const secs = Math.max(0, Math.floor((Date.now() - baseMs) / 1000));
      useVoiceCallStore.getState().setElapsedSeconds(secs);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [activeCall]);

  const startCall = useCallback(
    async (bookingId: string) => {
      if (!voiceEnabled) {
        showToast('Gọi thoại trực tiếp chưa được cấu hình. Vui lòng dùng nút Gọi SĐT.', 'info');
        return;
      }
      if (isStarting || useVoiceCallStore.getState().activeCall) {
        showToast('Bạn đang có một cuộc gọi khác.', 'info');
        return;
      }
      const hasMic = await ensureMicrophonePermission();
      if (!hasMic) {
        showToast('Vui lòng cấp quyền micro để gọi thoại trực tiếp.', 'error');
        return;
      }
      setIsStarting(true);
      let createdCall: VoiceCallResponse | null = null;
      try {
        createdCall = await startVoiceCallApi(bookingId);
        useVoiceCallStore.getState().setActiveCall(createdCall, false);
        await joinAudioOnlyCall(createdCall);
      } catch (err) {
        const normalized = normalizeApiError(err);
        showToast(normalized.message || 'Không thể khởi tạo cuộc gọi thoại.', 'error');
        if (createdCall) {
          handledEndedCallIdsRef.current.add(createdCall.id);
          await endVoiceCallApi(createdCall.bookingId, createdCall.id, 'JOIN_FAILED').catch(
            () => { },
          );
        }
        await teardownStreamCall();
        await resetStreamClient();
        useVoiceCallStore.getState().setActiveCall(null);
      } finally {
        setIsStarting(false);
      }
    },
    [voiceEnabled, isStarting, joinAudioOnlyCall, teardownStreamCall, resetStreamClient, showToast],
  );

  const handleIncomingEvent = useCallback(
    (call: VoiceCallResponse) => {
      if (!user) return;
      const existing = useVoiceCallStore.getState().activeCall;
      if (
        isDuplicateIncomingCall(existing?.id, handledEndedCallIdsRef.current, call.id)
      ) {
        return;
      }
      const incoming = call.calleeId === user.id;
      useVoiceCallStore.getState().setActiveCall(call, incoming);
    },
    [user],
  );

  const handleCallAcceptedEvent = useCallback((call: VoiceCallResponse) => {
    const existing = useVoiceCallStore.getState().activeCall;
    if (existing && existing.id === call.id) {
      useVoiceCallStore.getState().setActiveCall(call, useVoiceCallStore.getState().isIncoming);
    }
  }, []);

  const handleCallEndedEvent = useCallback(
    (call: VoiceCallResponse) => {
      handledEndedCallIdsRef.current.add(call.id);
      const existing = useVoiceCallStore.getState().activeCall;
      if (existing && existing.id === call.id) {
        void teardownStreamCall();
        useVoiceCallStore.getState().setActiveCall(null);
        if (call.status === 'REJECTED') {
          showToast('Đối phương đã từ chối cuộc gọi.', 'info');
        } else if (call.status === 'MISSED') {
          showToast('Cuộc gọi nhỡ.', 'info');
        } else if (call.status === 'CANCELLED') {
          showToast('Cuộc gọi đã bị hủy.', 'info');
        }
      }
    },
    [teardownStreamCall, showToast],
  );

  const handleAccept = useCallback(async () => {
    const current = useVoiceCallStore.getState().activeCall;
    if (!current) return;
    let acceptedCall: VoiceCallResponse | null = null;
    try {
      acceptedCall = await acceptVoiceCallApi(current.bookingId, current.id);
      useVoiceCallStore.getState().setActiveCall(acceptedCall, true);
      await joinAudioOnlyCall(acceptedCall);
    } catch (err) {
      showToast(normalizeApiError(err).message || 'Không thể chấp nhận cuộc gọi.', 'error');
      if (acceptedCall) {
        handledEndedCallIdsRef.current.add(acceptedCall.id);
        await endVoiceCallApi(acceptedCall.bookingId, acceptedCall.id, 'JOIN_FAILED').catch(
          () => { },
        );
      }
      await teardownStreamCall();
      await resetStreamClient();
      useVoiceCallStore.getState().setActiveCall(null);
    }
}, [joinAudioOnlyCall, teardownStreamCall, resetStreamClient, showToast]);

const handleReject = useCallback(async () => {
  const current = useVoiceCallStore.getState().activeCall;
  if (!current) return;
  try {
    await rejectVoiceCallApi(current.bookingId, current.id);
  } finally {
    handledEndedCallIdsRef.current.add(current.id);
    await teardownStreamCall();
    useVoiceCallStore.getState().setActiveCall(null);
  }
}, [teardownStreamCall]);

const handleHangup = useCallback(async () => {
  const current = useVoiceCallStore.getState().activeCall;
  if (!current) return;
  try {
    await endVoiceCallApi(current.bookingId, current.id, 'HANGUP');
  } finally {
    handledEndedCallIdsRef.current.add(current.id);
    await teardownStreamCall();
    useVoiceCallStore.getState().setActiveCall(null);
  }
}, [teardownStreamCall]);

const handleToggleMute = useCallback(async () => {
  const sc = currentStreamCallRef.current;
  if (!sc) return;
  try {
    await sc.microphone.toggle();
    useVoiceCallStore.getState().setMuted(!useVoiceCallStore.getState().isMuted);
  } catch {
    showToast('Không thể thay đổi trạng thái micro.', 'error');
  }
}, [showToast]);

const handleToggleSpeaker = useCallback(() => {
  try {
    const next = !useVoiceCallStore.getState().isSpeakerOn;
    callManager.speaker.setForceSpeakerphoneOn(next);
    useVoiceCallStore.getState().setSpeakerOn(next);
  } catch {
    showToast('Không thể chuyển đổi loa ngoài.', 'error');
  }
}, [showToast]);

const counterpartName = activeCall
  ? activeCall.callerId === user?.id
    ? activeCall.calleeName
    : activeCall.callerName
  : '';

const contextValue = useMemo<VoiceCallContextValue>(
  () => ({
    voiceEnabled,
    isStarting,
    activeCall,
    startCall,
    handleIncomingEvent,
    handleCallAcceptedEvent,
    handleCallEndedEvent,
  }),
  [
    voiceEnabled,
    isStarting,
    activeCall,
    startCall,
    handleIncomingEvent,
    handleCallAcceptedEvent,
    handleCallEndedEvent,
  ],
);

const modal = activeCall ? (
  <VoiceCallModal
    call={activeCall}
    isIncoming={isIncoming}
    isMuted={isMuted}
    isSpeakerOn={isSpeakerOn}
    isConnecting={isConnecting}
    isReconnecting={isReconnecting}
    elapsedSeconds={elapsedSeconds}
    errorMessage={errorMessage}
    counterpartName={counterpartName || 'Đối tác MotoFix'}
    onAccept={() => {
      void handleAccept();
    }}
    onReject={() => {
      void handleReject();
    }}
    onHangup={() => {
      void handleHangup();
    }}
    onToggleMute={() => {
      void handleToggleMute();
    }}
    onToggleSpeaker={handleToggleSpeaker}
  />
) : null;

return (
  <VoiceCallContext.Provider value={contextValue}>
    {streamClient ? (
      <StreamVideo client={streamClient}>
        {children}
        {modal}
      </StreamVideo>
    ) : (
      <>
        {children}
        {modal}
      </>
    )}
  </VoiceCallContext.Provider>
);
}

export function useVoiceCall(): VoiceCallContextValue {
  return useContext(VoiceCallContext);
}
