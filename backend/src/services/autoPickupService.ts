import { query } from '../config/db';
import { MAPUA_INTRAMUROS_DESTINATION } from '../config/constants';
import { computeDrivingRoute, haversineDistanceKm, LatLng } from './etaService';

export type SuggestedPickupSource = 'POPULAR_HISTORY' | 'DRIVER_HISTORY' | 'TRANSIT_HUB';

export interface SuggestedPickupPoint {
  label: string;
  address: string;
  lat: number;
  lng: number;
  estimatedOffsetMinutes: number;
  source: SuggestedPickupSource;
  reason: string;
  distanceFromRouteKm: number;
  progressRatio: number;
}

interface CandidatePoint {
  label: string;
  address: string;
  lat: number;
  lng: number;
  bookingCount: number;
  tripCount: number;
  usedByDriver: boolean;
  lastUsedMs: number;
  isTransitHub: boolean;
}

// Curated Metro Manila commuter hubs along major corridors into Mapúa University Intramuros
const METRO_MANILA_TRANSIT_HUBS: ReadonlyArray<{ label: string; address: string; lat: number; lng: number }> = [
  // North / Quezon Ave / España corridor
  { label: 'SM City North EDSA', address: 'North Ave cor. EDSA, Quezon City', lat: 14.6565, lng: 121.0305 },
  { label: 'TriNoma / MRT North Ave', address: 'EDSA cor. North Ave, Quezon City', lat: 14.6522, lng: 121.0327 },
  { label: 'MRT Quezon Ave Station', address: 'EDSA cor. Quezon Ave, Quezon City', lat: 14.6426, lng: 121.0386 },
  { label: 'Fisher Mall Quezon Ave', address: 'Quezon Ave cor. Roosevelt Ave, Quezon City', lat: 14.6327, lng: 121.0196 },
  { label: 'Welcome Rotonda', address: 'Quezon Ave cor. España Blvd, Manila', lat: 14.6182, lng: 121.0002 },
  { label: 'UST España Gate 2', address: 'España Blvd, Sampaloc, Manila', lat: 14.6095, lng: 120.9896 },
  { label: 'Morayta / FEU', address: 'Nicanor Reyes St cor. España Blvd, Manila', lat: 14.6042, lng: 120.9873 },

  // Monumento / Rizal Ave / Caloocan corridor
  { label: 'LRT Monumento Station', address: 'Rizal Ave Ext, Caloocan', lat: 14.6544, lng: 120.9839 },
  { label: 'LRT 5th Avenue Station', address: 'Rizal Ave Ext, Caloocan', lat: 14.6444, lng: 120.9836 },
  { label: 'LRT Blumentritt Station', address: 'Rizal Ave cor. Blumentritt Rd, Manila', lat: 14.6227, lng: 120.9829 },
  { label: 'LRT Bambang Station', address: 'Rizal Ave, Santa Cruz, Manila', lat: 14.6111, lng: 120.9824 },
  { label: 'LRT Doroteo Jose / Recto', address: 'Recto Ave cor. Rizal Ave, Manila', lat: 14.6054, lng: 120.9821 },

  // East / Cubao / Aurora / Magsaysay / Shaw / Ortigas corridor
  { label: 'LRT Katipunan Station', address: 'Aurora Blvd, Loyola Heights, Quezon City', lat: 14.6309, lng: 121.0726 },
  { label: 'Gateway / Araneta Cubao', address: 'Aurora Blvd, Cubao, Quezon City', lat: 14.6225, lng: 121.0531 },
  { label: 'Robinsons Magnolia / Gilmore', address: 'Aurora Blvd, New Manila, Quezon City', lat: 14.6143, lng: 121.0369 },
  { label: 'SM City Sta. Mesa / V. Mapa', address: 'R. Magsaysay Blvd, Sta. Mesa, Manila', lat: 14.6041, lng: 121.0185 },
  { label: 'LRT Pureza Station', address: 'R. Magsaysay Blvd, Sta. Mesa, Manila', lat: 14.6017, lng: 121.0052 },
  { label: 'LRT Legarda Station', address: 'Legarda St, Sampaloc, Manila', lat: 14.6009, lng: 120.9926 },
  { label: 'Robinsons Galleria / Ortigas', address: 'EDSA cor. Ortigas Ave, Quezon City', lat: 14.5904, lng: 121.0598 },
  { label: 'SM Megamall / MRT Shaw', address: 'EDSA cor. Shaw Blvd, Mandaluyong', lat: 14.5812, lng: 121.0537 },
  { label: 'Kalentong / Shaw Blvd', address: 'Shaw Blvd, Mandaluyong', lat: 14.5892, lng: 121.0281 },

  // South / Makati / BGC / Taft / SLEX / Alabang corridor
  { label: 'Alabang Town Center', address: 'Alabang-Zapote Rd, Muntinlupa', lat: 14.4234, lng: 121.0309 },
  { label: 'SM City Bicutan', address: 'Doña Soledad Ave cor. SLEX, Parañaque', lat: 14.4856, lng: 121.0445 },
  { label: 'Market! Market! / BGC', address: 'McKinley Pkwy, Bonifacio Global City, Taguig', lat: 14.5494, lng: 121.0558 },
  { label: 'Ayala Triangle / One Ayala', address: 'Ayala Ave, Makati', lat: 14.5570, lng: 121.0232 },
  { label: 'MRT Magallanes Station', address: 'EDSA cor. SLEX, Makati', lat: 14.5420, lng: 121.0195 },
  { label: 'SM Mall of Asia', address: 'Seaside Blvd, Pasay', lat: 14.5352, lng: 120.9822 },
  { label: 'LRT EDSA / Pasay Rotonda', address: 'Taft Ave cor. EDSA, Pasay', lat: 14.5388, lng: 121.0006 },
  { label: 'LRT Gil Puyat Station', address: 'Taft Ave cor. Sen. Gil Puyat Ave, Pasay', lat: 14.5542, lng: 120.9972 },
  { label: 'DLSU / Vito Cruz', address: 'Taft Ave, Malate, Manila', lat: 14.5648, lng: 120.9932 },
  { label: 'LRT Quirino Station', address: 'Taft Ave cor. Quirino Ave, Malate, Manila', lat: 14.5703, lng: 120.9916 },
  { label: 'Robinsons Place Manila / Pedro Gil', address: 'Taft Ave cor. Pedro Gil St, Ermita, Manila', lat: 14.5764, lng: 120.9881 },
  { label: 'UN Avenue LRT Station', address: 'Taft Ave cor. United Nations Ave, Ermita', lat: 14.5825, lng: 120.9846 },
];

