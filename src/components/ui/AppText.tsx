import { StyleSheet, Text, type TextProps, type TextStyle } from 'react-native';
import { useAppTheme } from '@/theme';

export type TextVariant =
  | 'hero'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'body'
  | 'bodyMedium'
  | 'label'
  | 'caption'
  | 'mono';

export type TextTone =
  | 'default'
  | 'subtext'
  | 'primary'
  | 'primaryDark'
  | 'white'
  | 'success'
  | 'warning'
  | 'error'
  | 'info';

export interface AppTextProps extends TextProps {
  variant?: TextVariant;
  tone?: TextTone;
  weight?: TextStyle['fontWeight'];
  align?: TextStyle['textAlign'];
}

export function AppText({
  variant = 'body',
  tone = 'default',
  weight,
  align,
  style,
  allowFontScaling = true,
  maxFontSizeMultiplier = 1.35,
  ...rest
}: AppTextProps) {
  const { theme } = useAppTheme();

  const toneColor: Record<TextTone, string> = {
    default: theme.colors.text,
    subtext: theme.colors.subtext,
    primary: theme.colors.primary,
    primaryDark: theme.colors.primaryDark,
    white: theme.colors.white,
    success: theme.colors.success,
    warning: theme.colors.warningText,
    error: theme.colors.error,
    info: theme.colors.info,
  };

  const variantStyle: Record<TextVariant, TextStyle> = {
    hero: {
      fontSize: theme.fontSizes.hero,
      lineHeight: theme.lineHeights.hero,
      fontWeight: theme.fontWeights.extrabold,
      letterSpacing: -0.4,
    },
    h1: {
      fontSize: theme.fontSizes.xxl,
      lineHeight: theme.lineHeights.xxl,
      fontWeight: theme.fontWeights.extrabold,
      letterSpacing: -0.3,
    },
    h2: {
      fontSize: theme.fontSizes.xl,
      lineHeight: theme.lineHeights.xl,
      fontWeight: theme.fontWeights.bold,
      letterSpacing: -0.2,
    },
    h3: {
      fontSize: theme.fontSizes.lg,
      lineHeight: theme.lineHeights.lg,
      fontWeight: theme.fontWeights.bold,
    },
    body: {
      fontSize: theme.fontSizes.base,
      lineHeight: theme.lineHeights.base,
      fontWeight: theme.fontWeights.regular,
    },
    bodyMedium: {
      fontSize: theme.fontSizes.md,
      lineHeight: theme.lineHeights.md,
      fontWeight: theme.fontWeights.medium,
    },
    label: {
      fontSize: theme.fontSizes.sm,
      lineHeight: theme.lineHeights.sm,
      fontWeight: theme.fontWeights.semibold,
    },
    caption: {
      fontSize: theme.fontSizes.xs,
      lineHeight: theme.lineHeights.xs,
      fontWeight: theme.fontWeights.regular,
    },
    mono: {
      fontFamily: theme.fontFamily.mono,
      fontSize: theme.fontSizes.xs,
      lineHeight: theme.lineHeights.sm,
      fontWeight: theme.fontWeights.medium,
    },
  };

  return (
    <Text
      allowFontScaling={allowFontScaling}
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      style={[
        styles.base,
        { fontFamily: theme.fontFamily.sans, color: toneColor[tone] },
        variantStyle[variant],
        weight ? { fontWeight: weight } : undefined,
        align ? { textAlign: align } : undefined,
        style,
      ]}
      {...rest}
    />
  );
}

const styles = StyleSheet.create({
  base: {
    includeFontPadding: false,
  },
});
