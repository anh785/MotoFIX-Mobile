import { Feather } from '@expo/vector-icons';
import { useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import {
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { useAppTheme } from '@/theme';
import { AppText } from './AppText';

export type InputRef = ComponentRef<typeof TextInput>;

export interface InputProps extends TextInputProps {
  label?: string;
  required?: boolean;
  hint?: string;
  error?: string;
  leftIcon?: ReactNode;
  rightAddon?: ReactNode;
  isPassword?: boolean;
  inputRef?: Ref<InputRef>;
  containerStyle?: StyleProp<ViewStyle>;
}

/**
 * Ported from MotoFIX-Frontend/src/components/ui/Input.tsx & PasswordInput.tsx
 */
export function Input({
  label,
  required = false,
  hint,
  error,
  leftIcon,
  rightAddon,
  isPassword = false,
  editable = true,
  inputRef,
  containerStyle,
  style,
  onFocus,
  onBlur,
  ...rest
}: InputProps) {
  const { theme } = useAppTheme();
  const [focused, setFocused] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);

  const borderColor = error
    ? theme.colors.error
    : focused
      ? theme.colors.primary
      : theme.colors.border;

  return (
    <View style={[styles.field, containerStyle]}>
      {label ? (
        <View style={styles.labelRow}>
          <AppText variant="label">{label}</AppText>
          {required ? (
            <AppText variant="label" tone="error">
              {' '}
              *
            </AppText>
          ) : null}
        </View>
      ) : null}

      <View
        style={[
          styles.controlWrap,
          {
            borderColor,
            borderRadius: theme.radii.default,
            backgroundColor: editable ? theme.colors.white : theme.colors.gray,
          },
        ]}
      >
        {leftIcon ? <View style={styles.leftIcon}>{leftIcon}</View> : null}

        <TextInput
          ref={inputRef}
          editable={editable}
          secureTextEntry={isPassword && !passwordVisible}
          placeholderTextColor={theme.colors.subtext}
          accessibilityLabel={rest.accessibilityLabel ?? label}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[
            styles.input,
            {
              color: editable ? theme.colors.text : theme.colors.subtext,
              fontSize: theme.fontSizes.base,
              fontFamily: theme.fontFamily.sans,
            },
            style,
          ]}
          {...rest}
        />

        {isPassword ? (
          <Pressable
            onPress={() => setPasswordVisible((prev) => !prev)}
            accessibilityRole="button"
            accessibilityLabel={passwordVisible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            hitSlop={8}
            style={styles.toggleBtn}
          >
            <Feather
              name={passwordVisible ? 'eye-off' : 'eye'}
              size={18}
              color={theme.colors.subtext}
            />
          </Pressable>
        ) : rightAddon ? (
          <View style={styles.rightAddon}>{rightAddon}</View>
        ) : null}
      </View>

      {error ? (
        <AppText variant="caption" tone="error" weight={theme.fontWeights.medium}>
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="caption" tone="subtext">
          {hint}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    gap: 6,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  controlWrap: {
    minHeight: 46,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 10,
  },
  leftIcon: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    flex: 1,
    paddingVertical: 10,
  },
  rightAddon: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
