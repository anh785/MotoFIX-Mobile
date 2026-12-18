import { httpClient } from '@/api/httpClient';
import type {
  ChatContactResponse,
  ChatMediaUrlResponse,
  ChatMessagePageResponse,
  ChatMessageResponse,
  RawChatMessagePageResponse,
  SendChatMessagePayload,
  UploadChatMediaResponse,
} from '@/types/chat';

export const CHAT_PAGE_SIZE = 50;
export const CHAT_MAX_LENGTH = 1000;

export interface NativeChatUploadFile {
  uri: string;
  name: string;
  type: string;
}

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
  payload: string | SendChatMessagePayload,
): Promise<ChatMessageResponse> {
  const body: SendChatMessagePayload =
    typeof payload === 'string' ? { message: payload } : payload;
  const response = await httpClient.post<ChatMessageResponse>(
    `/bookings/${bookingId}/messages`,
    body,
  );
  return response.data;
}

export async function getBookingChatContactApi(
  bookingId: string,
): Promise<ChatContactResponse> {
  const response = await httpClient.get<ChatContactResponse>(
    `/bookings/${bookingId}/chat/contact`,
  );
  return response.data;
}

export async function uploadChatMediaApi(
  bookingId: string,
  file: NativeChatUploadFile,
  onProgress?: (percent: number) => void,
): Promise<UploadChatMediaResponse> {
  const formData = new FormData();
  formData.append('file', {
    uri: file.uri,
    name: file.name,
    type: file.type,
  } as unknown as Blob);

  const response = await httpClient.post<UploadChatMediaResponse>(
    `/bookings/${bookingId}/chat/media`,
    formData,
    {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 120_000,
      onUploadProgress: (event) => {
        if (!onProgress || !event.total) return;
        const pct = Math.min(100, Math.round((event.loaded / event.total) * 100));
        onProgress(pct);
      },
    },
  );
  return response.data;
}

export async function getChatMessageMediaUrlApi(
  bookingId: string,
  messageId: string,
): Promise<ChatMediaUrlResponse> {
  const response = await httpClient.get<ChatMediaUrlResponse>(
    `/bookings/${bookingId}/messages/${messageId}/media-url`,
  );
  return response.data;
}
