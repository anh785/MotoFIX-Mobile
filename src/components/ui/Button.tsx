import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  type PressableProps,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useAppTheme } from '@/theme';
import { AppText } from './AppText';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends Omit<PressableProps, 'style' | 'children'> {
  title: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  fullWidth?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
}

/**
 * Ported from MotoFIX-Frontend/src/components/ui/Button.tsx
 */
export function Button({
  title,
  variant = 'primary',
  size = 'md',
  loading = false,
  fullWidth = false,
  leftIcon,
  rightIcon,
  disabled,
  style,
  textStyle,
  accessibilityLabel,
  ...rest
}: ButtonProps) {
  const { theme } = useAppTheme();
  const isDisabled = Boolean(disabled || loading);

  const variantPalette: Record<
    ButtonVariant,
    { bg: string; pressedBg: string; border: string; text: string }
  > = {
    primary: {
      bg: theme.colors.primary,
      pressedBg: theme.colors.primaryDark,
      border: theme.colors.primary,
      text: theme.colors.white,
    },
    secondary: {
      bg: theme.colors.white,
      pressedBg: theme.colors.primaryLight,
      border: theme.colors.primaryBorder,
      text: theme.colors.primaryDark,
    },
    ghost: {
      bg: 'transparent',
      pressedBg: theme.colors.primaryLight,
      border: 'transparent',
      text: theme.colors.subtext,
    },
    danger: {
      bg: theme.colors.white,
      pressedBg: theme.colors.errorLight,
      border: theme.colors.errorBorder,
      text: theme.colors.error,
    },
  };

  const sizeStyles: Record<ButtonSize, { minHeight: number; paddingHorizontal: number; fontSize: number }> = {
    sm: { minHeight: 36, paddingHorizontal: 12, fontSize: theme.fontSizes.xs },
    md: { minHeight: 44, paddingHorizontal: 16, fontSize: theme.fontSizes.base },
    lg: { minHeight: 48, paddingHorizontal: 20, fontSize: theme.fontSizes.md },
  };

  const colors = variantPalette[variant];
  const dims = sizeStyles[size];

  return (
    <Pressable
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      style={({ pressed }) => [
        styles.button,
        {
          minHeight: dims.minHeight,
          paddingHorizontal: dims.paddingHorizontal,
          borderRadius: theme.radii.default,
          backgroundColor: pressed && !isDisabled ? colors.pressedBg : colors.bg,
          borderColor: colors.border,
          opacity: isDisabled ? 0.58 : 1,
        },
        fullWidth && styles.fullWidth,
        style,
      ]}
      {...rest}
    >
      {loading ? <ActivityIndicator size="small" color={colors.text} /> : leftIcon}
      <AppText
        numberOfLines={1}
        weight={theme.fontWeights.bold}
        style={[{ color: colors.text, fontSize: dims.fontSize }, textStyle]}
      >
        {title}
      </AppText>
      {!loading ? rightIcon : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    paddingVertical: 8,
  },
  fullWidth: {
    width: '100%',
  },
});
