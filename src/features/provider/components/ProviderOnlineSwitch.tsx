import { useEffect, useState } from 'react';
import { Animated, Pressable, StyleSheet } from 'react-native';
import { useAppTheme } from '@/theme';
import { resolveProviderToggleVisualState } from '../utils/toggleVisualState';

export interface ProviderOnlineSwitchProps {
  isOnline: boolean;
  pendingTarget: boolean | null;
  disabled?: boolean;
  onToggle: (nextValue: boolean) => void;
}

const TRACK_WIDTH = 54;
const TRACK_HEIGHT = 30;
const THUMB_SIZE = 24;
const THUMB_LEFT_X = 3;
const THUMB_RIGHT_X = TRACK_WIDTH - THUMB_SIZE - 3;

export function ProviderOnlineSwitch({
  isOnline,
  pendingTarget,
  disabled = false,
  onToggle,
}: ProviderOnlineSwitchProps) {
  const { theme } = useAppTheme();
  const visual = resolveProviderToggleVisualState(isOnline, pendingTarget);
  const [thumbX] = useState(
    () => new Animated.Value(visual.thumbOnRight ? THUMB_RIGHT_X : THUMB_LEFT_X),
  );

  useEffect(() => {
    Animated.timing(thumbX, {
      toValue: visual.thumbOnRight ? THUMB_RIGHT_X : THUMB_LEFT_X,
      duration: 180,
      useNativeDriver: true,
    }).start();
  }, [thumbX, visual.thumbOnRight]);

  const trackColor =
    visual.trackTone === 'active_green'
      ? theme.colors.success
      : visual.trackTone === 'pending_green'
        ? '#86EFAC'
        : '#CBD5E1';

  const isBusy = pendingTarget !== null;

  return (
    <Pressable
      testID="provider-online-switch"
      onPress={() => onToggle(!isOnline)}
      disabled={disabled || isBusy}
      accessibilityRole="switch"
      accessibilityState={{ checked: visual.thumbOnRight, disabled: disabled || isBusy }}
      accessibilityLabel="Trạng thái sẵn sàng nhận đơn"
      hitSlop={6}
      style={[
        styles.track,
        {
          backgroundColor: trackColor,
          opacity: disabled && !isBusy ? 0.55 : 1,
        },
      ]}
    >
      <Animated.View
        style={[
          styles.thumb,
          {
            backgroundColor: theme.colors.white,
            transform: [{ translateX: thumbX }],
          },
        ]}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  track: {
    width: TRACK_WIDTH,
    height: TRACK_HEIGHT,
    borderRadius: TRACK_HEIGHT / 2,
    justifyContent: 'center',
    flexShrink: 0,
  },
  thumb: {
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.18,
    shadowRadius: 2,
    elevation: 2,
  },
});
