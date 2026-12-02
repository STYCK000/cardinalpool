export interface GeoPlace {
  name: string;
  address: string;
  lat: number;
  lng: number;
  category?: string;
  type?: string;
  distanceKm?: number;
}

export interface RoadRouteResult {
  coordinates: [number, number][]; // [lat, lng] pairs for Leaflet Polyline
  distanceKm: number;
  durationMinutes: number;
  legDurationsMinutes: number[];
}

// Metro Manila bounding box bias (left, top, right, bottom)
const METRO_MANILA_VIEWBOX = '120.85,14.82,121.22,14.35';
const MAPUA_ANCHOR = { lat: 14.5902, lng: 120.9787 };

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return Number((R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(1));
}

export const POPULAR_MANILA_PLACES: GeoPlace[] = [
  {
    name: 'SM City North EDSA',
    address: 'North Ave cor. EDSA, Bagong Pag-asa, Quezon City, Metro Manila',
    lat: 14.6565,
    lng: 121.0305,
    category: 'shop',
    type: 'mall',
  },
  {
    name: 'Welcome Rotonda',
    address: 'Quezon Ave cor. España Blvd, Sampaloc, Manila, Metro Manila',
    lat: 14.6182,
    lng: 121.0002,
    category: 'highway',
    type: 'junction',
  },
  {
    name: 'UST España Gate',
    address: 'España Blvd, Sampaloc, Manila, 1008 Metro Manila',
    lat: 14.6095,
    lng: 120.9896,
    category: 'amenity',
    type: 'university',
  },
  {
    name: 'LRT Gil Puyat / Buendia',
    address: 'Taft Ave cor. Sen. Gil J. Puyat Ave, Pasay, Metro Manila',
    lat: 14.5542,
    lng: 120.9972,
    category: 'railway',
    type: 'station',
  },
  {
    name: 'Ayala Triangle Gardens',
    address: 'Paseo de Roxas cor. Makati Ave, Makati, Metro Manila',
    lat: 14.5567,
    lng: 121.0235,
    category: 'leisure',
    type: 'park',
  },
  {
    name: 'PITX — Parañaque Integrated Terminal',
    address: '1 Kennedy Rd, Tambo, Parañaque, 1701 Metro Manila',
    lat: 14.5105,
    lng: 120.9916,
    category: 'amenity',
    type: 'bus_station',
  },
  {
    name: 'Alabang Town Center',
    address: 'Alabang–Zapote Rd, Ayala Alabang, Muntinlupa, Metro Manila',
    lat: 14.4241,
    lng: 121.0289,
    category: 'shop',
    type: 'mall',
  },
];

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 6000
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Searches real places/landmarks/streets in Metro Manila & the Philippines
 * (Grab-style autocomplete with category metadata & distance from anchor).
 */
export async function searchPlaces(
  query: string,
  anchor: { lat: number; lng: number } = MAPUA_ANCHOR
): Promise<GeoPlace[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const params = new URLSearchParams({
    q: trimmed,
    format: 'jsonv2',
    addressdetails: '1',
    limit: '8',
    countrycodes: 'ph',
    viewbox: METRO_MANILA_VIEWBOX,
    bounded: '0',
  });

  try {
    const res = await fetchWithTimeout(
      `https://nominatim.openstreetmap.org/search?${params.toString()}`,
      { headers: { Accept: 'application/json' } },
      6000
    );
    if (!res.ok) return [];

    const items = (await res.json()) as Array<{
      name?: string;
      display_name: string;
      lat: string;
      lon: string;
      category?: string;
      type?: string;
      address?: Record<string, string>;
    }>;

    return items
      .map((item) => {
        const lat = Number(item.lat);
        const lng = Number(item.lon);
        const parts = item.display_name.split(',').map((s) => s.trim());
        const name = item.name?.trim() || parts[0] || 'Selected Location';
        const address = parts.slice(parts[0] === name ? 1 : 0, 5).join(', ') || item.display_name;
        return {
          name,
          address,
          lat,
          lng,
          category: item.category,
          type: item.type,
          distanceKm: haversineKm(anchor.lat, anchor.lng, lat, lng),
        };
      })
      .sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999));
  } catch {
    return [];
  }
}

/**
 * Reverse-geocodes a clicked/pinned map point into a human-readable landmark name & street address.
 */
export async function reverseGeocode(lat: number, lng: number): Promise<GeoPlace> {
  try {
    const params = new URLSearchParams({
      lat: String(lat),
      lon: String(lng),
      format: 'jsonv2',
      addressdetails: '1',
      zoom: '18',
    });

    const res = await fetchWithTimeout(
      `https://nominatim.openstreetmap.org/reverse?${params.toString()}`,
      { headers: { Accept: 'application/json' } },
      5500
    );

    if (res.ok) {
      const data = (await res.json()) as {
        name?: string;
        display_name?: string;
        address?: Record<string, string>;
      };
      const addr = data.address || {};
      const landmark =
        data.name ||
        addr.amenity ||
        addr.building ||
        addr.shop ||
        addr.road ||
        addr.suburb ||
        addr.neighbourhood ||
        'Pinned Stop';
      const streetParts = [addr.road, addr.suburb || addr.neighbourhood, addr.city || addr.town]
        .filter(Boolean)
        .join(', ');

      return {
        name: landmark,
        address: streetParts || data.display_name?.split(',').slice(0, 4).join(', ') || 'Metro Manila',
        lat,
        lng,
      };
    }
  } catch {
    // Graceful fallback below
  }

  return {
    name: 'Pinned Location',
    address: 'Metro Manila',
    lat,
    lng,
  };
}

/**
 * Computes a real road-following driving path (Grab / inDrive style) through all waypoints
 * using OSRM's driving router. Returns [lat, lng] coordinates plus distance & ETA per leg.
 */
export async function fetchRoadRoute(
  waypoints: Array<{ lat: number; lng: number }>
): Promise<RoadRouteResult> {
  if (waypoints.length < 2) {
    return {
      coordinates: waypoints.map((w) => [w.lat, w.lng]),
      distanceKm: 0,
      durationMinutes: 0,
      legDurationsMinutes: [],
    };
  }

  const coordStr = waypoints.map((p) => `${p.lng},${p.lat}`).join(';');
  const url = `https://router.project-osrm.org/route/v1/driving/${coordStr}?overview=full&geometries=geojson`;

  try {
    const res = await fetchWithTimeout(url, {}, 5500);
    if (res.ok) {
      const data = (await res.json()) as {
        code: string;
        routes?: Array<{
          distance: number;
          duration: number;
          geometry: { coordinates: [number, number][] };
          legs?: Array<{ duration: number }>;
        }>;
      };

      if (data.code === 'Ok' && data.routes && data.routes.length > 0) {
        const best = data.routes[0];
        return {
          coordinates: best.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
          distanceKm: Number((best.distance / 1000).toFixed(1)),
          durationMinutes: Math.max(1, Math.round(best.duration / 60)),
          legDurationsMinutes: (best.legs || []).map((l) => Math.max(1, Math.round(l.duration / 60))),
        };
      }
    }
  } catch {
    // Fallback below if OSRM is temporarily unreachable
  }

  return {
    coordinates: waypoints.map((w) => [w.lat, w.lng]),
    distanceKm: 0,
    durationMinutes: 0,
    legDurationsMinutes: waypoints.slice(1).map(() => 10),
  };
}
