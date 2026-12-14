import { httpClient } from '@/api/httpClient';
import type { MediaType, UploadedMedia } from '@/types/media';

export interface UploadProviderDocumentResponse {
  objectPath: string;
  mediaType: string;
}

export interface SignedDocumentUrlResponse {
  url: string;
  expiresInSeconds: number;
}

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB (matching Backend & Web FE)
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024; // 50 MB
export const MAX_BOOKING_MEDIA_FILES = 10;
export const MAX_BATCH_BYTES = 55 * 1024 * 1024;

const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const ALLOWED_IMAGE_EXT = new Set(['jpg', 'jpeg', 'png', 'webp']);

const ALLOWED_VIDEO_MIME = new Set(['video/mp4', 'video/quicktime', 'video/webm']);
const ALLOWED_VIDEO_EXT = new Set(['mp4', 'mov', 'webm']);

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

export function detectMediaType(file: Pick<NativeUploadFile, 'name' | 'type' | 'uri'>): MediaType {
  const rawType = file.type?.toLowerCase().trim();
  const ext = extractExtension(file.name || file.uri);
  if (
    (rawType && (rawType.startsWith('video/') || ALLOWED_VIDEO_MIME.has(rawType))) ||
    ALLOWED_VIDEO_EXT.has(ext)
  ) {
    return 'VIDEO';
  }
  return 'IMAGE';
}

export function normalizeMediaMimeType(
  file: Pick<NativeUploadFile, 'name' | 'type' | 'uri'>,
): string {
  const rawType = file.type?.toLowerCase().trim();
  if (rawType === 'image/jpg') return 'image/jpeg';
  if (rawType && (ALLOWED_IMAGE_MIME.has(rawType) || ALLOWED_VIDEO_MIME.has(rawType))) {
    return rawType;
  }

  const ext = extractExtension(file.name || file.uri);
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'mp4') return 'video/mp4';
  if (ext === 'mov') return 'video/quicktime';
  if (ext === 'webm') return 'video/webm';
  return 'image/jpeg';
}

export function normalizeAvatarMimeType(
  file: Pick<NativeUploadFile, 'name' | 'type' | 'uri'>,
): string {
  return normalizeMediaMimeType(file);
}

export function validateAvatarAsset(file: NativeUploadFile): string | null {
  if (typeof file.fileSize === 'number' && file.fileSize > MAX_IMAGE_BYTES) {
    return 'Dung lượng ảnh vượt quá giới hạn tối đa 5 MB.';
  }

  const rawType = file.type?.toLowerCase().trim();
  const ext = extractExtension(file.name || file.uri);
  const validMime = rawType ? ALLOWED_IMAGE_MIME.has(rawType) : false;
  const validExt = ext ? ALLOWED_IMAGE_EXT.has(ext) : false;

  if (!validMime && !validExt) {
    return 'Định dạng ảnh không được hỗ trợ. Vui lòng chọn JPG, PNG hoặc WebP.';
  }

  return null;
}

export function validateBookingMediaAsset(file: NativeUploadFile): string | null {
  const mediaType = detectMediaType(file);
  const rawType = file.type?.toLowerCase().trim();
  const ext = extractExtension(file.name || file.uri);

  if (mediaType === 'VIDEO') {
    const validMime = rawType ? ALLOWED_VIDEO_MIME.has(rawType) : false;
    const validExt = ext ? ALLOWED_VIDEO_EXT.has(ext) : false;
    if (!validMime && !validExt) {
      return 'Định dạng video không được hỗ trợ. Vui lòng chọn MP4, MOV hoặc WebM.';
    }
    if (typeof file.fileSize === 'number' && file.fileSize > MAX_VIDEO_BYTES) {
      return 'Dung lượng video vượt quá giới hạn tối đa 50 MB.';
    }
    return null;
  }

  const validMime = rawType ? ALLOWED_IMAGE_MIME.has(rawType) : false;
  const validExt = ext ? ALLOWED_IMAGE_EXT.has(ext) : false;
  if (!validMime && !validExt) {
    return 'Định dạng ảnh không được hỗ trợ. Vui lòng chọn JPG, PNG hoặc WebP.';
  }
  if (typeof file.fileSize === 'number' && file.fileSize > MAX_IMAGE_BYTES) {
    return 'Dung lượng ảnh vượt quá giới hạn tối đa 5 MB.';
  }
  return null;
}

