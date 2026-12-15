import { Feather } from '@expo/vector-icons';
import Mapbox from '@rnmapbox/maps';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { AppText } from '@/components/ui';
import { env } from '@/config/env';
import { useAppTheme } from '@/theme';

if (env.mapboxPublicToken) {
  Mapbox.setAccessToken(env.mapboxPublicToken);
}

export interface MapCoordinate {
  latitude: number;
  longitude: number;
}

export interface MotoFixMapProps {
  marker?: MapCoordinate | null;
  secondaryMarker?: MapCoordinate | null;
  routeCoordinates?: [number, number][] | null;
  followSecondary?: boolean;
  fitTrigger?: number;
  onUserDrag?: () => void;
  interactiveMarker?: boolean;
  radiusKm?: number | null;
  locating?: boolean;
  onLocateClick?: () => void;
  onSelectCoordinate?: (coord: MapCoordinate) => void;
  style?: StyleProp<ViewStyle>;
}

// Default center: Ho Chi Minh City (matching Web MotoFixMap)
const DEFAULT_CENTER: [number, number] = [106.7009, 10.7769];

function createCirclePolygon(
  center: MapCoordinate,
  radiusKm: number,
  steps = 64,
): GeoJSON.Feature<GeoJSON.Polygon> {
  const coords: [number, number][] = [];
  const earthRadiusKm = 6371;
  const latRad = (center.latitude * Math.PI) / 180;
  const lngRad = (center.longitude * Math.PI) / 180;
  const angularDistance = radiusKm / earthRadiusKm;

  for (let i = 0; i <= steps; i += 1) {
    const bearing = (i * 2 * Math.PI) / steps;
    const sinLat =
      Math.sin(latRad) * Math.cos(angularDistance) +
      Math.cos(latRad) * Math.sin(angularDistance) * Math.cos(bearing);
    const ptLat = Math.asin(sinLat);
    const ptLng =
      lngRad +
      Math.atan2(
        Math.sin(bearing) * Math.sin(angularDistance) * Math.cos(latRad),
        Math.cos(angularDistance) - Math.sin(latRad) * Math.sin(ptLat),
      );
    coords.push([(ptLng * 180) / Math.PI, (ptLat * 180) / Math.PI]);
  }

  return {
    type: 'Feature',
    properties: {},
    geometry: {
      type: 'Polygon',
      coordinates: [coords],
    },
  };
}

function getZoomForRadius(radiusKm?: number | null): number {
  if (!radiusKm || radiusKm <= 0) return 15;
  if (radiusKm <= 3) return 12.6;
  if (radiusKm <= 6) return 11.6;
  return 10.8;
}

/**
 * Native Mapbox component powered by @rnmapbox/maps.
 * Supports tap-to-pin, draggable rescue marker, dynamic search radius circle, and locate button.
 */
