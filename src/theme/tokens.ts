import { Platform, type TextStyle, type ViewStyle } from 'react-native';

export type BrandThemeName = 'customer' | 'provider' | 'admin';

export type BadgeTone = 'neutral' | 'primary' | 'info' | 'success' | 'warning' | 'danger';

export interface RoleColorPalette {
  primary: string;
  secondary: string;
  primaryLight: string;
  primaryDark: string;
  primaryBorder: string;
  primarySoft: string;
}

/**
 * Inherited directly from MotoFIX-Frontend/src/styles/tokens.css
 */
export const RolePalettes: Record<BrandThemeName, RoleColorPalette> = {
  customer: {
    primary: '#e53935',
    secondary: '#ff7043',
    primaryLight: '#ffebe9',
    primaryDark: '#b71c1c',
    primaryBorder: '#f7c5c4',
    primarySoft: '#f19492',
  },
  provider: {
    primary: '#1976d2',
    secondary: '#42a5f5',
    primaryLight: '#e3f2fd',
    primaryDark: '#0d47a1',
    primaryBorder: '#bbd9f7',
    primarySoft: '#81b6ea',
  },
  admin: {
    primary: '#e53935',
    secondary: '#ff7043',
    primaryLight: '#ffebe9',
    primaryDark: '#b71c1c',
    primaryBorder: '#f7c5c4',
    primarySoft: '#f19492',
  },
} as const;

export const NeutralColors = {
  white: '#ffffff',
  gray: '#f5f5f5',
  surface: '#ffffff',
  background: '#f5f5f5',
  text: '#263238',
  subtext: '#78909c',
  border: '#e0e0e0',
  borderSubtle: '#eeeeee',
  overlay: 'rgba(38, 50, 56, 0.45)',
} as const;

export const SemanticColors = {
  success: '#2e7d32',
  successLight: '#e8f5e9',
  successBorder: '#c8e6c9',

  warning: '#f9a825',
  warningLight: '#fff8e1',
  warningBorder: '#ffe082',
  warningText: '#8a5a00',

  error: '#d32f2f',
  errorLight: '#ffebee',
  errorBorder: '#ffcdd2',

  info: '#0288d1',
  infoLight: '#e1f5fe',
  infoBorder: '#b3e5fc',
} as const;

export const FontSizes = {
  xs: 12,
  sm: 13,
  base: 14,
  md: 15,
  lg: 17,
  xl: 20,
  xxl: 24,
  hero: 28,
} as const;

export const LineHeights = {
  xs: 16,
  sm: 18,
  base: 21,
  md: 22,
  lg: 24,
  xl: 28,
  xxl: 32,
  hero: 34,
} as const;

export const FontWeights: Record<'regular' | 'medium' | 'semibold' | 'bold' | 'extrabold' | 'black', TextStyle['fontWeight']> = {
  regular: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
  extrabold: '800',
  black: '900',
};

export const FontFamily = {
  sans: Platform.select({
    ios: 'System',
    android: 'Roboto',
    default: 'sans-serif',
  }),
  mono: Platform.select({
    ios: 'Menlo',
    android: 'monospace',
    default: 'monospace',
  }),
} as const;

/**
 * Spacing scale matching Web tokens (--space-1 .. --space-8)
 */
export const Spacing = {
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
} as const;

/**
 * Radii matching Web UI V12 tokens (4-8px + pill)
 */
export const Radii = {
  sm: 4,
  default: 6,
  md: 8,
  lg: 12,
  full: 9999,
} as const;

export const Shadows: Record<'sm' | 'md' | 'lg', ViewStyle> = {
  sm: Platform.select<ViewStyle>({
    android: { elevation: 1 },
    default: {
      shadowColor: '#263238',
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.06,
      shadowRadius: 4,
    },
  })!,
  md: Platform.select<ViewStyle>({
    android: { elevation: 3 },
    default: {
      shadowColor: '#263238',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.08,
      shadowRadius: 12,
    },
  })!,
  lg: Platform.select<ViewStyle>({
    android: { elevation: 8 },
    default: {
      shadowColor: '#263238',
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: 0.16,
      shadowRadius: 24,
    },
  })!,
};

export interface AppTheme {
  name: BrandThemeName;
  colors: RoleColorPalette & typeof NeutralColors & typeof SemanticColors;
  fontSizes: typeof FontSizes;
  lineHeights: typeof LineHeights;
  fontWeights: typeof FontWeights;
  fontFamily: typeof FontFamily;
  spacing: typeof Spacing;
  radii: typeof Radii;
  shadows: typeof Shadows;
}

export function createTheme(name: BrandThemeName): AppTheme {
  return {
    name,
    colors: {
      ...NeutralColors,
      ...SemanticColors,
      ...RolePalettes[name],
    },
    fontSizes: FontSizes,
    lineHeights: LineHeights,
    fontWeights: FontWeights,
    fontFamily: FontFamily,
    spacing: Spacing,
    radii: Radii,
    shadows: Shadows,
  };
}

export const Themes: Record<BrandThemeName, AppTheme> = {
  customer: createTheme('customer'),
  provider: createTheme('provider'),
  admin: createTheme('admin'),
};
