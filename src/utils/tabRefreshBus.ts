import { useEffect, useRef } from 'react';

export const DOUBLE_TAP_WINDOW_MS = 450;

export function createDoubleTapDetector(windowMs = DOUBLE_TAP_WINDOW_MS) {
  let lastTapKey: string | null = null;
  let lastTapAt = 0;

  return {
    recordTap(tabKey: string, nowMs = Date.now()): boolean {
      if (lastTapKey === tabKey && nowMs - lastTapAt <= windowMs) {
        lastTapKey = null;
        lastTapAt = 0;
        return true;
      }
      lastTapKey = tabKey;
      lastTapAt = nowMs;
      return false;
    },
    reset() {
      lastTapKey = null;
      lastTapAt = 0;
    },
  };
}

const sharedDetector = createDoubleTapDetector(DOUBLE_TAP_WINDOW_MS);

export function recordActiveTabTap(tabKey: string, nowMs = Date.now()): boolean {
  return sharedDetector.recordTap(tabKey, nowMs);
}

type Listener = () => void;
const listenersByKey = new Map<string, Set<Listener>>();

export function subscribeTabRefresh(tabKey: string, listener: Listener): () => void {
  let set = listenersByKey.get(tabKey);
  if (!set) {
    set = new Set();
    listenersByKey.set(tabKey, set);
  }
  set.add(listener);
  return () => {
    const current = listenersByKey.get(tabKey);
    if (!current) return;
    current.delete(listener);
    if (current.size === 0) {
      listenersByKey.delete(tabKey);
    }
  };
}

export function emitTabRefresh(tabKey: string): void {
  const set = listenersByKey.get(tabKey);
  if (!set) return;
  for (const listener of Array.from(set)) {
    listener();
  }
}

export function useTabDoubleTapRefresh(tabKey: string | null, onRefresh: () => void): void {
  const callbackRef = useRef(onRefresh);
  useEffect(() => {
    callbackRef.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    if (!tabKey) return;
    return subscribeTabRefresh(tabKey, () => {
      callbackRef.current();
    });
  }, [tabKey]);
}
