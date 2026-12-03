import React, { useEffect, useRef } from 'react';
import { Marker, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import { useTheme } from '../context/ThemeContext';

const chipIcon = (variant: string, html: string) =>
  L.divIcon({
    className: 'cr-marker',
    html: `<div class="cr-chip cr-chip--${variant}">${html}</div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
    popupAnchor: [0, -16],
  });

export const startIcon = chipIcon('start', 'Start');
export const campusIcon = chipIcon('campus', 'Mapúa Intramuros');
export const driverIcon = chipIcon('driver', '<span class="cr-pulse"></span>Driver live');

function getInitials(name?: string): string {
  if (!name) return 'R';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'R';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');
}

/**
 * Pulsing emerald-green live passenger beacon so drivers can spot each waiting
 * rider's real-time location relative to their pick-up landmark.
 */
export const liveRiderIcon = (name?: string) => {
  const initials = getInitials(name);
  const safeFirst = (name || 'Rider').split(/\s+/)[0].replace(/[<>&"']/g, '');
  return L.divIcon({
    className: 'cr-marker',
    html: `
      <div class="cr-live-rider" aria-label="${safeFirst} live location">
        <span class="cr-live-rider__ring"></span>
        <span class="cr-live-rider__core">${initials}</span>
        <span class="cr-live-rider__tag">${safeFirst}</span>
      </div>
    `,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
    popupAnchor: [0, -24],
  });
};

export const riderIcon = liveRiderIcon('Rider');

export interface StopIconOptions {
  waitingCount?: number;
  isNext?: boolean;
  completed?: boolean;
}

/**
 * Numbered pick-up stop marker with optional active-next halo, waiting rider count pill,
 * and completed checkmark state.
 */
export const stopIcon = (num: number, options?: StopIconOptions) => {
  const waitingCount = options?.waitingCount ?? 0;
  const isNext = Boolean(options?.isNext);
  const completed = Boolean(options?.completed);
  const stateClass = completed ? 'cr-stop--done' : isNext ? 'cr-stop--next' : '';
  const inner = completed
    ? `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`
    : String(num);
  const badge =
    waitingCount > 0 && !completed
      ? `<span class="cr-stop-badge">${waitingCount}</span>`
      : '';

  return L.divIcon({
    className: 'cr-marker',
    html: `<div class="cr-stop ${stateClass}">${inner}${badge}</div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
    popupAnchor: [0, -18],
  });
};

/**
 * Top-down Cardinal Red car SVG marker rotated to match road heading.
 */
export const createCarIcon = (headingDeg = 0) =>
  L.divIcon({
    className: 'cr-car-marker',
    html: `
      <div style="position:relative;width:46px;height:46px;display:flex;align-items:center;justify-content:center;">
        <div style="position:absolute;inset:2px;border-radius:9999px;background:rgba(143,22,29,0.34);animation:ping 1.8s cubic-bezier(0,0,0.2,1) infinite;"></div>
        <div style="transform:rotate(${Math.round(headingDeg)}deg);transition:transform 280ms ease-out;filter:drop-shadow(0 4px 10px rgba(0,0,0,0.55));">
          <svg width="34" height="34" viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect x="9" y="3" width="18" height="30" rx="6.5" fill="#8F161D" stroke="#F5F5F7" stroke-width="2"/>
            <path d="M12 11.5C12 9.8 13.5 8.5 18 8.5C22.5 8.5 24 9.8 24 11.5L23.2 15.2H12.8L12 11.5Z" fill="#0A0909"/>
            <rect x="13" y="16.5" width="10" height="7" rx="2" fill="#5C0D12"/>
            <path d="M13 24.5H23L23.6 27.5C23.6 28.4 22.8 29 21.8 29H14.2C13.2 29 12.4 28.4 12.4 27.5L13 24.5Z" fill="#181515"/>
            <rect x="11.5" y="4.8" width="3.5" height="2" rx="1" fill="#FFD60A"/>
            <rect x="21" y="4.8" width="3.5" height="2" rx="1" fill="#FFD60A"/>
          </svg>
        </div>
      </div>
    `,
    iconSize: [46, 46],
    iconAnchor: [23, 23],
    popupAnchor: [0, -23],
  });

function computeBearingDeg(from: [number, number], to: [number, number]): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const lat1 = toRad(from[0]);
  const lat2 = toRad(to[0]);
  const dLng = toRad(to[1] - from[1]);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

interface SmoothCarMarkerProps {
  position: [number, number];
  heading?: number | null;
  driverName: string;
  updatedAt: string;
  durationMs?: number;
}

