import { Feather } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Linking,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Header, Screen } from '@/components/layout';
import { MotoFixMap, type MapCoordinate } from '@/components/map/MotoFixMap';
import { AppText, Button, Card, LoadingScreen, useToast } from '@/components/ui';
import { useActiveBooking } from '@/features/bookings/hooks/useActiveBooking';
import { useRescueDraftStore } from '@/features/bookings/stores/rescueDraftStore';
import {
  forwardGeocode,
  reverseGeocode,
  type GeocodingResult,
} from '@/services/mapboxGeocoding';
import { useAppTheme } from '@/theme';

// Default center: Ho Chi Minh City (matches FE RescueLocationPage fallback)
const DEFAULT_CENTER: MapCoordinate = {
  latitude: 10.776889,
  longitude: 106.700806,
};

function formatCoordFallback(coord: MapCoordinate): string {
  return `${coord.latitude.toFixed(5)}, ${coord.longitude.toFixed(5)}`;
}

/**
 * Step 1 of Rescue Request Flow (/customer/rescue).
 * Mirrors MotoFIX-Frontend RescueLocationPage.tsx using native @rnmapbox/maps & expo-location.
 */
export function RescueLocationScreen() {
  const { theme } = useAppTheme();
  const { showToast } = useToast();
  const router = useRouter();

  const confirmedLocation = useRescueDraftStore((s) => s.confirmedLocation);
  const setConfirmedLocation = useRescueDraftStore((s) => s.setConfirmedLocation);

  const { data: activeBooking, isLoading: checkingActive } = useActiveBooking(true);

  const [pin, setPin] = useState<MapCoordinate>(
    confirmedLocation
      ? { latitude: confirmedLocation.latitude, longitude: confirmedLocation.longitude }
      : DEFAULT_CENTER,
  );
  const [address, setAddress] = useState<string>(confirmedLocation?.address ?? '');
  const [accuracyM, setAccuracyM] = useState<number | null>(
    confirmedLocation?.accuracyM ?? null,
  );
  const [resolvingAddress, setResolvingAddress] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState<GeocodingResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [locating, setLocating] = useState(false);
  const [gpsWarning, setGpsWarning] = useState<string | null>(null);
  const [permissionDenied, setPermissionDenied] = useState(false);

  const reverseReqIdRef = useRef(0);
  const hasAutoLocatedRef = useRef(false);

  // Redirect if customer already has an active booking
  useEffect(() => {
    if (activeBooking) {
      showToast('Bạn đang có một yêu cầu cứu hộ chưa hoàn tất.', 'info');
      router.replace(`/customer/bookings/${activeBooking.id}`);
    }
  }, [activeBooking, router, showToast]);

  const resolveAddressForCoord = useCallback(async (coord: MapCoordinate) => {
    const reqId = ++reverseReqIdRef.current;
    setResolvingAddress(true);
    try {
      const result = await reverseGeocode(coord.longitude, coord.latitude);
      if (reverseReqIdRef.current !== reqId) return;
      setAddress(result?.placeName || formatCoordFallback(coord));
    } catch {
      if (reverseReqIdRef.current !== reqId) return;
      setAddress(formatCoordFallback(coord));
    } finally {
      if (reverseReqIdRef.current === reqId) {
        setResolvingAddress(false);
      }
    }
  }, []);

  const locateCurrentPosition = useCallback(
    async (silent = false) => {
      setLocating(true);
      setGpsWarning(null);
      setPermissionDenied(false);

      try {
        const servicesEnabled = await Location.hasServicesEnabledAsync();
        if (!servicesEnabled) {
          setGpsWarning(
            'Dịch vụ vị trí (GPS) đang tắt. Bạn có thể bật GPS hoặc chạm trực tiếp lên bản đồ để chọn vị trí.',
          );
          if (!silent) {
            showToast('Vui lòng bật GPS hoặc chọn vị trí trực tiếp trên bản đồ.', 'info');
          }
          return;
        }

        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') {
          setPermissionDenied(true);
          setGpsWarning(
            'Chưa có quyền truy cập vị trí. Bạn vẫn có thể tìm kiếm địa chỉ hoặc chạm lên bản đồ để ghim vị trí.',
          );
          if (!silent) {
            showToast('Quyền vị trí bị từ chối. Hãy tìm địa chỉ hoặc ghim trên bản đồ.', 'info');
          }
          return;
        }

        const pos = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });

        const nextCoord: MapCoordinate = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        };
        const acc =
          typeof pos.coords.accuracy === 'number' && Number.isFinite(pos.coords.accuracy)
            ? Math.round(pos.coords.accuracy)
            : null;

        setPin(nextCoord);
        setAccuracyM(acc);
        if (acc != null && acc > 100) {
          setGpsWarning(
            `Độ chính xác GPS hiện tại khoảng ±${acc} m. Hãy kiểm tra hoặc kéo ghim về đúng vị trí của bạn.`,
          );
        }

        await resolveAddressForCoord(nextCoord);
      } catch {
        setGpsWarning(
          'Không thể lấy vị trí GPS lúc này. Hãy thử lại hoặc chọn vị trí thủ công trên bản đồ.',
        );
        if (!silent) {
          showToast('Không thể lấy tọa độ GPS. Hãy chọn vị trí trên bản đồ.', 'error');
        }
      } finally {
        setLocating(false);
      }
    },
    [resolveAddressForCoord, showToast],
  );

  // Auto-locate once on initial mount if no draft location yet
  useEffect(() => {
    if (hasAutoLocatedRef.current || activeBooking || checkingActive) return;
    hasAutoLocatedRef.current = true;
    if (confirmedLocation) {
      return;
    }
    const timer = setTimeout(() => {
      void locateCurrentPosition(true);
    }, 0);
    return () => clearTimeout(timer);
  }, [activeBooking, checkingActive, confirmedLocation, locateCurrentPosition]);

  // Debounced forward geocoding (350ms matching FE)
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => {
      setSearching(true);
      setSearchError(null);
      forwardGeocode(trimmed, {
        proximity: { latitude: pin.latitude, longitude: pin.longitude },
        signal: controller.signal,
      })
        .then((items) => {
          setSuggestions(items);
        })
        .catch((err) => {
          if (controller.signal.aborted) return;
          setSearchError(
            err instanceof Error ? err.message : 'Không thể tìm kiếm địa chỉ lúc này.',
          );
          setSuggestions([]);
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setSearching(false);
          }
        });
    }, 350);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery, pin.latitude, pin.longitude]);

  const handleSearchChange = (text: string) => {
    setSearchQuery(text);
    if (text.trim().length < 2) {
      setSuggestions([]);
      setSearchError(null);
      setSearching(false);
    }
  };

  const handleSelectSuggestion = (item: GeocodingResult) => {
    Keyboard.dismiss();
    setPin({ latitude: item.latitude, longitude: item.longitude });
    setAddress(item.placeName);
    setAccuracyM(null);
    setGpsWarning(null);
    setSearchQuery('');
    setSuggestions([]);
  };

  const handleMapSelect = (coord: MapCoordinate) => {
    setPin(coord);
    setAccuracyM(null);
    void resolveAddressForCoord(coord);
  };

  const handleConfirmLocation = () => {
    const finalAddress = address.trim() || formatCoordFallback(pin);
    setConfirmedLocation({
      latitude: pin.latitude,
      longitude: pin.longitude,
      address: finalAddress,
      accuracyM,
    });
    router.push('/customer/rescue/details');
  };

  if (checkingActive || activeBooking) {
    return <LoadingScreen message="Đang kiểm tra trạng thái cứu hộ..." />;
  }

  return (
    <Screen
      scroll={false}
      padded={false}
      keyboardAvoiding={false}
      header={
        <Header
          title="Xác định vị trí"
          subtitle="Bước 1 / 2"
          showBack
        />
      }
    >
      <View style={styles.root}>
        {/* Search Bar */}
        <View
          style={[
            styles.searchContainer,
            {
              backgroundColor: theme.colors.surface,
              borderBottomColor: theme.colors.border,
            },
          ]}
        >
          <View
            style={[
              styles.searchInputWrap,
              {
                backgroundColor: theme.colors.gray,
                borderColor: theme.colors.border,
                borderRadius: theme.radii.default,
              },
            ]}
          >
            <Feather name="search" size={18} color={theme.colors.subtext} />
            <TextInput
              value={searchQuery}
              onChangeText={handleSearchChange}
              placeholder="Tìm địa chỉ, tên đường, phường/quận..."
              placeholderTextColor={theme.colors.subtext}
              style={[styles.searchInput, { color: theme.colors.text }]}
              returnKeyType="search"
              accessibilityLabel="Tìm kiếm địa chỉ cứu hộ"
            />
            {searching ? (
              <ActivityIndicator size="small" color={theme.colors.primary} />
            ) : searchQuery.length > 0 ? (
              <Pressable
                onPress={() => {
                  setSearchQuery('');
                  setSuggestions([]);
                }}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Xóa từ khóa tìm kiếm"
              >
                <Feather name="x" size={18} color={theme.colors.subtext} />
              </Pressable>
            ) : null}
          </View>

          {searchError ? (
            <AppText variant="caption" tone="error" style={styles.searchFeedback}>
              {searchError}
            </AppText>
          ) : null}

          {suggestions.length > 0 ? (
            <View
              style={[
                styles.suggestionsList,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                  borderRadius: theme.radii.default,
                },
              ]}
            >
              {suggestions.map((item) => (
                <Pressable
                  key={item.id}
                  onPress={() => handleSelectSuggestion(item)}
                  style={({ pressed }) => [
                    styles.suggestionRow,
                    {
                      borderBottomColor: theme.colors.border,
                      backgroundColor: pressed ? theme.colors.gray : 'transparent',
                    },
                  ]}
                >
                  <Feather name="map-pin" size={15} color={theme.colors.primary} />
                  <AppText variant="caption" numberOfLines={2} style={styles.flex1}>
                    {item.placeName}
                  </AppText>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>

        {/* Mapbox Map */}
        <View style={styles.mapContainer}>
          <MotoFixMap
            marker={pin}
            interactiveMarker
            locating={locating}
            onSelectCoordinate={handleMapSelect}
            onLocateClick={() => {
              void locateCurrentPosition(false);
            }}
            style={styles.mapFlex}
          />
          {locating ? (
            <View
              style={[
                styles.locatingPill,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                },
              ]}
            >
              <ActivityIndicator size="small" color={theme.colors.primary} />
              <AppText variant="caption" weight={theme.fontWeights.medium}>
                Đang xác định GPS...
              </AppText>
            </View>
          ) : null}
        </View>

        {/* Bottom Confirmation Panel */}
        <Card padding="md" style={[styles.bottomSheet, { borderTopColor: theme.colors.border }]}>
          {gpsWarning ? (
            <View
              style={[
                styles.warningBox,
                {
                  backgroundColor: theme.colors.warningLight,
                  borderRadius: theme.radii.default,
                },
              ]}
            >
              <Feather name="alert-circle" size={16} color={theme.colors.warning} />
              <View style={styles.flex1}>
                <AppText variant="caption" tone="warning">
                  {gpsWarning}
                </AppText>
                {permissionDenied ? (
                  <Pressable
                    onPress={() => {
                      void Linking.openSettings();
                    }}
                    style={styles.settingsLink}
                  >
                    <AppText variant="caption" tone="primary" weight={theme.fontWeights.semibold}>
                      Mở cài đặt quyền vị trí
                    </AppText>
                  </Pressable>
                ) : null}
              </View>
            </View>
          ) : null}

          <View style={styles.addressHeader}>
            <Feather name="map-pin" size={18} color={theme.colors.primary} />
            <View style={styles.flex1}>
              <AppText variant="label" tone="subtext">
                VỊ TRÍ CỨU HỘ ĐÃ CHỌN
              </AppText>
              <AppText variant="bodyMedium" weight={theme.fontWeights.semibold} numberOfLines={2}>
                {resolvingAddress
                  ? 'Đang lấy địa chỉ...'
                  : address || formatCoordFallback(pin)}
              </AppText>
              <AppText variant="caption" tone="subtext">
                {pin.latitude.toFixed(5)}, {pin.longitude.toFixed(5)}
                {accuracyM != null ? ` · Sai số ±${accuracyM} m` : ''}
              </AppText>
            </View>
          </View>

          <AppText variant="caption" tone="subtext">
            Chạm hoặc kéo ghim màu cam trên bản đồ để chỉnh vị trí chính xác hơn.
          </AppText>

          <Button
            title="Xác nhận vị trí"
            onPress={handleConfirmLocation}
            disabled={resolvingAddress}
            fullWidth
            size="lg"
          />
        </Card>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  searchContainer: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    zIndex: 10,
  },
  searchInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    paddingHorizontal: 12,
    height: 44,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
  },
  searchFeedback: {
    marginTop: 6,
  },
  suggestionsList: {
    marginTop: 8,
    borderWidth: 1,
    maxHeight: 200,
    overflow: 'hidden',
  },
  suggestionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  mapContainer: {
    flex: 1,
    position: 'relative',
  },
  mapFlex: {
    flex: 1,
  },
  locatingPill: {
    position: 'absolute',
    top: 12,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  bottomSheet: {
    borderRadius: 0,
    borderLeftWidth: 0,
    borderRightWidth: 0,
    borderBottomWidth: 0,
    borderTopWidth: 1,
    gap: 10,
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 10,
  },
  settingsLink: {
    marginTop: 4,
  },
  addressHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  flex1: {
    flex: 1,
  },
});
