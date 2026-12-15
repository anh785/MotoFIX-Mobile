import { Feather } from '@expo/vector-icons';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { registerErrorToastNotifier } from '@/api/errorHandler';
import { useActiveHeaderHeight } from '@/stores/headerOffsetStore';
import { useAppTheme } from '@/theme';
import { AppText } from './AppText';

export type ToastTone = 'info' | 'success' | 'warning' | 'error';

interface ToastMessage {
  id: number;
  message: string;
  tone: ToastTone;
}

interface ToastContextValue {
  showToast: (message: string, tone?: ToastTone, durationMs?: number) => void;
  hideToast: () => void;
}

const ToastContext = createContext<ToastContextValue>({
  showToast: () => {},
  hideToast: () => {},
});

export function ToastProvider({ children }: { children: ReactNode }) {
  const { theme } = useAppTheme();
  const insets = useSafeAreaInsets();
  const headerHeight = useActiveHeaderHeight();
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seqRef = useRef(0);

  const hideToast = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setToast(null);
  }, []);

  const showToast = useCallback((message: string, tone: ToastTone = 'info', durationMs = 4000) => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    seqRef.current += 1;
    setToast({ id: seqRef.current, message, tone });
    timerRef.current = setTimeout(() => {
      setToast(null);
      timerRef.current = null;
    }, durationMs);
  }, []);

  useEffect(() => {
    registerErrorToastNotifier((message, tone) => {
      showToast(message, tone, tone === 'warning' ? 6000 : 4000);
    });
    return () => {
      registerErrorToastNotifier(null);
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, [showToast]);

  const value = useMemo(() => ({ showToast, hideToast }), [showToast, hideToast]);

  const palette = toast
    ? {
        info: {
          bg: theme.colors.infoLight,
          border: theme.colors.infoBorder,
          text: theme.colors.info,
          icon: 'info' as const,
        },
        success: {
          bg: theme.colors.successLight,
          border: theme.colors.successBorder,
          text: theme.colors.success,
          icon: 'check-circle' as const,
        },
        warning: {
          bg: theme.colors.warningLight,
          border: theme.colors.warningBorder,
          text: theme.colors.warningText,
          icon: 'alert-triangle' as const,
        },
        error: {
          bg: theme.colors.errorLight,
          border: theme.colors.errorBorder,
          text: theme.colors.error,
          icon: 'alert-circle' as const,
        },
      }[toast.tone]
    : null;

  return (
    <ToastContext.Provider value={value}>
      {children}
      {toast && palette ? (
        <View
          pointerEvents="box-none"
          style={[
            styles.container,
            { top: insets.top + headerHeight + 8 },
          ]}
        >
          <Pressable
            onPress={hideToast}
            accessibilityRole="alert"
            style={[
              styles.toast,
              theme.shadows.md,
              {
                backgroundColor: palette.bg,
                borderColor: palette.border,
                borderRadius: theme.radii.md,
              },
            ]}
          >
            <Feather name={palette.icon} size={18} color={palette.text} />
            <AppText
              variant="body"
              weight={theme.fontWeights.medium}
              style={[styles.text, { color: palette.text }]}
            >
              {toast.message}
            </AppText>
            <Feather name="x" size={16} color={palette.text} />
          </Pressable>
        </View>
      ) : null}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  return useContext(ToastContext);
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 999,
  },
  toast: {
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  text: {
    flex: 1,
  },
});
