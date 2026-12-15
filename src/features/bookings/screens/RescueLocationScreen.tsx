import { Feather } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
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
import { AppText, Button, Card, ErrorState, Skeleton } from '@/components/ui';
import { useActiveBooking } from '@/features/bookings/hooks/useActiveBooking';
import { useRescueDraftStore } from '@/features/bookings/stores/rescueDraftStore';
import { getFocusedRescueRedirectBookingId } from '@/features/bookings/utils/navigationGuards';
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
 * - Decoupled GPS acquisition (gpsRunIdRef) from reverse geocoding (latestIntentRef)
 *   so gpsLoading stops immediately once device coordinates arrive.
 * - Reverse geocoding runs non-blocking in background; coordinates remain selectable & confirmable.
 */
export function RescueLocationScreen() {
  const { theme } = useAppTheme();
  const router = useRouter();
  const [isFocused, setIsFocused] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);
      return () => setIsFocused(false);
    }, []),
  );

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
  const [addressLookupNote, setAddressLookupNote] = useState<string | null>(null);
  const [accuracyWarning, setAccuracyWarning] = useState<string | null>(null);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [failedCoordForRetry, setFailedCoordForRetry] = useState<MapCoordinate | null>(null);

  const isMountedRef = useRef(true);
  const latestIntentRef = useRef(0);
  const gpsRunIdRef = useRef(0);
  const gpsAbortRef = useRef<AbortController | null>(null);
  const geocodeAbortRef = useRef<AbortController | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelPendingGeocode = useCallback(() => {
    geocodeAbortRef.current?.abort();
    geocodeAbortRef.current = null;
  }, []);

  const cancelPendingGps = useCallback(() => {
    gpsRunIdRef.current += 1;
    gpsAbortRef.current?.abort();
    gpsAbortRef.current = null;
    setGpsLoading(false);
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      latestIntentRef.current += 1;
      gpsAbortRef.current?.abort();
      geocodeAbortRef.current?.abort();
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  // Redirect ONLY when this screen is focused and customer already has an active booking.
  // Never kick user back to /customer/bookings when RescueLocationScreen sits in background stack.
  useEffect(() => {
    const targetBookingId = getFocusedRescueRedirectBookingId(isFocused, activeBooking);
    if (!targetBookingId) return;
    router.replace({
      pathname: '/customer/bookings/[bookingId]',
      params: { bookingId: targetBookingId },
    });
  }, [isFocused, activeBooking, router]);

  const runForwardSearch = useCallback(
    async (searchText: string, proximityCoord: MapCoordinate | null, intentId: number) => {
      const trimmed = searchText.trim();
      if (trimmed.length < 2) {
        setResults([]);
        setEmptySearch(false);
        setSearching(false);
        return;
      }

      cancelPendingGeocode();
      const controller = new AbortController();
      geocodeAbortRef.current = controller;

      setSearching(true);
      setLocationError(null);
      setEmptySearch(false);

      try {
        const found = await forwardGeocode(trimmed, {
          signal: controller.signal,
          proximity: proximityCoord,
          timeoutMs: 8_000,
        });
        if (!isMountedRef.current || intentId !== latestIntentRef.current) return;
        setResults(found);
        setEmptySearch(found.length === 0);
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        if (!isMountedRef.current || intentId !== latestIntentRef.current) return;
        setResults([]);
        setEmptySearch(false);
        setLocationError(
          err instanceof MapboxGeocodingError
            ? err.message
            : 'Không thể tìm kiếm địa chỉ lúc này. Vui lòng thử lại.',
        );
      } finally {
        if (isMountedRef.current && intentId === latestIntentRef.current) {
          setSearching(false);
        }
      }
    },
    [cancelPendingGeocode],
  );

  const handleQueryChange = (nextValue: string) => {
    const intentId = ++latestIntentRef.current;
    cancelPendingGps();
    cancelPendingGeocode();

    setQuery(nextValue);
    // Clear prior confirmation whenever user edits address text so address and coordinates cannot drift.
    setConfirmed(null);
    saveConfirmedLocation(null);
    setLocationError(null);
    setAddressLookupNote(null);
    setAccuracyWarning(null);
    setPermissionDenied(false);
    setFailedCoordForRetry(null);
    setEmptySearch(false);

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    if (nextValue.trim().length < 2) {
      setSearching(false);
      setResults([]);
      return;
    }

    const currentProximity = markerCoord;
    debounceTimerRef.current = setTimeout(() => {
      void runForwardSearch(nextValue, currentProximity, intentId);
    }, 350);
  };

  const handleSelectResult = (item: GeocodingResult) => {
    Keyboard.dismiss();
    latestIntentRef.current += 1;
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    cancelPendingGps();
    cancelPendingGeocode();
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
    setAddressLookupNote(null);
    setAccuracyWarning(null);
    setPermissionDenied(false);
    setFailedCoordForRetry(null);
  };

  /**
   * Resolves human-readable address in background without blocking GPS loading or Tiếp tục CTA.
   */
  const resolveCoordinateAddress = useCallback(
    async (
      coord: MapCoordinate,
      accuracyM: number | null = null,
      existingIntentId?: number,
    ) => {
      if (!isValidCoordinate(coord.latitude, coord.longitude)) {
        setLocationError('Tọa độ vị trí không hợp lệ.');
        return;
      }

      const isUserMapPick = existingIntentId === undefined;
      const intentId = isUserMapPick ? ++latestIntentRef.current : existingIntentId;

      if (isUserMapPick) {
        if (debounceTimerRef.current) {
          clearTimeout(debounceTimerRef.current);
        }
        cancelPendingGps();
        setAccuracyWarning(null);
        setPermissionDenied(false);
        setLocationError(null);
      }

      cancelPendingGeocode();
      const controller = new AbortController();
      geocodeAbortRef.current = controller;

      const fallbackAddress = formatCoordFallback(coord);
      const immediateConfirmed = {
        address: fallbackAddress,
        latitude: coord.latitude,
        longitude: coord.longitude,
        accuracyM,
      };

      setMarkerCoord(coord);
      setConfirmed(immediateConfirmed);
      saveConfirmedLocation(immediateConfirmed);
      setResults([]);
      setEmptySearch(false);
      setAddressLookupNote(null);
      setFailedCoordForRetry(null);
      setResolvingAddress(true);

      try {
        const resolved = await reverseGeocode(coord.latitude, coord.longitude, {
          signal: controller.signal,
          timeoutMs: 6_000,
        });
        if (!isMountedRef.current || intentId !== latestIntentRef.current) return;

        if (resolved?.address) {
          const resolvedConfirmed = {
            address: resolved.address,
            latitude: coord.latitude,
            longitude: coord.longitude,
            accuracyM,
          };
          setQuery(resolved.address);
          setConfirmed(resolvedConfirmed);
          saveConfirmedLocation(resolvedConfirmed);
          setFailedCoordForRetry(null);
          setAddressLookupNote(null);
        } else {
          setQuery(fallbackAddress);
          setFailedCoordForRetry(coord);
          setAddressLookupNote(
            'Chưa tra cứu được tên đường tại điểm này. Bạn vẫn có thể tiếp tục với tọa độ đã chọn.',
          );
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        if (!isMountedRef.current || intentId !== latestIntentRef.current) return;
        setQuery(fallbackAddress);
        setFailedCoordForRetry(coord);
        setAddressLookupNote(
          err instanceof MapboxGeocodingError
            ? err.message
            : 'Chưa tra cứu được tên đường. Bạn vẫn có thể tiếp tục bằng tọa độ này.',
        );
      } finally {
        if (isMountedRef.current && intentId === latestIntentRef.current) {
          setResolvingAddress(false);
        }
      }
    },
    [cancelPendingGeocode, cancelPendingGps, saveConfirmedLocation],
  );

  const handleUseGps = useCallback(async () => {
    Keyboard.dismiss();
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    cancelPendingGeocode();
    gpsAbortRef.current?.abort();

    const intentId = ++latestIntentRef.current;
    const gpsRunId = ++gpsRunIdRef.current;
    const gpsController = new AbortController();
    gpsAbortRef.current = gpsController;

    setConfirmed(null);
    saveConfirmedLocation(null);
    setResults([]);
    setEmptySearch(false);
    setLocationError(null);
    setAddressLookupNote(null);
    setAccuracyWarning(null);
    setPermissionDenied(false);
    setFailedCoordForRetry(null);
    setResolvingAddress(false);
    setGpsLoading(true);

    let gpsResult;
    try {
      gpsResult = await getCurrentDeviceLocation({ signal: gpsController.signal });
    } finally {
      if (isMountedRef.current && gpsRunId === gpsRunIdRef.current) {
        setGpsLoading(false);
      }
    }

    if (!isMountedRef.current || intentId !== latestIntentRef.current) {
      return;
    }

    if (!gpsResult.ok) {
      if (gpsResult.code === 'CANCELLED') return;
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

    // Fire reverse geocoding non-blocking while coordinates & marker are already confirmed
    void resolveCoordinateAddress(
      { latitude: gpsResult.latitude, longitude: gpsResult.longitude },
      gpsResult.accuracyM,
      intentId,
    );
  }, [cancelPendingGeocode, resolveCoordinateAddress, saveConfirmedLocation]);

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

  if (checkingActive || activeBooking) {
    return (
      <Screen header={flowHeader}>
        <Card padding="md" style={{ gap: 12 }}>
          <Skeleton width="35%" height={14} />
          <Skeleton width="65%" height={24} />
          <Skeleton width="100%" height={240} />
          <Skeleton width="100%" height={44} />
        </Card>
      </Screen>
    );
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



  return (
    <Screen scroll padded keyboardAvoiding header={flowHeader}>
      <View style={styles.wrap}>
        {/* Intro Block */}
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

          {searching ? (
            <AppText variant="caption" tone="subtext">
              Đang tìm kiếm địa chỉ...
            </AppText>
          ) : null}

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
                ) : null}
              </View>
            </View>
          ) : null}
        </Card>

        {/* Map Frame (fixed height 280px works cleanly on 360x800, 390x844, 412x915) */}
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
                {resolvingAddress ? (
                  <View style={styles.resolvingRow}>
                    <ActivityIndicator size="small" color={theme.colors.success} />
                    <AppText variant="caption" tone="subtext">
                      Đang tra cứu tên đường...
                    </AppText>
                  </View>
                ) : null}
                <AppText variant="caption" tone="subtext">
                  Tọa độ: {confirmed.latitude.toFixed(5)}, {confirmed.longitude.toFixed(5)}
                  {confirmed.accuracyM != null ? ` · Sai số ±${confirmed.accuracyM} m` : ''}
                </AppText>
                {addressLookupNote && !resolvingAddress ? (
                  <View style={styles.lookupNoteWrap}>
                    <AppText variant="caption" tone="subtext">
                      {addressLookupNote}
                    </AppText>
                    {failedCoordForRetry ? (
                      <Pressable
                        onPress={() => {
                          void resolveCoordinateAddress(
                            failedCoordForRetry,
                            confirmed.accuracyM ?? null,
                          );
                        }}
                      >
                        <AppText variant="caption" tone="primary" weight={theme.fontWeights.bold}>
                          Thử tra cứu lại
                        </AppText>
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}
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
            disabled={!confirmed || gpsLoading}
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
    height: 280,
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
    gap: 3,
  },
  resolvingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  lookupNoteWrap: {
    marginTop: 4,
    gap: 3,
  },
  flex1: {
    flex: 1,
  },
});
