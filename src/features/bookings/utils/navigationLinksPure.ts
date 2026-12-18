import type { BookingStatus } from '@/types/booking';

export function canShowProviderDirections(status?: BookingStatus | null): boolean {
  return (
    status === 'SELECTED_PROVIDER' ||
    status === 'PROVIDER_SELECTED' ||
    status === 'PROVIDER_EN_ROUTE'
  );
}

export function isValidCoordinatePair(
  latitude: number | null | undefined,
  longitude: number | null | undefined,
): boolean {
  return (
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  );
}

export function buildMobileDirectionsCandidates(
  latitude: number,
  longitude: number,
  os: string,
): string[] {
  if (!isValidCoordinatePair(latitude, longitude)) {
    return [];
  }
  const webFallback = `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}&travelmode=driving`;
  if (os === 'ios') {
    return [`maps://?daddr=${latitude},${longitude}&dirflg=d`, webFallback];
  }
  if (os === 'android') {
    return [
      `google.navigation:q=${latitude},${longitude}`,
      `geo:${latitude},${longitude}?q=${latitude},${longitude}`,
      webFallback,
    ];
  }
  return [webFallback];
}

export interface RescueLocationSharePayload {
  title: string;
  url: string;
  message: string;
}

export function buildRescueLocationSharePayload(params: {
  address?: string | null;
  latitude: number;
  longitude: number;
}): RescueLocationSharePayload | null {
  if (!isValidCoordinatePair(params.latitude, params.longitude)) {
    return null;
  }
  const cleanAddress = (params.address ?? '').trim() || 'Vị trí cứu hộ MotoFix';
  const url = `https://www.google.com/maps/search/?api=1&query=${params.latitude},${params.longitude}`;
  return {
    title: 'Vị trí cứu hộ MotoFix',
    url,
    message: `Vị trí cứu hộ MotoFix: ${cleanAddress}\n${url}`,
  };
}
