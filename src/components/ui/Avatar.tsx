import { Image, StyleSheet, View } from 'react-native';
import { useAppTheme } from '@/theme';
import { toSafeAvatarUrl } from '@/utils/safeUrl';
import { AppText } from './AppText';

export type AvatarSize = 'sm' | 'md' | 'lg';

export interface AvatarProps {
  name?: string | null;
  src?: string | null;
  size?: AvatarSize;
}

const SIZE_MAP: Record<AvatarSize, { box: number; font: number }> = {
  sm: { box: 36, font: 13 },
  md: { box: 44, font: 16 },
  lg: { box: 60, font: 21 },
};

function getInitials(name?: string | null): string {
  if (!name) return 'MF';
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'MF';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function Avatar({ name, src, size = 'md' }: AvatarProps) {
  const { theme } = useAppTheme();
  const dims = SIZE_MAP[size];
  const safeSrc = toSafeAvatarUrl(src);

  return (
    <View
      style={[
        styles.wrap,
        {
          width: dims.box,
          height: dims.box,
          borderRadius: dims.box / 2,
          backgroundColor: theme.colors.primaryLight,
          borderColor: theme.colors.primaryBorder,
        },
      ]}
      accessibilityRole="image"
      accessibilityLabel={name ? `Ảnh đại diện ${name}` : 'Ảnh đại diện'}
    >
      {safeSrc ? (
        <Image
          source={{ uri: safeSrc }}
          style={{ width: dims.box, height: dims.box, borderRadius: dims.box / 2 }}
          resizeMode="cover"
        />
      ) : (
        <AppText
          weight={theme.fontWeights.extrabold}
          style={{ color: theme.colors.primaryDark, fontSize: dims.font }}
        >
          {getInitials(name)}
        </AppText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    flexShrink: 0,
  },
});
