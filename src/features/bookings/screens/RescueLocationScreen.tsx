import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Keyboard,
  Linking,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { normalizeApiError } from '@/api/errorHandler';
import { Header, Screen } from '@/components/layout';
import { MotoFixMap, type MapCoordinate } from '@/components/map/MotoFixMap';
import { AppText, Button, Card, ErrorState, LoadingScreen } from '@/components/ui';
import { useActiveBooking } from '@/features/bookings/hooks/useActiveBooking';
import { useRescueDraftStore } from '@/features/bookings/stores/rescueDraftStore';
import { getCurrentDeviceLocation } from '@/services/deviceLocation';
import {
  forwardGeocode,
  isValidCoordinate,
  MapboxGeocodingError,
  reverseGeocode,
  type GeocodingResult,
} from '@/services/mapboxGeocoding';
import { useAppTheme } from '@/theme';

function formatCoordFallback(coord: MapCoordinate): string {
  return `${coord.latitude.toFixed(5)}, ${coord.longitude.toFixed(5)}`;
}

/**
 * Step 1 of Rescue Request Flow (/customer/rescue).
 * Mirrors MotoFIX-Frontend RescueLocationPage.tsx responsive mobile layout & behavior:
 * - Intro (BƯỚC 1 / 2 · Xe đang ở đâu?)
 * - Card 1: Search input + full-width "Vị trí hiện tại" GPS button + 2-line suggestions + error alert
 * - Fixed-height bordered Mapbox MapFrame (prevents layout resize crash when dropdown opens/closes)
 * - Card 2: Green confirmedBox ("Đã xác nhận vị trí cứu hộ") + "Tiếp tục" button
 */
