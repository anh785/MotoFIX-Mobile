import type { VoiceCallStatus } from '@/types/voice';

export function formatCallDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function getVoiceCallStatusLabel(params: {
  status: VoiceCallStatus;
  isIncoming: boolean;
  isConnecting: boolean;
  isReconnecting: boolean;
  elapsedSeconds: number;
}): string {
  if (params.isReconnecting) return 'Đang kết nối lại...';
  if (params.isConnecting) return 'Đang kết nối...';
  switch (params.status) {
    case 'ACTIVE':
      return formatCallDuration(params.elapsedSeconds);
    case 'RINGING':
      return params.isIncoming ? 'Cuộc gọi thoại đến...' : 'Đang đổ chuông...';
    case 'REJECTED':
      return 'Cuộc gọi bị từ chối';
    case 'MISSED':
      return 'Cuộc gọi nhỡ';
    case 'CANCELLED':
      return 'Đã hủy cuộc gọi';
    case 'ENDED':
      return 'Cuộc gọi đã kết thúc';
    default:
      return 'Cuộc gọi thoại';
  }
}

export function isDuplicateIncomingCall(
  currentCallId: string | null | undefined,
  endedCallIds: Set<string>,
  incomingCallId: string | null | undefined,
): boolean {
  if (!incomingCallId) return true;
  if (endedCallIds.has(incomingCallId)) return true;
  if (currentCallId && currentCallId === incomingCallId) return true;
  return false;
}

export function isValidWebAdminUrl(raw: string | null | undefined): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!/^https?:\/\//i.test(trimmed)) return false;
  // Security: never allow tokens embedded in URL
  if (/access_?token=|refresh_?token=|jwt=|authorization=/i.test(trimmed)) return false;
  return true;
}
