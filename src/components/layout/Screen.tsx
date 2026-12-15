import { useEffect, useState, type ComponentRef, type ReactNode, type RefObject } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  ScrollView,
  StyleSheet,
  View,
  type ScrollViewProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { useAppTheme } from '@/theme';

export type ScreenScrollRef = ComponentRef<typeof ScrollView>;

export interface ScreenProps {
  children: ReactNode;
  scroll?: boolean;
  padded?: boolean;
  edges?: Edge[];
  header?: ReactNode;
  overlay?: ReactNode;
  scrollRef?: RefObject<ScreenScrollRef | null>;
  keyboardAvoiding?: boolean;
  contentContainerStyle?: StyleProp<ViewStyle>;
  scrollProps?: Omit<ScrollViewProps, 'contentContainerStyle'>;
}

/**
 * Standard MotoFIX Mobile screen wrapper:
 * - Handles SafeArea edges natively.
 * - Handles KeyboardAvoidingView for forms.
 * - Optional `overlay` renders fixed floating UI (e.g., FlowChatWidget) outside ScrollView.
 * - Intentionally has NO Footer (Footer is completely removed on Mobile per Phase 01 spec).
 */
export function Screen({
  children,
  scroll = true,
  padded = true,
  edges = ['top', 'bottom', 'left', 'right'],
  header,
  overlay,
  scrollRef,
  keyboardAvoiding = true,
  contentContainerStyle,
  scrollProps,
}: ScreenProps) {
  const { theme } = useAppTheme();
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  useEffect(() => {
    if (!keyboardAvoiding || !scroll) return;
    const showSub = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
    const hideSub = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [keyboardAvoiding, scroll]);

  const innerContent = scroll ? (
    <ScrollView
      ref={scrollRef}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      contentContainerStyle={[
        styles.scrollContent,
        padded && { padding: theme.spacing[4] },
        keyboardVisible && { paddingBottom: theme.spacing[4] + 96 },
        contentContainerStyle,
      ]}
      {...scrollProps}
    >
      {children}
    </ScrollView>
  ) : (
    <View
      style={[
        styles.staticContent,
        padded && { padding: theme.spacing[4] },
        contentContainerStyle,
      ]}
    >
      {children}
    </View>
  );

  const body = keyboardAvoiding ? (
    <KeyboardAvoidingView style={styles.flex} behavior="padding">
      {innerContent}
    </KeyboardAvoidingView>
  ) : (
    innerContent
  );

  return (
    <SafeAreaView
      edges={edges}
      style={[styles.safe, { backgroundColor: theme.colors.background }]}
    >
      {header}
      {body}
      {overlay}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
  staticContent: {
    flex: 1,
  },
});
