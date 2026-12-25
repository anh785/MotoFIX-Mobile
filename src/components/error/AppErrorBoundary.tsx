import { Feather } from '@expo/vector-icons';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText, Button } from '@/components/ui';
import { captureErrorBoundaryException } from '@/monitoring/sentry';
import { scrubSensitiveString } from '@/monitoring/sentrySanitizer';
import { useAppTheme } from '@/theme';

export interface AppErrorFallbackProps {
  error: Error | null;
  onRetry: () => void;
}

export function AppErrorFallback({ error, onRetry }: AppErrorFallbackProps) {
  const { theme } = useAppTheme();
  const insets = useSafeAreaInsets();
  const showDevDetail = typeof __DEV__ !== 'undefined' && __DEV__ && Boolean(error?.message);

  return (
    <View
      testID="error-boundary-fallback"
      accessibilityRole="alert"
      style={[
        styles.container,
        {
          backgroundColor: theme.colors.background,
          paddingTop: insets.top + 24,
          paddingBottom: insets.bottom + 24,
        },
      ]}
    >
      <View
        style={[
          styles.card,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
            borderRadius: theme.radii.lg,
          },
        ]}
      >
        <View
          style={[
            styles.iconCircle,
            {
              backgroundColor: theme.colors.errorLight,
              borderRadius: theme.radii.lg,
            },
          ]}
        >
          <Feather name="alert-triangle" size={28} color={theme.colors.error} />
        </View>

        <AppText variant="h2" align="center">
          Ứng dụng gặp sự cố ngoài dự kiến
        </AppText>

        <AppText variant="body" tone="subtext" align="center" style={styles.description}>
          Giao diện này vừa gặp lỗi không mong muốn. Thông tin tài khoản và phiên làm việc của bạn
          vẫn được giữ nguyên. Vui lòng thử tải lại giao diện.
        </AppText>

        {showDevDetail ? (
          <View
            style={[
              styles.devBox,
              {
                backgroundColor: theme.colors.gray,
                borderColor: theme.colors.border,
                borderRadius: theme.radii.default,
              },
            ]}
          >
            <AppText variant="caption" tone="subtext" align="center">
              [DEV] {scrubSensitiveString(error?.message ?? '')}
            </AppText>
          </View>
        ) : null}

        <View style={styles.action}>
          <Button
            testID="error-boundary-retry-button"
            title="Thử lại giao diện"
            variant="primary"
            fullWidth
            onPress={onRetry}
          />
        </View>
      </View>
    </View>
  );
}

export interface AppErrorBoundaryProps {
  children: ReactNode;
  boundaryName?: string;
  onReset?: () => void;
  fallback?: (props: AppErrorFallbackProps) => ReactNode;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  state: AppErrorBoundaryState = {
    hasError: false,
    error: null,
  };

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return {
      hasError: true,
      error,
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    captureErrorBoundaryException(error, errorInfo.componentStack, this.props.boundaryName);
  }

  private readonly handleRetry = (): void => {
    this.props.onReset?.();
    this.setState({
      hasError: false,
      error: null,
    });
  };

  render(): ReactNode {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback({
          error: this.state.error,
          onRetry: this.handleRetry,
        });
      }
      return <AppErrorFallback error={this.state.error} onRetry={this.handleRetry} />;
    }

    return this.props.children;
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    borderWidth: 1,
    paddingHorizontal: 24,
    paddingVertical: 28,
    alignItems: 'center',
    gap: 14,
  },
  iconCircle: {
    width: 60,
    height: 60,
    alignItems: 'center',
    justifyContent: 'center',
  },
  description: {
    lineHeight: 22,
  },
  devBox: {
    width: '100%',
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  action: {
    width: '100%',
    marginTop: 6,
  },
});