export function RescueLocationScreen() {
  const { theme } = useAppTheme();
  const router = useRouter();

  const savedConfirmed = useRescueDraftStore((s) => s.confirmedLocation);
  const saveConfirmedLocation = useRescueDraftStore((s) => s.setConfirmedLocation);

  const {
    data: activeBooking,
    isLoading: checkingActive,
    isError: activeError,
    error: activeErrorObj,
    refetch: refetchActive,
  } = useActiveBooking(true);

  const [query, setQuery] = useState(savedConfirmed?.address ?? '');
  const [markerCoord, setMarkerCoord] = useState<MapCoordinate | null>(
    savedConfirmed
      ? { latitude: savedConfirmed.latitude, longitude: savedConfirmed.longitude }
      : null,
  );
  const [confirmed, setConfirmed] = useState<{
    latitude: number;
    longitude: number;
    address: string;
    accuracyM?: number | null;
  } | null>(savedConfirmed);

  const [searching, setSearching] = useState(false);
  const [resolvingAddress, setResolvingAddress] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);

  const [results, setResults] = useState<GeocodingResult[]>([]);
  const [emptySearch, setEmptySearch] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [accuracyWarning, setAccuracyWarning] = useState<string | null>(null);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [failedCoordForRetry, setFailedCoordForRetry] = useState<MapCoordinate | null>(null);

  const requestSeqRef = useRef(0);
  const activeAbortRef = useRef<AbortController | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const beginRequest = useCallback(() => {
    activeAbortRef.current?.abort();
    const controller = new AbortController();
    activeAbortRef.current = controller;
    requestSeqRef.current += 1;
    return { seq: requestSeqRef.current, signal: controller.signal };
  }, []);

  useEffect(() => {
    return () => {
      activeAbortRef.current?.abort();
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  // Redirect if customer already has an active booking (mirrors FE RescueLocationPage)
  useEffect(() => {
    if (!activeBooking) return;
    const target =
      activeBooking.status === 'SEARCHING'
        ? `/customer/bookings/${activeBooking.id}`
        : '/customer/bookings';
    router.replace(target as '/customer/bookings');
  }, [activeBooking, router]);

  const runForwardSearch = useCallback(
    async (searchText: string, proximityCoord: MapCoordinate | null) => {
      const trimmed = searchText.trim();
      if (trimmed.length < 2) {
        setResults([]);
        setEmptySearch(false);
        setSearching(false);
        return;
      }

      const { seq, signal } = beginRequest();
      setSearching(true);
      setLocationError(null);
      setEmptySearch(false);

      try {
        const found = await forwardGeocode(trimmed, {
          signal,
          proximity: proximityCoord,
        });
        if (seq !== requestSeqRef.current) return;
        setResults(found);
        setEmptySearch(found.length === 0);
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        if (seq !== requestSeqRef.current) return;
        setResults([]);
        setEmptySearch(false);
        setLocationError(
          err instanceof MapboxGeocodingError
            ? err.message
            : 'Không thể tìm kiếm địa chỉ lúc này. Vui lòng thử lại.',
        );
      } finally {
        if (seq === requestSeqRef.current) {
          setSearching(false);
        }
      }
    },
    [beginRequest],
  );

  const handleQueryChange = (nextValue: string) => {
    setQuery(nextValue);
    // Clear prior confirmation whenever user edits address text so address and coordinates cannot drift.
    setConfirmed(null);
    saveConfirmedLocation(null);
    setLocationError(null);
    setAccuracyWarning(null);
    setPermissionDenied(false);
    setFailedCoordForRetry(null);
    setEmptySearch(false);

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    if (nextValue.trim().length < 2) {
      activeAbortRef.current?.abort();
      requestSeqRef.current += 1;
      setSearching(false);
      setResults([]);
      return;
    }

    const currentProximity = markerCoord;
    debounceTimerRef.current = setTimeout(() => {
      void runForwardSearch(nextValue, currentProximity);
    }, 350);
  };

  const handleSelectResult = (item: GeocodingResult) => {
    Keyboard.dismiss();
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    activeAbortRef.current?.abort();
    requestSeqRef.current += 1;
    setSearching(false);
    setResolvingAddress(false);

    const nextConfirmed = {
      address: item.address,
      latitude: Number(item.latitude.toFixed(6)),
      longitude: Number(item.longitude.toFixed(6)),
      accuracyM: null,
    };
    setQuery(item.address);
    setMarkerCoord({ latitude: nextConfirmed.latitude, longitude: nextConfirmed.longitude });
    setConfirmed(nextConfirmed);
    saveConfirmedLocation(nextConfirmed);
    setResults([]);
    setEmptySearch(false);
    setLocationError(null);
    setAccuracyWarning(null);
    setPermissionDenied(false);
    setFailedCoordForRetry(null);
  };

  const resolveCoordinateAddress = useCallback(
    async (coord: MapCoordinate, accuracyM: number | null = null) => {
      if (!isValidCoordinate(coord.latitude, coord.longitude)) {
        setLocationError('Tọa độ vị trí không hợp lệ.');
        return;
      }

      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }

      const { seq, signal } = beginRequest();
      setConfirmed(null);
      saveConfirmedLocation(null);
      setMarkerCoord(coord);
      setResults([]);
      setEmptySearch(false);
      setLocationError(null);
      setFailedCoordForRetry(null);
      setResolvingAddress(true);

      try {
        // NOTE: reverseGeocode expects (latitude, longitude) — fixed from swapped args bug in Phase 03!
        const resolved = await reverseGeocode(coord.latitude, coord.longitude, { signal });
        if (seq !== requestSeqRef.current) return;

        const finalAddress = resolved?.address || formatCoordFallback(coord);
        const nextConfirmed = {
          address: finalAddress,
          latitude: coord.latitude,
          longitude: coord.longitude,
          accuracyM,
        };
        setQuery(finalAddress);
        setConfirmed(nextConfirmed);
        saveConfirmedLocation(nextConfirmed);
        if (!resolved) {
          setLocationError(
            'Đã lấy tọa độ nhưng chưa tra cứu được tên đường. Bạn vẫn có thể tiếp tục với tọa độ này hoặc thử lại.',
          );
          setFailedCoordForRetry(coord);
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        if (seq !== requestSeqRef.current) return;
        setFailedCoordForRetry(coord);
        setLocationError(
          err instanceof MapboxGeocodingError
            ? err.message
            : 'Đã lấy được tọa độ nhưng không thể tra cứu địa chỉ. Vui lòng thử lại hoặc chọn điểm khác.',
        );
      } finally {
        if (seq === requestSeqRef.current) {
          setResolvingAddress(false);
        }
      }
    },
    [beginRequest, saveConfirmedLocation],
  );

  const handleUseGps = useCallback(async () => {
    Keyboard.dismiss();
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    activeAbortRef.current?.abort();
    const gpsSeq = ++requestSeqRef.current;

    setConfirmed(null);
    saveConfirmedLocation(null);
    setResults([]);
    setEmptySearch(false);
    setLocationError(null);
    setAccuracyWarning(null);
    setPermissionDenied(false);
    setFailedCoordForRetry(null);
    setGpsLoading(true);

    try {
      const gpsResult = await getCurrentDeviceLocation();
      if (gpsSeq !== requestSeqRef.current) return;

      if (!gpsResult.ok) {
        if (gpsResult.code === 'PERMISSION_DENIED') {
          setPermissionDenied(true);
        }
        setLocationError(gpsResult.message);
        return;
      }

      if (gpsResult.accuracyM != null && gpsResult.accuracyM > 100) {
        setAccuracyWarning(
          `Độ chính xác GPS hiện tại khoảng ±${gpsResult.accuracyM} m. Bạn có thể kéo ghim trên bản đồ để chỉnh lại nếu cần.`,
        );
      }

      await resolveCoordinateAddress(
        { latitude: gpsResult.latitude, longitude: gpsResult.longitude },
        gpsResult.accuracyM,
      );
    } finally {
      if (gpsSeq === requestSeqRef.current) {
        setGpsLoading(false);
      }
    }
  }, [resolveCoordinateAddress, saveConfirmedLocation]);

  const handleContinue = () => {
    if (!confirmed || !isValidCoordinate(confirmed.latitude, confirmed.longitude)) return;
    saveConfirmedLocation(confirmed);
    router.push('/customer/rescue/details');
  };

  const flowHeader = (
    <Header
      title="Chọn vị trí"
      subtitle="MotoFix · Khách hàng"
      showBack
      onBack={() => router.replace('/customer')}
      rightSlot={
        <Image
          source={require('../../../../assets/images/logo-mark.png')}
          style={styles.headerBrandMark}
          resizeMode="contain"
          accessibilityLabel="MotoFix"
        />
      }
    />
  );

  if (checkingActive) {
    return <LoadingScreen message="Đang kiểm tra đơn cứu hộ hiện tại..." />;
  }

  if (activeError) {
    return (
      <Screen header={flowHeader}>
        <Card padding="md">
          <ErrorState
            title="Không thể kiểm tra đơn cứu hộ hiện tại"
            description={normalizeApiError(activeErrorObj).message}
            onRetry={() => {
              void refetchActive();
            }}
          />
        </Card>
      </Screen>
    );
  }

  if (activeBooking) {
    return <LoadingScreen message="Đang mở đơn cứu hộ hiện tại..." />;
  }

  return (
    <Screen scroll padded keyboardAvoiding header={flowHeader}>
      <View style={styles.wrap}>
        {/* Intro Block (matches FE RescueLocationPage) */}
        <View style={styles.intro}>
          <AppText
            variant="caption"
            weight={theme.fontWeights.extrabold}
            style={[styles.eyebrow, { color: theme.colors.primaryDark }]}
          >
            BƯỚC 1 / 2
          </AppText>
          <AppText variant="h2" weight={theme.fontWeights.extrabold} style={styles.title}>
            Xe đang ở đâu?
          </AppText>
          <AppText variant="body" tone="subtext">
            Lấy vị trí GPS, tìm kiếm địa chỉ hoặc chạm lên bản đồ để xác nhận điểm cứu hộ.
          </AppText>
        </View>

        {/* Card 1: Search & GPS */}
        <Card padding="sm" style={styles.cardBlock}>
          <View
            style={[
              styles.inputBox,
              {
                backgroundColor: theme.colors.white,
                borderColor: theme.colors.border,
                borderRadius: theme.radii.default,
              },
            ]}
          >
            <Feather name="search" size={17} color={theme.colors.subtext} />
            <TextInput
              value={query}
              onChangeText={handleQueryChange}
              placeholder="Nhập tên đường, số nhà, phường/xã..."
              placeholderTextColor={theme.colors.subtext}
              style={[styles.addressInput, { color: theme.colors.text }]}
              maxLength={300}
              autoCorrect={false}
              returnKeyType="search"
              accessibilityLabel="Địa điểm cứu hộ"
            />
            {searching ? (
              <ActivityIndicator size="small" color={theme.colors.primary} />
            ) : query.length > 0 ? (
              <Pressable
                onPress={() => handleQueryChange('')}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Xóa địa chỉ"
              >
                <Feather name="x" size={17} color={theme.colors.subtext} />
              </Pressable>
            ) : null}
          </View>

          <Button
            title="Vị trí hiện tại"
            variant="secondary"
            size="md"
            fullWidth
            loading={gpsLoading}
            leftIcon={<Feather name="crosshair" size={16} color={theme.colors.primaryDark} />}
            onPress={() => {
              void handleUseGps();
            }}
          />

          {(searching || resolvingAddress) && (
            <AppText variant="caption" tone="subtext">
              {resolvingAddress
                ? 'Đang xác nhận địa chỉ từ tọa độ đã chọn...'
                : 'Đang tìm kiếm địa chỉ...'}
            </AppText>
          )}

          {results.length > 0 ? (
            <View
              style={[
                styles.resultList,
                {
                  borderColor: theme.colors.border,
                  borderRadius: theme.radii.default,
                  backgroundColor: theme.colors.white,
                },
              ]}
            >
              {results.map((item, idx) => (
                <Pressable
                  key={item.id}
                  onPress={() => handleSelectResult(item)}
                  accessibilityRole="button"
                  accessibilityLabel={item.address}
                  style={({ pressed }) => [
                    styles.resultItem,
                    idx < results.length - 1 && {
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: theme.colors.borderSubtle,
                    },
                    pressed && { backgroundColor: theme.colors.primaryLight },
                  ]}
                >
                  <Feather
                    name="map-pin"
                    size={16}
                    color={theme.colors.primary}
                    style={styles.resultIcon}
                  />
                  <View style={styles.resultCopy}>
                    <AppText
                      variant="body"
                      weight={theme.fontWeights.bold}
                      style={styles.resultPrimary}
                      numberOfLines={1}
                    >
                      {item.placeName}
                    </AppText>
                    <AppText variant="caption" tone="subtext" numberOfLines={2}>
                      {item.context || item.address}
                    </AppText>
                  </View>
                </Pressable>
              ))}
            </View>
          ) : null}

          {emptySearch && !searching ? (
            <View
              style={[
                styles.emptyNotice,
                {
                  backgroundColor: theme.colors.gray,
                  borderRadius: theme.radii.default,
                },
              ]}
            >
              <AppText variant="caption" tone="subtext">
                Không tìm thấy địa chỉ phù hợp. Vui lòng thử từ khóa cụ thể hơn hoặc chạm lên bản
                đồ.
              </AppText>
            </View>
          ) : null}

          {accuracyWarning ? (
            <View
              style={[
                styles.warningAlert,
                {
                  backgroundColor: theme.colors.warningLight,
                  borderColor: theme.colors.warningBorder,
                  borderRadius: theme.radii.default,
                },
              ]}
            >
              <Feather
                name="alert-triangle"
                size={16}
                color={theme.colors.warningText}
                style={styles.alertIcon}
              />
              <AppText variant="caption" style={[styles.flex1, { color: theme.colors.warningText }]}>
                {accuracyWarning}
              </AppText>
            </View>
          ) : null}

          {locationError ? (
            <View
              style={[
                styles.errorAlert,
                {
                  backgroundColor: theme.colors.errorLight,
                  borderColor: theme.colors.errorBorder,
                  borderRadius: theme.radii.default,
                },
              ]}
            >
              <Feather
                name="alert-circle"
                size={16}
                color={theme.colors.error}
                style={styles.alertIcon}
              />
              <View style={styles.flex1}>
                <AppText variant="caption" tone="error" weight={theme.fontWeights.medium}>
                  {locationError}
                </AppText>
                {permissionDenied ? (
                  <Pressable
                    onPress={() => {
                      void Linking.openSettings();
                    }}
                    style={styles.inlineLink}
                  >
                    <AppText variant="caption" tone="primary" weight={theme.fontWeights.bold}>
                      Mở cài đặt quyền vị trí
                    </AppText>
                  </Pressable>
                ) : failedCoordForRetry ? (
                  <Pressable
                    onPress={() => {
                      void resolveCoordinateAddress(failedCoordForRetry);
                    }}
                    style={styles.inlineLink}
                  >
                    <AppText variant="caption" tone="primary" weight={theme.fontWeights.bold}>
                      Thử tra cứu địa chỉ lại
                    </AppText>
                  </Pressable>
                ) : null}
              </View>
            </View>
          ) : null}
        </Card>

        {/* Map Frame (fixed height matches FE mapFrame & avoids SurfaceView resize crash) */}
        <View
          style={[
            styles.mapFrame,
            {
              borderColor: theme.colors.border,
              borderRadius: theme.radii.default,
              backgroundColor: theme.colors.white,
            },
          ]}
        >
          <MotoFixMap
            marker={markerCoord}
            interactiveMarker
            locating={gpsLoading}
            onLocateClick={() => {
              void handleUseGps();
            }}
            onSelectCoordinate={(coord) => {
              void resolveCoordinateAddress(coord, null);
            }}
            style={styles.mapInner}
          />
        </View>

        {/* Card 2: Confirmation + Continue */}
        <Card padding="sm" style={styles.cardBlock}>
          {confirmed ? (
            <View
              style={[
                styles.confirmedBox,
                {
                  backgroundColor: theme.colors.successLight,
                  borderColor: theme.colors.successBorder,
                  borderRadius: theme.radii.default,
                },
              ]}
            >
              <Feather
                name="check-circle"
                size={18}
                color={theme.colors.success}
                style={styles.confirmedIcon}
              />
              <View style={styles.confirmedCopy}>
                <AppText variant="caption" tone="success" weight={theme.fontWeights.bold}>
                  Đã xác nhận vị trí cứu hộ
                </AppText>
                <AppText variant="body" weight={theme.fontWeights.semibold}>
                  {confirmed.address}
                </AppText>
                <AppText variant="caption" tone="subtext">
                  Tọa độ: {confirmed.latitude.toFixed(5)}, {confirmed.longitude.toFixed(5)}
                  {confirmed.accuracyM != null ? ` · Sai số ±${confirmed.accuracyM} m` : ''}
                </AppText>
              </View>
            </View>
          ) : (
            <AppText variant="caption" tone="subtext">
              Vui lòng chọn một địa chỉ từ danh sách tìm kiếm, dùng GPS hoặc ghim trên bản đồ để
              xác nhận điểm cứu hộ.
            </AppText>
          )}

          <Button
            title="Tiếp tục"
            size="lg"
            fullWidth
            disabled={!confirmed || resolvingAddress || gpsLoading}
            rightIcon={<Feather name="arrow-right" size={17} color={theme.colors.white} />}
            onPress={handleContinue}
          />
        </Card>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerBrandMark: {
    width: 32,
    height: 32,
  },
  wrap: {
    gap: 14,
    paddingBottom: 20,
  },
  intro: {
    gap: 4,
    paddingVertical: 2,
  },
  eyebrow: {
    letterSpacing: 1,
    fontSize: 11.5,
  },
  title: {
    fontSize: 21,
  },
  cardBlock: {
    gap: 12,
  },
  inputBox: {
    height: 44,
    borderWidth: 1,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  addressInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
  },
  resultList: {
    borderWidth: 1,
    overflow: 'hidden',
  },
  resultItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  resultIcon: {
    marginTop: 2,
  },
  resultCopy: {
    flex: 1,
    gap: 2,
  },
  resultPrimary: {
    fontSize: 13.5,
  },
  emptyNotice: {
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  warningAlert: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
  },
  errorAlert: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
  },
  alertIcon: {
    marginTop: 2,
  },
  inlineLink: {
    marginTop: 4,
  },
  mapFrame: {
    height: 300,
    borderWidth: 1,
    overflow: 'hidden',
  },
  mapInner: {
    flex: 1,
    height: '100%',
  },
  confirmedBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
  },
  confirmedIcon: {
    marginTop: 2,
  },
  confirmedCopy: {
    flex: 1,
    gap: 2,
  },
  flex1: {
    flex: 1,
  },
});
