import { useEffect, useMemo, useRef, useState } from 'react';
import { LiveLocation, MAPUA_INTRAMUROS_COORDS, Trip } from '../types';
import { fetchRoadRoute } from '../services/geo';

function distanceMeters(a: [number, number], b: [number, number]): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(b[0] - a[0]);
  const dLng = toRad(b[1] - a[1]);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * sinLng * sinLng;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/**
 * Finds the nearest vertex on a polyline and returns the remaining slice anchored at `driverPos`,
 * plus the perpendicular/vertex distance in meters to detect off-route detours.
 */
function trimPolylineFromDriver(
  coords: [number, number][],
  driverPos: [number, number]
): { trimmed: [number, number][]; deviationMeters: number } {
  if (coords.length < 2) {
    return { trimmed: coords, deviationMeters: Infinity };
  }
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < coords.length; i++) {
    const d = distanceMeters(driverPos, coords[i]);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  const rest = coords.slice(Math.min(bestIdx + 1, coords.length - 1));
  return {
    trimmed: [driverPos, ...rest],
    deviationMeters: bestDist,
  };
}

interface UseLiveDriverRouteOptions {
  trip: Trip | null;
  plannedCoords: [number, number][];
  liveDriver: LiveLocation | null;
  fastMode?: boolean;
}

export interface LiveDriverRouteState {
  activeCoords: [number, number][];
  isRerouting: boolean;
  liveDistanceKm: number | null;
  liveDurationMin: number | null;
}

/**
 * Dynamically updates the displayed road polyline in real time from the driver's live GPS position:
 * - Trims passed vertices on every GPS tick so the Cardinal Red route starts at the car's bumper.
 * - Re-routes via OSRM whenever remaining unboarded stops change, the driver moves >= 120m,
 *   or the driver deviates >= 80m off the current path (throttled to avoid API spam).
 */
export function useLiveDriverRoute({
  trip,
  plannedCoords,
  liveDriver,
  fastMode = false,
}: UseLiveDriverRouteOptions): LiveDriverRouteState {
  const [reroutedCoords, setReroutedCoords] = useState<[number, number][] | null>(null);
  const [isRerouting, setIsRerouting] = useState(false);
  const [liveDistanceKm, setLiveDistanceKm] = useState<number | null>(null);
  const [liveDurationMin, setLiveDurationMin] = useState<number | null>(null);

  const lastFetchRef = useRef<{
    at: number;
    pos: [number, number];
    stopsKey: string;
  } | null>(null);
  const requestIdRef = useRef(0);

  const remainingStops = useMemo(() => {
    if (!trip) return [];
    const waitingStopIds = new Set(
      (trip.bookings || [])
        .filter((b) => b.status === 'CONFIRMED')
        .map((b) => b.pickup_point_id)
    );
    // If there are waiting riders, route through their remaining stops in order;
    // if all riders are boarded (or none booked yet), route directly to the destination.
    if (waitingStopIds.size === 0) return [];
    return trip.pickup_points.filter((s) => waitingStopIds.has(s.id));
  }, [trip]);

  const stopsKey = useMemo(
    () => remainingStops.map((s) => s.id).join(','),
    [remainingStops]
  );

  // Reset live reroute state when switching trips or when trip is no longer IN_PROGRESS
  useEffect(() => {
    setReroutedCoords(null);
    setLiveDistanceKm(null);
    setLiveDurationMin(null);
    setIsRerouting(false);
    lastFetchRef.current = null;
  }, [trip?.id, trip?.status]);

  const isLive = Boolean(trip && trip.status === 'IN_PROGRESS' && liveDriver);
  const driverPos: [number, number] | null = liveDriver
    ? [liveDriver.lat, liveDriver.lng]
    : null;

  const baseCoords = reroutedCoords && reroutedCoords.length >= 2 ? reroutedCoords : plannedCoords;

  const { trimmed: activeCoords, deviationMeters } = useMemo(() => {
    if (!isLive || !driverPos || baseCoords.length < 2) {
      return { trimmed: baseCoords, deviationMeters: 0 };
    }
    return trimPolylineFromDriver(baseCoords, driverPos);
  }, [isLive, driverPos?.[0], driverPos?.[1], baseCoords]);

  useEffect(() => {
    if (!isLive || !trip || !driverPos) return;

    const now = Date.now();
    const minIntervalMs = fastMode ? 4000 : 8000;
    const prev = lastFetchRef.current;

    const stopsChanged = !prev || prev.stopsKey !== stopsKey;
    const movedMeters = prev ? distanceMeters(prev.pos, driverPos) : Infinity;
    const offRoute = deviationMeters >= 80;
    const intervalElapsed = !prev || now - prev.at >= minIntervalMs;

    const shouldFetch =
      !prev ||
      stopsChanged ||
      (offRoute && now - prev.at >= 3500) ||
      (movedMeters >= 120 && intervalElapsed);

    if (!shouldFetch) return;

    lastFetchRef.current = { at: now, pos: driverPos, stopsKey };
    const reqId = ++requestIdRef.current;
    setIsRerouting(true);

    const destLat = Number(trip.destination_lat ?? MAPUA_INTRAMUROS_COORDS[0]);
    const destLng = Number(trip.destination_lng ?? MAPUA_INTRAMUROS_COORDS[1]);

    const waypoints = [
      { lat: driverPos[0], lng: driverPos[1] },
      ...remainingStops.map((s) => ({ lat: s.lat, lng: s.lng })),
      { lat: destLat, lng: destLng },
    ];

    fetchRoadRoute(waypoints)
      .then((road) => {
        if (requestIdRef.current !== reqId) return;
        if (road.coordinates.length >= 2) {
          setReroutedCoords(road.coordinates);
        }
        if (road.distanceKm > 0) setLiveDistanceKm(road.distanceKm);
        if (road.durationMinutes > 0) setLiveDurationMin(road.durationMinutes);
      })
      .finally(() => {
        if (requestIdRef.current === reqId) {
          setIsRerouting(false);
        }
      });
  }, [
    isLive,
    trip?.id,
    trip?.destination_lat,
    trip?.destination_lng,
    driverPos?.[0],
    driverPos?.[1],
    stopsKey,
    deviationMeters,
    fastMode,
    remainingStops,
  ]);

  return {
    activeCoords,
    isRerouting,
    liveDistanceKm,
    liveDurationMin,
  };
}
