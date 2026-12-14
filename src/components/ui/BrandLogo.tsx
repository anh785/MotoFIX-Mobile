import { Image, StyleSheet, Text, View } from 'react-native';
import { RolePalettes, useAppTheme, type BrandThemeName } from '@/theme';

const LOGO_MARK_RED = require('@/assets/images/logo-mark.png');
const LOGO_MARK_BLUE = require('@/assets/images/logo-mark-blue.png');

export interface BrandLogoProps {
  theme?: BrandThemeName;
  subtitle?: string;
  size?: 'regular' | 'large';
}

/**
 * Ported directly from MotoFIX-Frontend/src/components/ui/BrandLogo.tsx
 */
export function BrandLogo({ theme: forcedTheme, subtitle, size = 'regular' }: BrandLogoProps) {
  const { theme, themeName } = useAppTheme();
  const activeBrand = forcedTheme ?? themeName;
  const palette = RolePalettes[activeBrand];
  const logoSource = activeBrand === 'provider' ? LOGO_MARK_BLUE : LOGO_MARK_RED;
  const isLarge = size === 'large';

  return (
    <View
      style={styles.brand}
      accessible
      accessibilityRole="image"
      accessibilityLabel={subtitle ? `MotoFix - ${subtitle}` : 'MotoFix'}
    >
      <Image
        source={logoSource}
        resizeMode="contain"
        style={isLarge ? styles.markLarge : styles.markRegular}
      />
      <View style={styles.textWrap}>
        <Text
          allowFontScaling={false}
          style={[
            styles.word,
            { color: theme.colors.text },
            isLarge ? styles.wordLarge : styles.wordRegular,
          ]}
        >
          Moto
          <Text style={{ color: palette.primary }}>Fix</Text>
        </Text>
        {subtitle ? (
          <Text
            allowFontScaling={false}
            numberOfLines={1}
            style={[
              styles.subtitle,
              { color: theme.colors.subtext },
              isLarge ? styles.subtitleLarge : styles.subtitleRegular,
            ]}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  markRegular: {
    width: 42,
    height: 28,
  },
  markLarge: {
    width: 58,
    height: 39,
  },
  textWrap: {
    flexDirection: 'column',
  },
  word: {
    fontWeight: '900',
    letterSpacing: -0.6,
  },
  wordRegular: {
    fontSize: 21,
    lineHeight: 23,
  },
  wordLarge: {
    fontSize: 29,
    lineHeight: 31,
  },
  subtitle: {
    fontWeight: '800',
    letterSpacing: 0.9,
    textTransform: 'uppercase',
  },
  subtitleRegular: {
    marginTop: 2,
    fontSize: 10,
    lineHeight: 12,
  },
  subtitleLarge: {
    marginTop: 4,
    fontSize: 11,
    lineHeight: 13,
  },
});
