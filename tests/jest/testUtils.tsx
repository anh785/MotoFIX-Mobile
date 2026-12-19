import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, type RenderOptions } from '@testing-library/react-native';
import type { ReactElement, ReactNode } from 'react';
import { ToastProvider } from '@/components/ui';
import { MotoFixThemeProvider } from '@/theme';

export function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });
}

export async function renderWithProviders(
  ui: ReactElement,
  options?: Omit<RenderOptions, 'wrapper'> & { theme?: 'customer' | 'provider' | 'admin' },
) {
  const queryClient = createTestQueryClient();
  const { theme: initialTheme = 'customer', ...renderOptions } = options ?? {};

  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <MotoFixThemeProvider initialTheme={initialTheme}>
          <ToastProvider>{children}</ToastProvider>
        </MotoFixThemeProvider>
      </QueryClientProvider>
    );
  }

  const result = await render(ui, { wrapper: Wrapper, ...renderOptions });

  return {
    queryClient,
    ...result,
  };
}
