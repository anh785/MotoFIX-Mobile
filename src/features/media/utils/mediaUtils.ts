export interface NormalizedMediaItem {
  url: string;
  type: 'IMAGE' | 'VIDEO';
}

const VIDEO_EXT_RE = /\.(mp4|mov|webm|m4v)(\?|#|$)/i;
const HTTP_URL_RE = /^https?:\/\//i;

/**
 * Normalizes backend booking/offer media items:
 * - Trims URLs and drops empty or non-HTTP(S) entries.
 * - Detects VIDEO case-insensitively or by file extension.
 */
export function normalizeMediaItems(
  raw: readonly { url?: string | null; type?: string | null }[] | null | undefined,
): NormalizedMediaItem[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];

  const result: NormalizedMediaItem[] = [];
  for (const item of raw) {
    const url = typeof item?.url === 'string' ? item.url.trim() : '';
    if (!url || !HTTP_URL_RE.test(url)) continue;
    const rawType = typeof item?.type === 'string' ? item.type.trim().toUpperCase() : '';
    const isVideo = rawType === 'VIDEO' || VIDEO_EXT_RE.test(url);
    result.push({
      url,
      type: isVideo ? 'VIDEO' : 'IMAGE',
    });
  }
  return result;
}
