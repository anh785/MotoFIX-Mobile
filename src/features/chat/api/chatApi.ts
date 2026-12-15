import { httpClient } from '@/api/httpClient';
import type {
  ChatMessagePageResponse,
  ChatMessageResponse,
  RawChatMessagePageResponse,
} from '@/types/chat';

export const CHAT_PAGE_SIZE = 50;
export const CHAT_MAX_LENGTH = 1000;

export function normalizeChatPage(
  raw: RawChatMessagePageResponse | null | undefined,
  fallbackPage = 0,
  fallbackSize = CHAT_PAGE_SIZE,
): ChatMessagePageResponse {
  const content = Array.isArray(raw?.content) ? raw.content : [];
  const meta = raw?.page;
  const number = typeof meta?.number === 'number' ? meta.number : (raw?.number ?? fallbackPage);
  const size = typeof meta?.size === 'number' ? meta.size : (raw?.size ?? fallbackSize);
  const totalElements =
    typeof meta?.totalElements === 'number'
      ? meta.totalElements
      : (raw?.totalElements ?? content.length);
  const totalPages =
    typeof meta?.totalPages === 'number'
      ? meta.totalPages
      : (raw?.totalPages ?? Math.max(1, Math.ceil(totalElements / Math.max(1, size))));
  const first = raw?.first ?? number <= 0;
  const last = raw?.last ?? number >= Math.max(0, totalPages - 1);
  const empty = raw?.empty ?? content.length === 0;

  return {
    content,
    number,
    size,
    totalElements,
    totalPages,
    first,
    last,
    empty,
  };
}

export async function getBookingMessagesApi(
  bookingId: string,
  page = 0,
  size = CHAT_PAGE_SIZE,
): Promise<ChatMessagePageResponse> {
  const response = await httpClient.get<RawChatMessagePageResponse>(
    `/bookings/${bookingId}/messages`,
    { params: { page, size } },
  );
  return normalizeChatPage(response.data, page, size);
}

export async function sendBookingMessageApi(
  bookingId: string,
  message: string,
): Promise<ChatMessageResponse> {
  const response = await httpClient.post<ChatMessageResponse>(
    `/bookings/${bookingId}/messages`,
    { message },
  );
  return response.data;
}