export const SmoothCarMarker: React.FC<SmoothCarMarkerProps> = ({
  position,
  heading,
  driverName,
  updatedAt,
  durationMs = 950,
}) => {
  const markerRef = useRef<L.Marker | null>(null);
  const prevPosRef = useRef<[number, number]>(position);
  const headingRef = useRef<number>(heading ?? 0);
  const animRef = useRef<number | null>(null);

  useEffect(() => {
    const marker = markerRef.current;
    if (!marker) return;

    const from = prevPosRef.current;
    const to = position;

    const movedEnough = Math.abs(to[0] - from[0]) > 1e-6 || Math.abs(to[1] - from[1]) > 1e-6;
    if (!movedEnough) {
      if (typeof heading === 'number' && !Number.isNaN(heading) && Math.abs(heading - headingRef.current) > 2) {
        headingRef.current = heading;
        marker.setIcon(createCarIcon(heading));
      }
      return;
    }

    const nextHeading =
      typeof heading === 'number' && !Number.isNaN(heading)
        ? heading
        : computeBearingDeg(from, to);
    headingRef.current = nextHeading;
    marker.setIcon(createCarIcon(nextHeading));

    if (animRef.current !== null) cancelAnimationFrame(animRef.current);

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion || durationMs <= 0) {
      marker.setLatLng(to);
      prevPosRef.current = to;
      return;
    }

    const startTime = performance.now();
    const animate = (now: number) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      const ease = 1 - Math.pow(1 - t, 3);
      const lat = from[0] + (to[0] - from[0]) * ease;
      const lng = from[1] + (to[1] - from[1]) * ease;
      marker.setLatLng([lat, lng]);
      prevPosRef.current = [lat, lng];

      if (t < 1) {
        animRef.current = requestAnimationFrame(animate);
      } else {
        prevPosRef.current = to;
        animRef.current = null;
      }
    };

    animRef.current = requestAnimationFrame(animate);
    return () => {
      if (animRef.current !== null) cancelAnimationFrame(animRef.current);
    };
  }, [position[0], position[1], heading, durationMs]);

  return (
    <Marker
      ref={markerRef}
      position={prevPosRef.current}
      icon={createCarIcon(headingRef.current)}
      zIndexOffset={600}
    >
      <Popup>
        <div className="text-xs">
          <strong>{driverName}</strong> (Driver Live)
          <br />
          Updated {new Date(updatedAt).toLocaleTimeString()}
        </div>
      </Popup>
    </Marker>
  );
};

/**
 * Gently keeps the camera centered on the driver's vehicle during Active Drive Mode,
 * yielding immediately when the driver manually pans the map.
 */
export const FollowCarController: React.FC<{
  position: [number, number] | null;
  enabled: boolean;
  recenterSignal?: number;
  onUserDrag?: () => void;
}> = ({ position, enabled, recenterSignal = 0, onUserDrag }) => {
  const map = useMap();

  useMapEvents({
    dragstart() {
      onUserDrag?.();
    },
  });

  useEffect(() => {
    if (!enabled || !position) return;
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const currentZoom = map.getZoom();
    map.panTo(position, { animate: !prefersReducedMotion, duration: prefersReducedMotion ? 0 : 0.65 });
    if (currentZoom < 14) {
      map.setZoom(15, { animate: !prefersReducedMotion });
    }
  }, [enabled, position?.[0], position?.[1], recenterSignal, map]);

  return null;
};

export const BaseTiles: React.FC = () => {
  const { resolved } = useTheme();
  const isDark = resolved === 'dark';
  const cartoKey = (import.meta.env.VITE_CARTO_API_KEY as string | undefined)?.trim();

  if (cartoKey) {
    const cartoUrl = isDark
      ? `https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png?key=${encodeURIComponent(cartoKey)}`
      : `https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png?key=${encodeURIComponent(cartoKey)}`;

    return (
      <TileLayer
        key={`carto-${resolved}`}
        attribution="&copy; OpenStreetMap contributors &copy; CARTO"
        url={cartoUrl}
        subdomains="abcd"
        maxZoom={20}
      />
    );
  }

  const baseUrl = isDark
    ? 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}'
    : 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}';

  const labelsUrl = isDark
    ? 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}'
    : 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}';

  return (
    <>
      <TileLayer
        key={`esri-${resolved}-base`}
        attribution="Tiles &copy; Esri"
        url={baseUrl}
        maxNativeZoom={16}
        maxZoom={19}
      />
      <TileLayer
        key={`esri-${resolved}-labels`}
        url={labelsUrl}
        maxNativeZoom={16}
        maxZoom={19}
        opacity={0.92}
      />
    </>
  );
};

/** Luminous warm-bone casing under the Cardinal Red trail keeps routes crisp on both Dark and Light maps. */
export const routeStyles = {
  planned: {
    color: '#8E8E93',
    weight: 3.5,
    opacity: 0.45,
    dashArray: '6 8',
    lineCap: 'round' as const,
    lineJoin: 'round' as const,
  },
  casing: { color: '#F5F5F7', weight: 8, opacity: 0.85, lineCap: 'round' as const, lineJoin: 'round' as const },
  line: { color: '#8F161D', weight: 5, opacity: 1, lineCap: 'round' as const, lineJoin: 'round' as const },
};
