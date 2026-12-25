import { Feather } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '@/theme';
import { AppText } from './AppText';
import { Button, type ButtonVariant } from './Button';

export interface DialogProps {
  visible: boolean;
  title: string;
  description?: string;
  children?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  confirmVariant?: ButtonVariant;
  loading?: boolean;
  onConfirm?: () => void;
  onClose: () => void;
}

/**
 * Native modal dialog matching FE Modal/ConfirmDialog with Android hardware Back support.
 */
export function Dialog({
  visible,
  title,
  description,
  children,
  confirmLabel,
  cancelLabel = 'Đóng',
  confirmVariant = 'primary',
  loading = false,
  onConfirm,
  onClose,
}: DialogProps) {
  const { theme } = useAppTheme();
  const insets = useSafeAreaInsets();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={() => {
        if (!loading) onClose();
      }}
    >
      <Pressable
        style={[
          styles.overlay,
          {
            backgroundColor: theme.colors.overlay,
            paddingTop: Math.max(16, insets.top + 16),
            paddingBottom: Math.max(16, insets.bottom + 16),
            paddingLeft: Math.max(16, insets.left + 16),
            paddingRight: Math.max(16, insets.right + 16),
          },
        ]}
        onPress={() => {
          if (!loading) onClose();
        }}
      >
        <Pressable
          onPress={(e) => e.stopPropagation()}
          style={[
            styles.dialog,
            theme.shadows.lg,
            {
              backgroundColor: theme.colors.white,
              borderColor: theme.colors.border,
              borderRadius: theme.radii.md,
            },
          ]}
        >
          <View style={styles.head}>
            <AppText variant="h2" style={styles.title}>
              {title}
            </AppText>
            <Pressable
              onPress={() => {
                if (!loading) onClose();
              }}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Đóng hộp thoại"
              style={styles.closeBtn}
            >
              <Feather name="x" size={20} color={theme.colors.subtext} />
            </Pressable>
          </View>

          <ScrollView style={styles.bodyScroll} showsVerticalScrollIndicator={false}>
            {description ? (
              <AppText variant="body" tone="subtext" style={styles.description}>
                {description}
              </AppText>
            ) : null}
            {children}
          </ScrollView>

          <View style={styles.footer}>
            <Button
              title={cancelLabel}
              variant="ghost"
              size="sm"
              disabled={loading}
              onPress={onClose}
            />
            {confirmLabel && onConfirm ? (
              <Button
                title={confirmLabel}
                variant={confirmVariant}
                size="sm"
                loading={loading}
                onPress={onConfirm}
              />
            ) : null}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  dialog: {
    width: '100%',
    maxWidth: 440,
    maxHeight: '85%',
    borderWidth: 1,
    padding: 20,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 12,
  },
  title: {
    flex: 1,
  },
  closeBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bodyScroll: {
    flexGrow: 0,
  },
  description: {
    marginBottom: 8,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 18,
  },
});
