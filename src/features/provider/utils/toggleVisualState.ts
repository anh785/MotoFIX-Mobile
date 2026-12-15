export type ProviderToggleVisualPhase = 'OFF' | 'TURNING_ON' | 'ON' | 'TURNING_OFF';
export type ProviderToggleTrackTone = 'off' | 'pending_green' | 'active_green';

export interface ProviderToggleVisualState {
  phase: ProviderToggleVisualPhase;
  thumbOnRight: boolean;
  trackTone: ProviderToggleTrackTone;
}

/**
 * Resolves the 4 visual states of the Provider availability toggle:
 * - Turning ON: jumps right immediately with soft/translucent green until GPS + API succeed.
 * - Turning OFF: stays on right with soft/translucent green until off succeeds, then slides left & dims.
 * - ON: bright solid green on right.
 * - OFF: muted gray on left.
 */
export function resolveProviderToggleVisualState(
  isOnline: boolean,
  pendingTarget: boolean | null,
): ProviderToggleVisualState {
  if (pendingTarget === true) {
    return {
      phase: 'TURNING_ON',
      thumbOnRight: true,
      trackTone: 'pending_green',
    };
  }
  if (pendingTarget === false) {
    return {
      phase: 'TURNING_OFF',
      thumbOnRight: true,
      trackTone: 'pending_green',
    };
  }
  if (isOnline) {
    return {
      phase: 'ON',
      thumbOnRight: true,
      trackTone: 'active_green',
    };
  }
  return {
    phase: 'OFF',
    thumbOnRight: false,
    trackTone: 'off',
  };
}