export function MotoFixMap({
  marker,
  secondaryMarker,
  routeCoordinates,
  followSecondary = false,
  fitTrigger = 0,
  onUserDrag,
  interactiveMarker = false,
  radiusKm,
  locating = false,
  onLocateClick,
  onSelectCoordinate,
  style,
}: MotoFixMapProps) {
  const { theme } = useAppTheme();
  const cameraRef = useRef<Mapbox.Camera>(null);
  const annotationRef = useRef<Mapbox.PointAnnotation>(null);
  const secondaryAnnotationRef = useRef<Mapbox.PointAnnotation>(null);
  const hasFittedDualRef = useRef(false);
  const lastFitTriggerRef = useRef(fitTrigger);
  const [mapError, setMapError] = useState(false);
  const [mapLoaded, setMapLoaded] = useState(false);

  const markerLat = marker?.latitude ?? null;
  const markerLng = marker?.longitude ?? null;
  const secLat = secondaryMarker?.latitude ?? null;
  const secLng = secondaryMarker?.longitude ?? null;

  const centerCoord: [number, number] =
    markerLat != null && markerLng != null ? [markerLng, markerLat] : DEFAULT_CENTER;
  const zoomLevel = markerLat != null && markerLng != null ? getZoomForRadius(radiusKm) : 13;

  // Effect 1: Fit bounds on initial dual-marker appearance, explicit fitTrigger, or single-marker change
  useEffect(() => {
    if (!mapLoaded) return;
    try {
      const hasDual = markerLat != null && markerLng != null && secLat != null && secLng != null;
      const triggerChanged = fitTrigger !== lastFitTriggerRef.current;
      if (triggerChanged) {
        lastFitTriggerRef.current = fitTrigger;
      }

      if (hasDual && (!hasFittedDualRef.current || triggerChanged)) {
        hasFittedDualRef.current = true;
        const minLng = Math.min(markerLng, secLng);
        const maxLng = Math.max(markerLng, secLng);
        const minLat = Math.min(markerLat, secLat);
        const maxLat = Math.max(markerLat, secLat);
        if (Math.abs(maxLng - minLng) > 0.0005 || Math.abs(maxLat - minLat) > 0.0005) {
          cameraRef.current?.fitBounds(
            [maxLng, maxLat],
            [minLng, minLat],
            [52, 52, 52, 52],
            550,
          );
          return;
        }
      }

      if (!hasDual && markerLat != null && markerLng != null) {
        hasFittedDualRef.current = false;
        cameraRef.current?.setCamera({
          centerCoordinate: [markerLng, markerLat],
          zoomLevel: getZoomForRadius(radiusKm),
          animationDuration: 550,
        });
      }
    } catch {
      // Ignore camera transition if map unmounted mid-animation
    }
  }, [mapLoaded, markerLat, markerLng, secLat, secLng, radiusKm, fitTrigger]);

  // Effect 2: Follow secondary marker smoothly without re-zooming or resetting bounds
  useEffect(() => {
    if (!mapLoaded || !followSecondary || !hasFittedDualRef.current) return;
    if (secLat == null || secLng == null) return;
    try {
      cameraRef.current?.moveTo([secLng, secLat], 450);
    } catch {
      // Ignore transient camera move error
    }
  }, [mapLoaded, followSecondary, secLat, secLng]);

  const radiusGeoJson = useMemo(() => {
    if (markerLat == null || markerLng == null || !radiusKm || radiusKm <= 0) return null;
    return createCirclePolygon({ latitude: markerLat, longitude: markerLng }, radiusKm);
  }, [markerLat, markerLng, radiusKm]);

  const routeGeoJson = useMemo<GeoJSON.Feature<GeoJSON.LineString> | null>(() => {
    if (!routeCoordinates || routeCoordinates.length < 2) return null;
    return {
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'LineString',
        coordinates: routeCoordinates,
      },
    };
  }, [routeCoordinates]);

  if (!env.mapboxPublicToken) {
    return (
      <View
        style={[
          styles.fallback,
          { backgroundColor: theme.colors.gray, borderColor: theme.colors.border },
          style,
        ]}
      >
        <Feather name="map-pin" size={24} color={theme.colors.error} />
        <AppText variant="body" tone="error" align="center">
          Chưa cấu hình EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN để hiển thị bản đồ Mapbox.
        </AppText>
      </View>
    );
  }

  return (
    <View style={[styles.container, style]}>
      <Mapbox.MapView
        style={styles.map}
        styleURL={Mapbox.StyleURL.Street}
        logoEnabled={false}
        attributionPosition={{ bottom: 8, left: 8 }}
        onDidFailLoadingMap={() => setMapError(true)}
        onDidFinishLoadingMap={() => {
          setMapError(false);
          setMapLoaded(true);
        }}
        onCameraChanged={(state) => {
          if (state?.gestures?.isGestureActive) {
            onUserDrag?.();
          }
        }}
        onPress={(feature) => {
          if (!interactiveMarker || !onSelectCoordinate) return;
          const geom = feature.geometry;
          if (geom.type === 'Point' && Array.isArray(geom.coordinates) && geom.coordinates.length >= 2) {
            const [lng, lat] = geom.coordinates;
            onSelectCoordinate({
              latitude: Number(lat.toFixed(6)),
              longitude: Number(lng.toFixed(6)),
            });
          }
        }}
      >
        <Mapbox.Camera
          ref={cameraRef}
          defaultSettings={{
            centerCoordinate: centerCoord,
            zoomLevel,
          }}
        />

        {radiusGeoJson ? (
          <Mapbox.ShapeSource id="rescue-radius-source" shape={radiusGeoJson}>
            <Mapbox.FillLayer
              id="rescue-radius-fill"
              style={{
                fillColor: theme.colors.primary,
                fillOpacity: 0.12,
              }}
            />
            <Mapbox.LineLayer
              id="rescue-radius-outline"
              style={{
                lineColor: theme.colors.primary,
                lineWidth: 2,
                lineOpacity: 0.65,
              }}
            />
          </Mapbox.ShapeSource>
        ) : null}

        {routeGeoJson ? (
          <Mapbox.ShapeSource id="booking-route-source" shape={routeGeoJson}>
            <Mapbox.LineLayer
              id="booking-route-line"
              style={{
                lineColor: theme.colors.primary,
                lineWidth: 4.5,
                lineCap: 'round',
                lineJoin: 'round',
              }}
            />
          </Mapbox.ShapeSource>
        ) : null}

        {markerLat != null && markerLng != null ? (
          <Mapbox.PointAnnotation
            ref={annotationRef}
            id="rescue-pin"
            coordinate={[markerLng, markerLat]}
            draggable={interactiveMarker}
            onDragEnd={(feature) => {
              if (!interactiveMarker || !onSelectCoordinate) return;
              const coords = feature.geometry.coordinates;
              if (Array.isArray(coords) && coords.length >= 2) {
                onSelectCoordinate({
                  latitude: Number(coords[1].toFixed(6)),
                  longitude: Number(coords[0].toFixed(6)),
                });
              }
            }}
          >
            <View
              onLayout={() => {
                annotationRef.current?.refresh();
              }}
              style={[
                styles.pinWrap,
                {
                  backgroundColor: theme.colors.primary,
                  borderColor: theme.colors.white,
                },
              ]}
            >
              <Feather name="map-pin" size={16} color={theme.colors.white} />
            </View>
          </Mapbox.PointAnnotation>
        ) : null}

        {secLat != null && secLng != null ? (
          <Mapbox.PointAnnotation
            ref={secondaryAnnotationRef}
            id="provider-live-pin"
            coordinate={[secLng, secLat]}
          >
            <View
              onLayout={() => {
                secondaryAnnotationRef.current?.refresh();
              }}
              style={[
                styles.pinWrap,
                {
                  backgroundColor: theme.colors.info,
                  borderColor: theme.colors.white,
                },
              ]}
            >
              <Feather name="navigation" size={15} color={theme.colors.white} />
            </View>
          </Mapbox.PointAnnotation>
        ) : null}
      </Mapbox.MapView>

      {onLocateClick ? (
        <Pressable
          onPress={onLocateClick}
          disabled={locating}
          accessibilityRole="button"
          accessibilityLabel="Di chuyển tới vị trí hiện tại"
          style={[
            styles.locateBtn,
            theme.shadows.md,
            {
              backgroundColor: theme.colors.white,
              borderColor: theme.colors.border,
              borderRadius: theme.radii.default,
            },
          ]}
        >
          {locating ? (
            <ActivityIndicator size="small" color={theme.colors.primary} />
          ) : (
            <Feather name="crosshair" size={19} color={theme.colors.primary} />
          )}
        </Pressable>
      ) : null}

      {mapError ? (
        <View
          style={[
            styles.errorBanner,
            {
              backgroundColor: theme.colors.errorLight,
              borderColor: theme.colors.errorBorder,
            },
          ]}
        >
          <AppText variant="caption" tone="error">
            Không thể tải lớp bản đồ Mapbox. Kiểm tra kết nối mạng.
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    height: 290,
    overflow: 'hidden',
    position: 'relative',
  },
  map: {
    flex: 1,
  },
  fallback: {
    width: '100%',
    height: 240,
    borderWidth: 1,
    padding: 20,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  pinWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  locateBtn: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    width: 42,
    height: 42,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorBanner: {
    position: 'absolute',
    top: 10,
    left: 10,
    right: 10,
    borderWidth: 1,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 6,
  },
});
