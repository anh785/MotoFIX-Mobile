import { Feather } from '@expo/vector-icons';
import NetInfo from '@react-native-community/netinfo';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useActiveHeaderHeight } from '@/stores/headerOffsetStore';
import { useNetworkStore } from '@/stores/networkStore';
import { AppText } from './AppText';

export function OfflineBanner() {
  const isOffline = useNetworkStore((s) => s.isOffline);
  const insets = useSafeAreaInsets();
  const activeHeaderHeight = useActiveHeaderHeight();

  if (!isOffline) {
    return null;
  }

  const topOffset = activeHeaderHeight > 0 ? activeHeaderHeight + 4 : insets.top + 8;

  return (
    <View
      testID="offline-banner"
      accessibilityRole="alert"
      style={[
        styles.wrapper,
        {
          top: topOffset,
        },
      ]}
    >
      <View style={styles.banner}>
        <Feather name="wifi-off" size={16} color="#92400E" />
        <AppText variant="caption" style={styles.text} numberOfLines={2}>
          Không có kết nối mạng. Đang hiển thị dữ liệu gần nhất (chỉ đọc).
        </AppText>
        <Pressable
          testID="offline-retry-btn"
          hitSlop={8}
          onPress={() => {
            void NetInfo.fetch().then((state) => {
              useNetworkStore.getState().setOnline(state.isConnected !== false);
            });
          }}
          style={styles.retryBtn}
        >
          <AppText variant="caption" weight="700" style={styles.retryText}>
            Thử lại
          </AppText>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 12,
    right: 12,
    zIndex: 900,
    elevation: 8,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEF3C7',
    borderColor: '#F59E0B',
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  text: {
    flex: 1,
    color: '#92400E',
  },
  retryBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: '#FDE68A',
  },
  retryText: {
    color: '#78350F',
  },
});
