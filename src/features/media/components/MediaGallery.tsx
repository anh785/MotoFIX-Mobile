import { Feather } from '@expo/vector-icons';
import { Image as ExpoImage } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui';
import { useAppTheme } from '@/theme';
import { normalizeMediaItems, type NormalizedMediaItem } from '../utils/mediaUtils';

function appendRetryParam(url: string, attempt: number): string {
  if (attempt <= 0) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}retry=${attempt}`;
}

function LightboxVideoPlayer({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = false;
  });
  return (
    <VideoView
      player={player}
      style={styles.lightboxVideo}
      nativeControls
      contentFit="contain"
    />
  );
}

export interface MediaLightboxOverlayProps {
  items: readonly NormalizedMediaItem[];
  index: number;
  onChangeIndex: (nextIndex: number) => void;
  onClose: () => void;
}

/**
 * Full-screen dark-dimmed media lightbox (rgba(0,0,0,0.92)).
 * Can be rendered inside a standalone Modal or inline inside an existing Modal
 * to avoid Android dual-Modal stacking issues.
 */
export function MediaLightboxOverlay({
  items,
  index,
  onChangeIndex,
  onClose,
}: MediaLightboxOverlayProps) {
  const { theme } = useAppTheme();
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  const safeIdx = Math.max(0, Math.min(index, items.length - 1));
  const current = items[safeIdx];
  if (!current) return null;

  const canPrev = safeIdx > 0;
  const canNext = safeIdx < items.length - 1;
  const displayUrl = appendRetryParam(current.url, retryCount);

  const move = (delta: number) => {
    const next = safeIdx + delta;
    if (next < 0 || next >= items.length) return;
    setLoading(true);
    setFailed(false);
    setRetryCount(0);
    onChangeIndex(next);
  };

  return (
    <View style={styles.lightboxBackdrop}>
      <View style={styles.lightboxHeader}>
        <AppText variant="bodyMedium" weight={theme.fontWeights.bold} style={styles.lightboxTitle}>
          {current.type === 'VIDEO' ? 'Video sự cố' : 'Ảnh sự cố'} · {safeIdx + 1} / {items.length}
        </AppText>
        <Pressable
          onPress={onClose}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Đóng xem ảnh"
          style={styles.closeBtn}
        >
          <Feather name="x" size={22} color="#FFFFFF" />
        </Pressable>
      </View>

      <Pressable style={styles.lightboxStage} onPress={onClose}>
        <Pressable style={styles.lightboxContent} onPress={(e) => e.stopPropagation()}>
          {current.type === 'VIDEO' ? (
            <LightboxVideoPlayer key={current.url} uri={current.url} />
          ) : failed ? (
            <View style={styles.lightboxError}>
              <Feather name="alert-circle" size={32} color="#FCA5A5" />
              <AppText variant="body" style={styles.lightboxErrorText}>
                Không thể tải ảnh sự cố.
              </AppText>
              <Pressable
                onPress={() => {
                  setFailed(false);
                  setLoading(true);
                  setRetryCount((c) => c + 1);
                }}
                style={styles.retryPill}
              >
                <Feather name="refresh-cw" size={14} color="#FFFFFF" />
                <AppText variant="caption" weight={theme.fontWeights.bold} style={{ color: '#FFFFFF' }}>
                  Tải lại
                </AppText>
              </Pressable>
            </View>
          ) : (
            <View style={styles.lightboxImgWrap}>
              <ExpoImage
                key={displayUrl}
                source={{ uri: displayUrl }}
                style={styles.lightboxImage}
                contentFit="contain"
                cachePolicy="memory-disk"
                transition={150}
                onLoadStart={() => setLoading(true)}
                onLoad={() => setLoading(false)}
                onError={() => {
                  setLoading(false);
                  setFailed(true);
                }}
              />
              {loading ? (
                <View style={styles.lightboxSpinner}>
                  <ActivityIndicator size="large" color="#FFFFFF" />
                </View>
              ) : null}
            </View>
          )}
        </Pressable>
      </Pressable>

      {items.length > 1 ? (
        <View style={styles.lightboxNavRow}>
          <Pressable
            disabled={!canPrev}
            onPress={() => move(-1)}
            style={[styles.navBtn, !canPrev && styles.navBtnDisabled]}
            accessibilityLabel="Ảnh trước"
          >
            <Feather name="chevron-left" size={22} color="#FFFFFF" />
          </Pressable>
          <Pressable
            disabled={!canNext}
            onPress={() => move(1)}
            style={[styles.navBtn, !canNext && styles.navBtnDisabled]}
            accessibilityLabel="Ảnh tiếp theo"
          >
            <Feather name="chevron-right" size={22} color="#FFFFFF" />
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

function MediaThumbnailTile({
  item,
  index,
  onPress,
}: {
  item: NormalizedMediaItem;
  index: number;
  onPress: () => void;
}) {
  const { theme } = useAppTheme();
  const [loading, setLoading] = useState(item.type === 'IMAGE');
  const [failed, setFailed] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  if (item.type === 'VIDEO') {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`Mở video sự cố #${index + 1}`}
        style={[
          styles.thumbTile,
          styles.videoTile,
          {
            borderColor: theme.colors.border,
            borderRadius: theme.radii.default,
          },
        ]}
      >
        <Feather name="play-circle" size={26} color="#FFFFFF" />
        <AppText variant="caption" weight={theme.fontWeights.semibold} style={{ color: '#FFFFFF' }}>
          Video #{index + 1}
        </AppText>
      </Pressable>
    );
  }

  const uri = appendRetryParam(item.url, retryCount);

  if (failed) {
    return (
      <Pressable
        onPress={() => {
          setFailed(false);
          setLoading(true);
          setRetryCount((c) => c + 1);
        }}
        accessibilityRole="button"
        accessibilityLabel="Tải lại ảnh sự cố"
        style={[
          styles.thumbTile,
          styles.errorTile,
          {
            backgroundColor: theme.colors.gray,
            borderColor: theme.colors.border,
            borderRadius: theme.radii.default,
          },
        ]}
      >
        <Feather name="refresh-cw" size={18} color={theme.colors.primaryDark} />
        <AppText variant="caption" tone="subtext">
          Tải lại
        </AppText>
      </Pressable>
    );
  }

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Phóng to ảnh sự cố #${index + 1}`}
      style={[
        styles.thumbTile,
        {
          backgroundColor: theme.colors.gray,
          borderColor: theme.colors.border,
          borderRadius: theme.radii.default,
        },
      ]}
    >
      <ExpoImage
        key={uri}
        source={{ uri }}
        style={styles.thumbImage}
        contentFit="cover"
        cachePolicy="memory-disk"
        transition={150}
        onLoadStart={() => setLoading(true)}
        onLoad={() => setLoading(false)}
        onError={() => {
          setLoading(false);
          setFailed(true);
        }}
      />
      {loading ? (
        <View style={styles.thumbLoader}>
          <ActivityIndicator size="small" color={theme.colors.primary} />
        </View>
      ) : null}
    </Pressable>
  );
}