export function computeTargetStopCount(totalSeats: number, totalRouteKm: number): number {
  const seatTarget = Math.max(1, Math.min(Math.floor(totalSeats || 1), 5));
  const distanceCap = Math.max(1, Math.floor(Math.max(1.5, totalRouteKm) / 1.5));
  return Math.min(seatTarget, distanceCap);
}

/**
 * Projects a candidate coordinate onto the nearest segment of an ordered polyline
 * ([lng, lat][] GeoJSON LineString) and returns:
 *   - detourKm: perpendicular/nearest distance from the road polyline
 *   - progressRatio: 0..1 fractional distance along the polyline from origin to campus
 */
function projectPointToPolyline(
  point: LatLng,
  geojsonCoords: [number, number][]
): { detourKm: number; progressRatio: number; distanceAlongKm: number; totalKm: number } {
  if (geojsonCoords.length < 2) {
    return { detourKm: 999, progressRatio: 0, distanceAlongKm: 0, totalKm: 0 };
  }

  const cumulativeKm: number[] = [0];
  for (let i = 1; i < geojsonCoords.length; i++) {
    const prev: LatLng = { lat: geojsonCoords[i - 1][1], lng: geojsonCoords[i - 1][0] };
    const curr: LatLng = { lat: geojsonCoords[i][1], lng: geojsonCoords[i][0] };
    cumulativeKm.push(cumulativeKm[i - 1] + haversineDistanceKm(prev, curr));
  }
  const totalKm = Math.max(0.01, cumulativeKm[cumulativeKm.length - 1]);

  let bestDetourKm = Infinity;
  let bestDistanceAlongKm = 0;

  // Approximate local planar projection for fast segment distance at Manila latitude (~14.6°N)
  const cosLat = Math.cos((point.lat * Math.PI) / 180);

  for (let i = 0; i < geojsonCoords.length - 1; i++) {
    const ax = geojsonCoords[i][0] * cosLat;
    const ay = geojsonCoords[i][1];
    const bx = geojsonCoords[i + 1][0] * cosLat;
    const by = geojsonCoords[i + 1][1];
    const px = point.lng * cosLat;
    const py = point.lat;

    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    const t = lenSq > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq)) : 0;

    const projLng = geojsonCoords[i][0] + t * (geojsonCoords[i + 1][0] - geojsonCoords[i][0]);
    const projLat = geojsonCoords[i][1] + t * (geojsonCoords[i + 1][1] - geojsonCoords[i][1]);
    const distKm = haversineDistanceKm(point, { lat: projLat, lng: projLng });

    if (distKm < bestDetourKm) {
      bestDetourKm = distKm;
      const segLenKm = cumulativeKm[i + 1] - cumulativeKm[i];
      bestDistanceAlongKm = cumulativeKm[i] + t * segLenKm;
    }
  }

  return {
    detourKm: bestDetourKm,
    progressRatio: bestDistanceAlongKm / totalKm,
    distanceAlongKm: bestDistanceAlongKm,
    totalKm,
  };
}

