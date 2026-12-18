import { Linking, Platform, Share } from 'react-native';
import {
  buildMobileDirectionsCandidates,
  buildRescueLocationSharePayload,
  canShowProviderDirections,
  isValidCoordinatePair,
  type RescueLocationSharePayload,
} from './navigationLinksPure';

export {
  buildMobileDirectionsCandidates,
  buildRescueLocationSharePayload,
  canShowProviderDirections,
  isValidCoordinatePair,
  type RescueLocationSharePayload,
};

export async function openExternalDirections(
  latitude: number | null | undefined,
  longitude: number | null | undefined,
): Promise<boolean> {
  if (!isValidCoordinatePair(latitude, longitude)) {
    return false;
  }
  const candidates = buildMobileDirectionsCandidates(
    latitude as number,
    longitude as number,
    Platform.OS,
  );
  for (const url of candidates) {
    try {
      await Linking.openURL(url);
      return true;
    } catch {
      // Try next native/browser fallback URL
    }
  }
  return false;
}

export async function shareRescueLocation(params: {
  address?: string | null;
  latitude: number;
  longitude: number;
}): Promise<'shared' | 'dismissed' | 'error'> {
  const payload = buildRescueLocationSharePayload(params);
  if (!payload) return 'error';
  try {
    const result = await Share.share({
      title: payload.title,
      message: payload.message,
    });
    if (result.action === Share.dismissedAction) {
      return 'dismissed';
    }
    return 'shared';
  } catch {
    return 'error';
  }
}