export interface MediaGalleryProps {
  items: readonly { url?: string | null; type?: string | null }[] | null | undefined;
  /**
   * Optional handler when MediaGallery is rendered inside an already-open Modal.
   * When provided, parent renders <MediaLightboxOverlay> inline instead of a nested Modal.
   */
  onSelectIndex?: (index: number) => void;
}

export function MediaGallery({ items, onSelectIndex }: MediaGalleryProps) {
  const normalized = normalizeMediaItems(items);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  if (normalized.length === 0) return null;

  const handleOpen = (idx: number) => {
    if (onSelectIndex) {
      onSelectIndex(idx);
    } else {
      setSelectedIndex(idx);
    }
  };

  return (
    <>
      <View style={styles.grid}>
        {normalized.map((item, idx) => (
          <MediaThumbnailTile
            key={`${item.url}_${idx}`}
            item={item}
            index={idx}
            onPress={() => handleOpen(idx)}
          />
        ))}
      </View>

      {!onSelectIndex ? (
        <Modal
          visible={selectedIndex !== null}
          transparent
          statusBarTranslucent
          animationType="fade"
          onRequestClose={() => setSelectedIndex(null)}
        >
          {selectedIndex !== null ? (
            <MediaLightboxOverlay
              items={normalized}
              index={selectedIndex}
              onChangeIndex={setSelectedIndex}
              onClose={() => setSelectedIndex(null)}
            />
          ) : null}
        </Modal>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  thumbTile: {
    width: 88,
    height: 88,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  thumbImage: {
    width: '100%',
    height: '100%',
  },
  thumbLoader: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(241, 245, 249, 0.7)',
  },
  videoTile: {
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  errorTile: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    padding: 6,
  },
  lightboxBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.92)',
    zIndex: 50,
    paddingTop: 44,
    paddingBottom: 28,
    paddingHorizontal: 16,
    justifyContent: 'space-between',
  },
  lightboxHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  lightboxTitle: {
    color: '#FFFFFF',
  },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  lightboxStage: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  lightboxContent: {
    width: '100%',
    height: '86%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  lightboxImgWrap: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  lightboxImage: {
    width: '100%',
    height: '100%',
  },
  lightboxSpinner: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    alignItems: 'center',
  },
  lightboxVideo: {
    width: '100%',
    height: 320,
    borderRadius: 8,
  },
  lightboxError: {
    alignItems: 'center',
    gap: 10,
  },
  lightboxErrorText: {
    color: '#FECACA',
  },
  retryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
  },
  lightboxNavRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 20,
  },
  navBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navBtnDisabled: {
    opacity: 0.3,
  },
});
