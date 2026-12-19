import { create } from 'zustand';

interface NetworkState {
  isOffline: boolean;
  wasOffline: boolean;
  lastChangedAtMs: number | null;
  setOnline: (online: boolean) => void;
  resetNetworkState: () => void;
}

export const useNetworkStore = create<NetworkState>((set) => ({
  isOffline: false,
  wasOffline: false,
  lastChangedAtMs: null,
  setOnline: (online) =>
    set((state) => {
      const nextOffline = !online;
      if (state.isOffline === nextOffline) {
        return state;
      }
      return {
        isOffline: nextOffline,
        wasOffline: state.isOffline && !nextOffline,
        lastChangedAtMs: Date.now(),
      };
    }),
  resetNetworkState: () =>
    set({
      isOffline: false,
      wasOffline: false,
      lastChangedAtMs: null,
    }),
}));