function defaultExtensionForMime(mimeType: string): string {
  switch (mimeType) {
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    case 'video/mp4':
      return 'mp4';
    case 'video/quicktime':
      return 'mov';
    case 'video/webm':
      return 'webm';
    default:
      return 'jpg';
  }
}

/**
 * Splits files into sequential upload batches <= 55 MB so Backend multipart limits are respected.
 */
export function splitMediaIntoBatches<T extends NativeUploadFile>(files: T[]): T[][] {
  const batches: T[][] = [];
  let current: T[] = [];
  let currentBytes = 0;

  for (const file of files) {
    const size = typeof file.fileSize === 'number' && file.fileSize > 0 ? file.fileSize : 0;
    if (current.length > 0 && currentBytes + size > MAX_BATCH_BYTES) {
      batches.push(current);
      current = [file];
      currentBytes = size;
    } else {
      current.push(file);
      currentBytes += size;
    }
  }

  if (current.length > 0) {
    batches.push(current);
  }

  return batches;
}

/**
 * Native FormData upload adapter for POST /api/media (multipart field "files").
 * Uses 60s timeout matching Web FE mediaApi.ts.
 */
export async function uploadMediaApi(
  files: NativeUploadFile[],
  options?: { onUploadProgress?: (percent: number) => void },
): Promise<UploadedMedia[]> {
  const formData = new FormData();

  for (let i = 0; i < files.length; i += 1) {
    const file = files[i];
    const mimeType = normalizeMediaMimeType(file);
    const ext = defaultExtensionForMime(mimeType);
    const safeName =
      file.name && file.name.includes('.') ? file.name : `upload_${Date.now()}_${i}.${ext}`;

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
    onUploadProgress: options?.onUploadProgress
      ? (evt) => {
          if (evt.total && evt.total > 0) {
            const pct = Math.min(100, Math.round((evt.loaded / evt.total) * 100));
            options.onUploadProgress?.(pct);
          }
        }
      : undefined,
  });

  return response.data;
}

export function validateProviderDocumentAsset(file: NativeUploadFile): string | null {
  if (typeof file.fileSize === 'number' && file.fileSize > MAX_IMAGE_BYTES) {
    return 'Dung lượng tài liệu vượt quá giới hạn tối đa 5 MB.';
  }

  const rawType = file.type?.toLowerCase().trim();
  const ext = extractExtension(file.name || file.uri);
  const validMime = rawType ? ALLOWED_IMAGE_MIME.has(rawType) : false;
  const validExt = ext ? ALLOWED_IMAGE_EXT.has(ext) : false;

  if (!validMime && !validExt) {
    return 'Tài liệu KYC chỉ hỗ trợ ảnh JPG, PNG hoặc WebP.';
  }

  return null;
}

/**
 * Private KYC document upload for POST /api/providers/documents (multipart field "file").
 * Ensures matching extension and MIME type for Backend magic-byte validation.
 */
export async function uploadProviderDocumentApi(
  file: NativeUploadFile,
): Promise<UploadProviderDocumentResponse> {
  const formData = new FormData();
  const mimeType = normalizeAvatarMimeType(file);
  const ext = defaultExtensionForMime(mimeType);
  const baseName = file.name?.replace(/\.[^.]+$/, '') || `kyc_${Date.now()}`;
  const safeName = `${baseName}.${ext}`;

  formData.append('file', {
    uri: file.uri,
    name: safeName,
    type: mimeType,
  } as unknown as Blob);

  const response = await httpClient.post<UploadProviderDocumentResponse>(
    '/providers/documents',
    formData,
    {
      timeout: 60_000,
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    },
  );

  return response.data;
}

export async function getProviderDocumentSignedUrlApi(
  docType: 'id-document' | 'business-license',
): Promise<SignedDocumentUrlResponse> {
  const response = await httpClient.get<SignedDocumentUrlResponse>(
    `/providers/me/documents/${docType}/signed-url`,
  );
  return response.data;
}
