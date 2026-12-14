import { httpClient } from '@/api/httpClient';
import type { UploadedMedia } from '@/types/media';

const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB (matching Backend & Web FE)
const ALLOWED_AVATAR_MIME = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const ALLOWED_AVATAR_EXT = new Set(['jpg', 'jpeg', 'png', 'webp']);

export interface NativeUploadFile {
  uri: string;
  name: string;
  type: string;
  fileSize?: number | null;
}

function extractExtension(fileNameOrUri: string): string {
  const clean = fileNameOrUri.split('?')[0] ?? '';
  const idx = clean.lastIndexOf('.');
  return idx >= 0 ? clean.slice(idx + 1).toLowerCase() : '';
}

export function normalizeAvatarMimeType(file: Pick<NativeUploadFile, 'name' | 'type' | 'uri'>): string {
  const rawType = file.type?.toLowerCase().trim();
  if (rawType === 'image/jpg') return 'image/jpeg';
  if (rawType && ALLOWED_AVATAR_MIME.has(rawType)) return rawType;

  const ext = extractExtension(file.name || file.uri);
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  return 'image/jpeg';
}

export function validateAvatarAsset(file: NativeUploadFile): string | null {
  if (typeof file.fileSize === 'number' && file.fileSize > MAX_AVATAR_BYTES) {
    return 'Dung lượng ảnh vượt quá giới hạn tối đa 5 MB.';
  }

  const rawType = file.type?.toLowerCase().trim();
  const ext = extractExtension(file.name || file.uri);
  const validMime = rawType ? ALLOWED_AVATAR_MIME.has(rawType) : false;
  const validExt = ext ? ALLOWED_AVATAR_EXT.has(ext) : false;

  if (!validMime && !validExt) {
    return 'Định dạng ảnh không được hỗ trợ. Vui lòng chọn JPG, PNG hoặc WebP.';
  }

  return null;
}

/**
 * Native FormData upload adapter for POST /api/media (multipart field "files").
 * Uses 60s timeout matching Web FE mediaApi.ts.
 */
export async function uploadMediaApi(files: NativeUploadFile[]): Promise<UploadedMedia[]> {
  const formData = new FormData();

  for (const file of files) {
    const mimeType = normalizeAvatarMimeType(file);
    const ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
    const safeName = file.name && file.name.includes('.') ? file.name : `upload_${Date.now()}.${ext}`;

    formData.append('files', {
      uri: file.uri,
      name: safeName,
      type: mimeType,
    } as unknown as Blob);
  }

  const response = await httpClient.post<UploadedMedia[]>('/media', formData, {
    timeout: 60_000,
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  });

  return response.data;
}
