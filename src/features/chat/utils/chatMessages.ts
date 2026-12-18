import type { ChatMediaType, ChatMessageResponse } from '@/types/chat';
import { parseBackendDateTime } from '@/utils/formatters';
import { CHAT_MAX_LENGTH } from '../api/chatApi';

export const CHAT_MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const CHAT_MAX_VIDEO_BYTES = 50 * 1024 * 1024;

const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const ALLOWED_VIDEO_MIME = new Set(['video/mp4', 'video/quicktime', 'video/webm']);
const ALLOWED_IMAGE_EXT = /\.(jpe?g|png|webp)$/i;
const ALLOWED_VIDEO_EXT = /\.(mp4|mov|webm)$/i;

export function validateChatDraft(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return 'Vui lòng nhập nội dung tin nhắn.';
  }
  if (trimmed.length > CHAT_MAX_LENGTH) {
    return `Tin nhắn tối đa ${CHAT_MAX_LENGTH} ký tự.`;
  }
  return null;
}

export function validateChatSubmission(raw: string, hasMedia: boolean): string | null {
  const trimmed = raw.trim();
  if (!hasMedia && !trimmed) {
    return 'Vui lòng nhập nội dung tin nhắn.';
  }
  if (trimmed.length > CHAT_MAX_LENGTH) {
    return `Tin nhắn tối đa ${CHAT_MAX_LENGTH} ký tự.`;
  }
  return null;
}

export type ChatMediaValidationResult =
  | { valid: true; mediaType: ChatMediaType }
  | { valid: false; message: string };

export function validateChatMediaAsset(asset: {
  name?: string | null;
  type?: string | null;
  fileSize?: number | null;
}): ChatMediaValidationResult {
  const mime = (asset.type ?? '').toLowerCase();
  const name = asset.name ?? '';
  const size = asset.fileSize;

  const isImage = ALLOWED_IMAGE_MIME.has(mime) || (!mime && ALLOWED_IMAGE_EXT.test(name));
  const isVideo = ALLOWED_VIDEO_MIME.has(mime) || (!mime && ALLOWED_VIDEO_EXT.test(name));

  if (isImage) {
    if (typeof size === 'number' && size > CHAT_MAX_IMAGE_BYTES) {
      return { valid: false, message: 'Ảnh vượt quá giới hạn tối đa 5 MB.' };
    }
    return { valid: true, mediaType: 'IMAGE' };
  }

  if (isVideo) {
    if (typeof size === 'number' && size > CHAT_MAX_VIDEO_BYTES) {
      return { valid: false, message: 'Video vượt quá giới hạn tối đa 50 MB.' };
    }
    return { valid: true, mediaType: 'VIDEO' };
  }

  return {
    valid: false,
    message: 'Chỉ hỗ trợ ảnh (JPG, PNG, WebP tối đa 5 MB) hoặc video (MP4, MOV, WebM tối đa 50 MB).',
  };
}

export function sanitizePhoneForDial(phone?: string | null): string | null {
  if (!phone) return null;
  const cleaned = phone.trim().replace(/[^+\d]/g, '');
  return cleaned.length >= 6 ? cleaned : null;
}

export function getChatMessagePreviewText(
  msg: Pick<ChatMessageResponse, 'message' | 'mediaType'>,
): string {
  const trimmed = (msg.message ?? '').trim();
  if (trimmed) return trimmed;
  if (msg.mediaType === 'VIDEO') return '[Video]';
  if (msg.mediaType === 'IMAGE') return '[Hình ảnh]';
  return '';
}

export interface SearchRoundUiState {
  hasNextRound: boolean;
  isInstantEligible: boolean;
  showExpandButton: boolean;
  showCountdown: boolean;
  buttonEnabled: boolean;
}

export function resolveSearchRoundUiState(params: {
  searchRound: number;
  currentRoundCandidatesCount?: number | null;
  canSearchAgain: boolean;
  remainingWaitSec: number | null;
  acceptedOffersCount: number;
}): SearchRoundUiState {
  const hasNextRound = params.searchRound < 3;
  const hasAccepted = params.acceptedOffersCount > 0;
  const isInstantEligible =
    hasNextRound &&
    !hasAccepted &&
    params.canSearchAgain &&
    params.currentRoundCandidatesCount != null &&
    params.currentRoundCandidatesCount < 5;
  const showExpandButton = !hasAccepted && hasNextRound;
  const showCountdown =
    hasNextRound &&
    params.remainingWaitSec != null &&
    params.remainingWaitSec > 0 &&
    !isInstantEligible;

  return {
    hasNextRound,
    isInstantEligible,
    showExpandButton,
    showCountdown,
    buttonEnabled: showExpandButton && params.canSearchAgain,
  };
}

export function mergeChatMessages(
  existing: readonly ChatMessageResponse[],
  incoming: readonly ChatMessageResponse[],
): ChatMessageResponse[] {
  const byId = new Map<string, ChatMessageResponse>();
  for (const item of existing) {
    if (item?.id) byId.set(item.id, item);
  }
  for (const item of incoming) {
    if (item?.id) byId.set(item.id, item);
  }

  return Array.from(byId.values()).sort((a, b) => {
    const tA = parseBackendDateTime(a.createdAt);
    const tB = parseBackendDateTime(b.createdAt);
    if (tA != null && tB != null && tA !== tB) return tA - tB;
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

export function formatChatTime(raw?: string | null): string {
  const ms = parseBackendDateTime(raw);
  if (!ms) return '';
  return new Date(ms).toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getChatDateKey(raw?: string | null): string {
  const ms = parseBackendDateTime(raw);
  if (!ms) return '';
  const dt = new Date(ms);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatChatDateDivider(dateKey: string): string {
  if (!dateKey) return '';
  const todayKey = getChatDateKey(new Date().toISOString());
  if (dateKey === todayKey) return 'Hôm nay';

  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (dateKey === getChatDateKey(yesterday.toISOString())) return 'Hôm qua';

  const parts = dateKey.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dateKey;
}
