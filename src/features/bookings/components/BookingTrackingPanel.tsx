import { Feather } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { normalizeApiError } from '@/api/errorHandler';
import { MotoFixMap } from '@/components/map/MotoFixMap';
import { AppText, Button, Card, StatusBadge } from '@/components/ui';
import { useWebSocketStatus } from '@/hooks/useWebSocket';
import { useAppTheme } from '@/theme';
import type { BookingProviderLocationResponse, BookingRouteResponse } from '@/types/booking';
import {
  formatDistanceMeters,
  formatRouteDuration,
  formatTimeClock,
  parseBackendDateTime,
} from '@/utils/formatters';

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
  isLocationStale?: boolean;
  locationLoading?: boolean;
  locationError?: unknown;
  onRefreshLocation?: () => void;
  routeData?: BookingRouteResponse | null;
  routeLoading?: boolean;
  routeError?: unknown;
  cooldownSecondsLeft?: number;
  rateLimitNotice?: string | null;
  onRefreshRoute?: () => void;
  title?: string;
}

export function BookingTrackingPanel({
  customerCoord,
  providerLocation,
  isLocationStale = false,
  locationLoading = false,
  locationError,
  onRefreshLocation,
  routeData,
  routeLoading = false,
  routeError,
  cooldownSecondsLeft = 0,
  rateLimitNotice,
  onRefreshRoute,
  title = 'Theo dõi tuyến đường di chuyển',
}: BookingTrackingPanelProps) {
  const { theme } = useAppTheme();
  const wsStatus = useWebSocketStatus();
  const [stepsExpanded, setStepsExpanded] = useState(false);
  const [followProvider, setFollowProvider] = useState(true);
  const [fitTrigger, setFitTrigger] = useState(0);

  const routeCoordinates = useMemo(
    () => parseRouteCoordinates(routeData?.geometry ?? null),
    [routeData?.geometry],
  );

  const secondaryMarker =
    providerLocation &&
    Number.isFinite(providerLocation.latitude) &&
    Number.isFinite(providerLocation.longitude)
      ? { latitude: providerLocation.latitude, longitude: providerLocation.longitude }
      : null;

  const updatedAtMs = parseBackendDateTime(
    providerLocation?.recordedAt ?? providerLocation?.updatedAt,
  );
  const effectiveStale = isLocationStale || Boolean(providerLocation?.stale);
  const distanceLabel = formatDistanceMeters(routeData?.distanceM);
  const durationLabel =
    routeData?.estimatedArrivalMinutes != null && routeData.estimatedArrivalMinutes > 0
      ? `~${routeData.estimatedArrivalMinutes} phút`
      : formatRouteDuration(routeData?.durationSeconds);
  const steps = routeData?.steps ?? [];

  const isWsOffline = wsStatus === 'reconnecting' || wsStatus === 'disconnected';
  const statusBadge = isWsOffline
    ? { label: 'Đang đồng bộ lại kết nối', tone: 'warning' as const }
    : effectiveStale
      ? { label: 'Tín hiệu GPS cũ', tone: 'warning' as const }
      : providerLocation
        ? { label: 'GPS đang cập nhật', tone: 'success' as const }
        : locationLoading
          ? { label: 'Đang lấy GPS thợ...', tone: 'info' as const }
          : { label: 'Chờ tín hiệu GPS', tone: 'neutral' as const };

  return (
    <Card padding="md" style={styles.card}>
      <View style={styles.headerRow}>
        <AppText variant="h3" style={styles.flex1}>
          {title}
        </AppText>
        <StatusBadge label={statusBadge.label} tone={statusBadge.tone} dot />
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
          followSecondary={followProvider}
          fitTrigger={fitTrigger}
          onUserDrag={() => setFollowProvider(false)}
          style={styles.map}
        />
      </View>

      <View style={styles.controlsRow}>
        <Button
          title="Căn lại"
          variant="secondary"
          size="sm"
          onPress={() => {
            setFollowProvider(false);
            setFitTrigger((n) => n + 1);
          }}
        />
        {secondaryMarker ? (
          <Button
            title={followProvider ? 'Đang theo dõi thợ' : 'Theo dõi thợ'}
            variant={followProvider ? 'primary' : 'secondary'}
            size="sm"
            onPress={() => setFollowProvider((prev) => !prev)}
          />
        ) : null}
        {onRefreshLocation ? (
          <Button
            title="Cập nhật vị trí"
            variant="secondary"
            size="sm"
            loading={locationLoading}
            onPress={onRefreshLocation}
          />
        ) : null}
        {onRefreshRoute ? (
          <Button
            title={cooldownSecondsLeft > 0 ? `Làm mới (${cooldownSecondsLeft}s)` : 'Làm mới tuyến'}
            variant="secondary"
            size="sm"
            loading={routeLoading}
            disabled={cooldownSecondsLeft > 0}
            onPress={onRefreshRoute}
          />
        ) : null}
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
              backgroundColor: effectiveStale ? theme.colors.warningLight : theme.colors.successLight,
              borderColor: effectiveStale ? theme.colors.warningBorder : theme.colors.successBorder,
              borderRadius: theme.radii.default,
            },
          ]}
        >
          <Feather
            name={effectiveStale ? 'alert-triangle' : 'navigation'}
            size={15}
            color={effectiveStale ? theme.colors.warningText : theme.colors.success}
          />
          <AppText
            variant="caption"
            style={{
              flex: 1,
              color: effectiveStale ? theme.colors.warningText : theme.colors.success,
            }}
          >
            {effectiveStale
              ? providerLocation.message ||
                `Tín hiệu GPS của thợ hiện quá hạn cập nhật mới (${formatTimeClock(updatedAtMs)}).`
              : `Cập nhật lúc ${formatTimeClock(updatedAtMs)} (±${Math.round(providerLocation.accuracyM)} m)`}
          </AppText>
        </View>
      ) : null}

      {locationError ? (
        <AppText variant="caption" tone="error">
          {normalizeApiError(locationError).message}
        </AppText>
      ) : null}

      {rateLimitNotice || routeError ? (
        <View
          style={[
            styles.gpsBanner,
            {
              backgroundColor: theme.colors.warningLight,
              borderColor: theme.colors.warningBorder,
              borderRadius: theme.radii.default,
            },
          ]}
        >
          <Feather name="info" size={14} color={theme.colors.warningText} />
          <AppText variant="caption" style={{ flex: 1, color: theme.colors.warningText }}>
            {rateLimitNotice ||
              (normalizeApiError(routeError).status === 429
                ? 'Tuyến đường vừa được làm mới, vui lòng đợi ít giây trước khi thử lại.'
                : normalizeApiError(routeError).message)}
          </AppText>
        </View>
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
                ? `Ẩn hướng dẫn di chuyển (${steps.length} chặng)`
                : `Hướng dẫn di chuyển (${steps.length} chặng)`}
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
  controlsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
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
