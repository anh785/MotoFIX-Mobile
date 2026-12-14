import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { Themes, type AppTheme, type BrandThemeName } from './tokens';

interface ThemeContextValue {
  theme: AppTheme;
  themeName: BrandThemeName;
  setThemeName: (name: BrandThemeName) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: Themes.customer,
  themeName: 'customer',
  setThemeName: () => {},
});

export interface MotoFixThemeProviderProps {
  initialTheme?: BrandThemeName;
  forcedTheme?: BrandThemeName;
  children: ReactNode;
}

export function MotoFixThemeProvider({
  initialTheme = 'customer',
  forcedTheme,
  children,
}: MotoFixThemeProviderProps) {
  const [internalTheme, setInternalTheme] = useState<BrandThemeName>(initialTheme);
  const activeName = forcedTheme ?? internalTheme;

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme: Themes[activeName],
      themeName: activeName,
      setThemeName: setInternalTheme,
    }),
    [activeName],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useAppTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