export async function suggestPickupPointsForRoute(params: {
  origin?: LatLng;
  destination?: LatLng;
  tripDirection?: 'TO_CAMPUS' | 'FROM_CAMPUS';
  totalSeats: number;
  driverId: string;
}): Promise<{
  suggestions: SuggestedPickupPoint[];
  targetStops: number;
  routeDistanceKm: number;
  routeDurationMinutes: number;
}> {
  const campus: LatLng = {
    lat: MAPUA_INTRAMUROS_DESTINATION.lat,
    lng: MAPUA_INTRAMUROS_DESTINATION.lng,
  };

  const isFromCampus = params.tripDirection === 'FROM_CAMPUS';
  const startPoint: LatLng = isFromCampus ? campus : (params.origin ?? campus);
  const endPoint: LatLng = isFromCampus ? (params.destination ?? campus) : campus;

  const baseline = await computeDrivingRoute([startPoint, endPoint]);
  const routeDistanceKm = Number((baseline.distanceMeters / 1000).toFixed(2));
  const routeDurationMinutes = Math.max(5, Math.round(baseline.durationSeconds / 60));
  const targetStops = computeTargetStopCount(params.totalSeats, routeDistanceKm);

  // Pull historical pickup points weighted by confirmed/completed bookings
  const historyRes = await query<{
    label: string;
    address: string;
    lat: number;
    lng: number;
    booking_count: number;
    trip_count: number;
    used_by_driver: boolean;
    last_used_at: string;
  }>(
    `SELECT
       MIN(p.label) AS label,
       MIN(p.address) AS address,
       AVG(p.lat)::float AS lat,
       AVG(p.lng)::float AS lng,
       COUNT(b.id) FILTER (WHERE b.status IN ('CONFIRMED', 'BOARDED', 'COMPLETED'))::int AS booking_count,
       COUNT(DISTINCT p.trip_id)::int AS trip_count,
       BOOL_OR(t.driver_id = $1) AS used_by_driver,
       MAX(p.created_at) AS last_used_at
     FROM pickup_points p
     JOIN trips t ON t.id = p.trip_id
     LEFT JOIN bookings b ON b.pickup_point_id = p.id
     GROUP BY ROUND(p.lat::numeric, 3), ROUND(p.lng::numeric, 3)
     LIMIT 300`,
    [params.driverId]
  );

  const candidates: CandidatePoint[] = historyRes.rows.map((r) => ({
    label: r.label,
    address: r.address,
    lat: Number(r.lat),
    lng: Number(r.lng),
    bookingCount: Number(r.booking_count || 0),
    tripCount: Number(r.trip_count || 0),
    usedByDriver: Boolean(r.used_by_driver),
    lastUsedMs: new Date(r.last_used_at).getTime(),
    isTransitHub: false,
  }));

  // Merge Metro Manila commuter hubs when not already represented within 350m
  for (const hub of METRO_MANILA_TRANSIT_HUBS) {
    const duplicate = candidates.some(
      (c) => haversineDistanceKm({ lat: c.lat, lng: c.lng }, { lat: hub.lat, lng: hub.lng }) < 0.35
    );
    if (!duplicate) {
      candidates.push({
        label: hub.label,
        address: hub.address,
        lat: hub.lat,
        lng: hub.lng,
        bookingCount: 0,
        tripCount: 0,
        usedByDriver: false,
        lastUsedMs: 0,
        isTransitHub: true,
      });
    }
  }

  const maxDetourKm = routeDistanceKm > 10 ? 1.25 : 0.85;
  const maxBookings = Math.max(1, ...candidates.map((c) => c.bookingCount));
  const nowMs = Date.now();

  const scored = candidates
    .map((c) => {
      const proj = projectPointToPolyline({ lat: c.lat, lng: c.lng }, baseline.geojson.coordinates);
      const distFromStart = haversineDistanceKm(startPoint, { lat: c.lat, lng: c.lng });
      const distToEnd = haversineDistanceKm({ lat: c.lat, lng: c.lng }, endPoint);

      if (proj.detourKm > maxDetourKm) return null;
      if (distFromStart < 0.45 || distToEnd < 0.55) return null;
      if (proj.progressRatio < 0.08 || proj.progressRatio > 0.92) return null;

      const demandScore = c.isTransitHub
        ? 0.28
        : Math.min(1, (c.bookingCount * 1.2 + c.tripCount * 0.4) / (maxBookings * 1.2 + 1));
      const proximityScore = Math.max(0, 1 - proj.detourKm / maxDetourKm);
      const daysOld = c.lastUsedMs > 0 ? (nowMs - c.lastUsedMs) / (1000 * 60 * 60 * 24) : 90;
      const recencyScore = c.isTransitHub ? 0.35 : Math.exp(-daysOld / 45);
      const driverBonus = c.usedByDriver ? 0.25 : 0;

      const score = 0.45 * demandScore + 0.35 * proximityScore + 0.20 * recencyScore + driverBonus;

      const source: SuggestedPickupSource = c.usedByDriver
        ? 'DRIVER_HISTORY'
        : !c.isTransitHub && (c.bookingCount > 0 || c.tripCount > 0)
          ? 'POPULAR_HISTORY'
          : 'TRANSIT_HUB';

      const reason =
        source === 'DRIVER_HISTORY'
          ? 'Your past stop'
          : source === 'POPULAR_HISTORY'
            ? c.bookingCount > 0
              ? `Popular · ${c.bookingCount} booking${c.bookingCount > 1 ? 's' : ''}`
              : `Used on ${c.tripCount} past trip${c.tripCount > 1 ? 's' : ''}`
            : 'Transit hub along route';

      return {
        candidate: c,
        score,
        detourKm: Number(proj.detourKm.toFixed(2)),
        progressRatio: proj.progressRatio,
        source,
        reason,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => b.score - a.score);

  // Greedy selection with minimum spacing between chosen stops
  const minSpacingKm = Math.max(0.9, routeDistanceKm / (targetStops + 1.5));
  const picked: typeof scored = [];

  for (const item of scored) {
    if (picked.length >= targetStops) break;
    const tooClose = picked.some(
      (existing) =>
        haversineDistanceKm(
          { lat: existing.candidate.lat, lng: existing.candidate.lng },
          { lat: item.candidate.lat, lng: item.candidate.lng }
        ) < minSpacingKm
    );
    if (!tooClose) {
      picked.push(item);
    }
  }

  // Relax spacing slightly if we still have room and remaining corridor candidates
  if (picked.length < targetStops) {
    for (const item of scored) {
      if (picked.length >= targetStops) break;
      if (picked.includes(item)) continue;
      const tooClose = picked.some(
        (existing) =>
          haversineDistanceKm(
            { lat: existing.candidate.lat, lng: existing.candidate.lng },
            { lat: item.candidate.lat, lng: item.candidate.lng }
          ) < 0.45
      );
      if (!tooClose) picked.push(item);
    }
  }

  // Strictly order stops Origin -> Mapúa Intramuros so the driver never backtracks
  const ordered: SuggestedPickupPoint[] = picked
    .sort((a, b) => a.progressRatio - b.progressRatio)
    .map((item) => ({
      label: item.candidate.label,
      address: item.candidate.address,
      lat: item.candidate.lat,
      lng: item.candidate.lng,
      estimatedOffsetMinutes: Math.max(3, Math.round(item.progressRatio * routeDurationMinutes)),
      source: item.source,
      reason: item.reason,
      distanceFromRouteKm: item.detourKm,
      progressRatio: Number(item.progressRatio.toFixed(3)),
    }));

  return {
    suggestions: ordered,
    targetStops,
    routeDistanceKm,
    routeDurationMinutes,
  };
}
