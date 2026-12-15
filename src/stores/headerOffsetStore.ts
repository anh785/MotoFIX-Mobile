import { create } from 'zustand';

interface HeaderOffsetState {
  heights: Record<string, number>;
  registerHeader: (id: string, height: number) => void;
  unregisterHeader: (id: string) => void;
  resetHeaders: () => void;
}

export const useHeaderOffsetStore = create<HeaderOffsetState>((set) => ({
  heights: {},
  registerHeader: (id, height) =>
    set((state) => {
      const rounded = Math.max(0, Math.round(height));
      if (state.heights[id] === rounded) return state;
      return {
        heights: {
          ...state.heights,
          [id]: rounded,
        },
      };
    }),
  unregisterHeader: (id) =>
    set((state) => {
      if (!(id in state.heights)) return state;
      const next = { ...state.heights };
      delete next[id];
      return { heights: next };
    }),
  resetHeaders: () => set({ heights: {} }),
}));

export function getActiveHeaderHeight(heights: Record<string, number>): number {
  const values = Object.values(heights);
  if (values.length === 0) return 0;
  return Math.max(...values);
}

export function useActiveHeaderHeight(): number {
  return useHeaderOffsetStore((s) => getActiveHeaderHeight(s.heights));
}
