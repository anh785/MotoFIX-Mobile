import { Feather } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { normalizeApiError } from '@/api/errorHandler';
import { MotoFixMap } from '@/components/map/MotoFixMap';
import { AppText, Button, Card } from '@/components/ui';
import { useAppTheme } from '@/theme';
import type { BookingProviderLocationResponse, BookingRouteResponse } from '@/types/booking';
import { formatDistanceMeters, formatRouteDuration, formatTimeClock, parseBackendDateTime } from '@/utils/formatters';

function parseRouteCoordinates(
  geometry: BookingRouteResponse['geometry'],
): [number, number][] | null {
  if (!geometry) return null;
  let obj: unknown = geometry;
  if (typeof geometry === 'string') {
    try {
      obj = JSON.parse(geometry);
    } catch {
      return null;
    }
  }
  if (obj && typeof obj === 'object' && 'coordinates' in obj) {
    const coords = (obj as { coordinates?: unknown }).coordinates;
    if (Array.isArray(coords)) {
      return coords.filter(
        (pt): pt is [number, number] =>
          Array.isArray(pt) &&
          pt.length >= 2 &&
          typeof pt[0] === 'number' &&
          typeof pt[1] === 'number',
      );
    }
  }
  return null;
}

export interface BookingTrackingPanelProps {
  customerCoord: { latitude: number; longitude: number };
  providerLocation?: BookingProviderLocationResponse | null;
  routeData?: BookingRouteResponse | null;
  routeLoading?: boolean;
  routeError?: unknown;
  onRefreshRoute?: () => void;
  title?: string;
}

