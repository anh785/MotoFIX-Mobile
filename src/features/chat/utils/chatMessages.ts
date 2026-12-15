import type { ChatMessageResponse } from '@/types/chat';
import { parseBackendDateTime } from '@/utils/formatters';
import { CHAT_MAX_LENGTH } from '../api/chatApi';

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
