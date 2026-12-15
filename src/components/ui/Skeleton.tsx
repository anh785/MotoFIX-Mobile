import { useEffect, useState } from 'react';
import {
  Animated,
  StyleSheet,
  View,
  type DimensionValue,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useAppTheme } from '@/theme';

export interface SkeletonProps {
  width?: DimensionValue;
  height: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Animated pulsing placeholder matching FE Web Skeleton component.
 */
export function Skeleton({
  width = '100%',
  height,
  borderRadius,
  style,
}: SkeletonProps) {
  const { theme } = useAppTheme();
  const [opacity] = useState(() => new Animated.Value(0.45));

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.9,
          duration: 700,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0.45,
          duration: 700,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);

  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius: borderRadius ?? theme.radii.default,
          backgroundColor: theme.colors.border,
          opacity,
        },
        style,
      ]}
    />
  );
}

/**
 * Standard rescue flow skeleton matching FE CustomerBookingPage & ProviderJobDetailPage.
 */
export function BookingFlowSkeleton() {
  const { theme } = useAppTheme();

  return (
    <View style={styles.flowWrap}>
      <View
        style={[
          styles.card,
          {
            backgroundColor: theme.colors.white,
            borderColor: theme.colors.border,
            borderRadius: theme.radii.default,
          },
        ]}
      >
        <View style={styles.stepperRow}>
          {[0, 1, 2, 3, 4].map((idx) => (
            <View key={idx} style={styles.stepItem}>
              <Skeleton width={28} height={28} borderRadius={14} />
              <Skeleton width={42} height={10} borderRadius={4} />
            </View>
          ))}
        </View>
        <Skeleton width="100%" height={48} />
      </View>

      <View
        style={[
          styles.card,
          {
            backgroundColor: theme.colors.white,
            borderColor: theme.colors.border,
            borderRadius: theme.radii.default,
          },
        ]}
      >
        <Skeleton width="45%" height={24} />
        <Skeleton width="80%" height={14} />
        <Skeleton width="100%" height={220} />
        <Skeleton width="100%" height={44} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flowWrap: {
    gap: 14,
  },
  card: {
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  stepperRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  stepItem: {
    alignItems: 'center',
    gap: 6,
  },
});