export function BookingTrackingPanel({
  customerCoord,
  providerLocation,
  routeData,
  routeLoading = false,
  routeError,
  onRefreshRoute,
  title = 'Theo dõi tuyến đường di chuyển',
}: BookingTrackingPanelProps) {
  const { theme } = useAppTheme();
  const [stepsExpanded, setStepsExpanded] = useState(false);
  const [cooldownSec, setCooldownSec] = useState(0);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const id = setInterval(() => {
      setCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(id);
  }, [cooldownSec]);

  const routeCoordinates = useMemo(
    () => parseRouteCoordinates(routeData?.geometry ?? null),
    [routeData?.geometry],
  );

  const secondaryMarker =
    providerLocation && Number.isFinite(providerLocation.latitude) && Number.isFinite(providerLocation.longitude)
      ? { latitude: providerLocation.latitude, longitude: providerLocation.longitude }
      : null;

  const updatedAtMs = parseBackendDateTime(
    providerLocation?.recordedAt ?? providerLocation?.updatedAt,
  );
  const isStale = providerLocation?.stale ?? false;
  const distanceLabel = formatDistanceMeters(routeData?.distanceM);
  const durationLabel =
    routeData?.estimatedArrivalMinutes != null && routeData.estimatedArrivalMinutes > 0
      ? `~${routeData.estimatedArrivalMinutes} phút`
      : formatRouteDuration(routeData?.durationSeconds);
  const steps = routeData?.steps ?? [];

  const handleRefreshPress = () => {
    if (!onRefreshRoute || cooldownSec > 0 || routeLoading) return;
    setCooldownSec(30);
    onRefreshRoute();
  };

  return (
    <Card padding="md" style={styles.card}>
      <View style={styles.headerRow}>
        <AppText variant="h3" style={styles.flex1}>
          {title}
        </AppText>
        {onRefreshRoute ? (
          <Button
            title={cooldownSec > 0 ? `Làm mới (${cooldownSec}s)` : 'Làm mới tuyến'}
            variant="secondary"
            size="sm"
            loading={routeLoading}
            disabled={cooldownSec > 0}
            onPress={handleRefreshPress}
          />
        ) : null}
      </View>

      <View
        style={[
          styles.mapWrap,
          { borderColor: theme.colors.border, borderRadius: theme.radii.default },
        ]}
      >
        <MotoFixMap
          marker={customerCoord}
          secondaryMarker={secondaryMarker}
          routeCoordinates={routeCoordinates}
          style={styles.map}
        />
      </View>

      <View style={styles.metricsRow}>
        <View
          style={[
            styles.metricBox,
            { backgroundColor: theme.colors.gray, borderRadius: theme.radii.default },
          ]}
        >
          <AppText variant="caption" tone="subtext">
            Khoảng cách
          </AppText>
          <AppText variant="bodyMedium" weight={theme.fontWeights.bold}>
            {distanceLabel || 'Đang tính'}
          </AppText>
        </View>
        <View
          style={[
            styles.metricBox,
            { backgroundColor: theme.colors.gray, borderRadius: theme.radii.default },
          ]}
        >
          <AppText variant="caption" tone="subtext">
            Thời gian dự kiến
          </AppText>
          <AppText variant="bodyMedium" weight={theme.fontWeights.bold}>
            {durationLabel || 'Đang tính'}
          </AppText>
        </View>
      </View>

      {providerLocation ? (
        <View
          style={[
            styles.gpsBanner,
            {
              backgroundColor: isStale ? theme.colors.warningLight : theme.colors.successLight,
              borderColor: isStale ? theme.colors.warningBorder : theme.colors.successBorder,
              borderRadius: theme.radii.default,
            },
          ]}
        >
          <Feather
            name={isStale ? 'alert-triangle' : 'navigation'}
            size={15}
            color={isStale ? theme.colors.warningText : theme.colors.success}
          />
          <AppText
            variant="caption"
            style={{
              flex: 1,
              color: isStale ? theme.colors.warningText : theme.colors.success,
            }}
          >
            {isStale
              ? `Vị trí GPS thợ có thể đã cũ (${formatTimeClock(updatedAtMs)}).`
              : `Cập nhật vị trí thợ lúc ${formatTimeClock(updatedAtMs)} · Sai số ~${Math.round(providerLocation.accuracyM)} m`}
          </AppText>
        </View>
      ) : null}

      {routeError ? (
        <AppText variant="caption" tone="subtext">
          {normalizeApiError(routeError).status === 429
            ? 'Tuyến đường vừa được làm mới, vui lòng đợi 30 giây trước khi thử lại.'
            : normalizeApiError(routeError).message}
        </AppText>
      ) : null}

      {steps.length > 0 ? (
        <View style={styles.stepsSection}>
          <Pressable
            onPress={() => setStepsExpanded((prev) => !prev)}
            style={styles.stepsToggle}
            accessibilityRole="button"
          >
            <AppText variant="caption" weight={theme.fontWeights.bold} tone="primaryDark">
              {stepsExpanded
                ? `Ẩn chỉ dẫn đường (${steps.length} chặng)`
                : `Xem chỉ dẫn đường (${steps.length} chặng)`}
            </AppText>
            <Feather
              name={stepsExpanded ? 'chevron-up' : 'chevron-down'}
              size={16}
              color={theme.colors.primaryDark}
            />
          </Pressable>

          {stepsExpanded ? (
            <View style={styles.stepsList}>
              {steps.map((step, index) => (
                <View key={`${step.instruction}_${index}`} style={styles.stepRow}>
                  <AppText variant="caption" weight={theme.fontWeights.bold} tone="primary">
                    {index + 1}.
                  </AppText>
                  <AppText variant="caption" style={styles.flex1}>
                    {step.instruction}
                    {step.distanceM > 0 ? ` (${formatDistanceMeters(step.distanceM)})` : ''}
                  </AppText>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  flex1: {
    flex: 1,
  },
  mapWrap: {
    borderWidth: 1,
    overflow: 'hidden',
  },
  map: {
    height: 240,
  },
  metricsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  metricBox: {
    flex: 1,
    padding: 10,
    gap: 2,
  },
  gpsBanner: {
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stepsSection: {
    gap: 8,
  },
  stepsToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  stepsList: {
    gap: 6,
  },
  stepRow: {
    flexDirection: 'row',
    gap: 6,
  },
});
