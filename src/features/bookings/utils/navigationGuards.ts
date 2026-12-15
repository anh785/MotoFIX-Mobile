import type { ActiveBooking } from '@/types/booking';

/**
 * Determines whether RescueLocationScreen should redirect to an active booking.
 * Must ONLY redirect when the screen is actively focused — otherwise an unfocused
 * screen kept alive in an Expo Router Stack would kick the user off their current
 * booking detail screen whenever activeBooking changes!
 */
export function getFocusedRescueRedirectBookingId(
  isFocused: boolean,
  activeBooking: Pick<ActiveBooking, 'id'> | null | undefined,
): string | null {
  if (!isFocused || !activeBooking?.id) return null;
  return activeBooking.id;
}

/**
 * Determines whether RescueDetailsScreen should redirect back to step 1 (/customer/rescue)
 * when the draft location is missing. Guarded by isFocused so it never fires in background.
 */
export function shouldRedirectMissingRescueLocation(
  isFocused: boolean,
  checkingActive: boolean,
  activeBooking: Pick<ActiveBooking, 'id'> | null | undefined,
  hasConfirmedLocation: boolean,
): boolean {
  if (!isFocused) return false;
  return !checkingActive && !activeBooking && !hasConfirmedLocation;
}
