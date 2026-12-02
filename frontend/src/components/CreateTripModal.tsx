import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, Marker, Polyline, Popup, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CalendarClock,
  Car,
  Check,
  CheckCircle2,
  Clock,
  Crosshair,
  History,
  Loader2,
  Lock,
  MapPin,
  Minus,
  Navigation,
  Plus,
  Route,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { MAPUA_INTRAMUROS_COORDS } from '../types';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../services/api';
import { fetchRoadRoute, GeoPlace, reverseGeocode } from '../services/geo';
import { estimateRoadDistanceKm, getTicketTierByDistance } from '../config/ticketTiers';
import { BaseTiles, campusIcon, routeStyles, startIcon, stopIcon } from './MapKit';
import { HelpTooltip, Pill, SheetHandle, Spinner, btn, inputCls } from './ui';
import { TicketBadge, TicketTierLegend } from './TicketBadge';
import { DateTimePicker } from './DateTimePicker';
import { LocationSearchField } from './LocationSearchField';

const LAST_ROUTE_KEY_PREFIX = 'cardiride_last_route_v1';

function getLastRouteKey(userId?: string | null): string {
  return userId ? `${LAST_ROUTE_KEY_PREFIX}:${userId}` : LAST_ROUTE_KEY_PREFIX;
}

type WizardStep = 1 | 2 | 3;

interface DraftPickup {
  label: string;
  address: string;
  lat: number;
  lng: number;
  estimatedOffsetMinutes: number;
  reason?: string;
}

interface SavedRouteDraft {
  origin: GeoPlace;
  pickups: DraftPickup[];
  totalSeats: number;
  notes: string;
}

interface SuggestedPickupResponse {
  suggestions: Array<{
    label: string;
    address: string;
    lat: number;
    lng: number;
    estimatedOffsetMinutes: number;
    source: 'POPULAR_HISTORY' | 'DRIVER_HISTORY' | 'TRANSIT_HUB';
    reason: string;
    distanceFromRouteKm: number;
  }>;
  targetStops: number;
  routeDistanceKm: number;
}

interface CreateTripModalProps {
  initialDate?: Date | null;
  onClose: () => void;
  onCreated: () => void;
}

interface CorridorPreset {
  id: string;
  label: string;
  origin: GeoPlace;
  pickups: DraftPickup[];
}

const CORRIDOR_PRESETS: CorridorPreset[] = [
  {
    id: 'north-edsa',
    label: 'SM North EDSA',
    origin: {
      name: 'SM City North EDSA',
      address: 'North Ave cor. EDSA, Quezon City',
      lat: 14.6565,
      lng: 121.0305,
    },
    pickups: [
      {
        label: 'Welcome Rotonda',
        address: 'Quezon Ave cor. España Blvd, Manila',
        lat: 14.6182,
        lng: 121.0002,
        estimatedOffsetMinutes: 15,
      },
      {
        label: 'UST España Gate 2',
        address: 'España Blvd, Sampaloc, Manila',
        lat: 14.6095,
        lng: 120.9896,
        estimatedOffsetMinutes: 23,
      },
    ],
  },
  {
    id: 'katipunan',
    label: 'LRT Katipunan',
    origin: {
      name: 'LRT Katipunan Station',
      address: 'Aurora Blvd, Loyola Heights, Quezon City',
      lat: 14.6309,
      lng: 121.0726,
    },
    pickups: [
      {
        label: 'Gateway / Cubao',
        address: 'Aurora Blvd, Cubao, Quezon City',
        lat: 14.6225,
        lng: 121.0531,
        estimatedOffsetMinutes: 9,
      },
      {
        label: 'SM Sta. Mesa / V. Mapa',
        address: 'R. Magsaysay Blvd, Sta. Mesa, Manila',
        lat: 14.6041,
        lng: 121.0185,
        estimatedOffsetMinutes: 20,
      },
    ],
  },
  {
    id: 'alabang',
    label: 'Alabang / Taft',
    origin: {
      name: 'Alabang Town Center',
      address: 'Alabang–Zapote Rd, Muntinlupa',
      lat: 14.4241,
      lng: 121.0289,
    },
    pickups: [
      {
        label: 'One Ayala / Makati',
        address: 'Ayala Ave cor. EDSA, Makati',
        lat: 14.557,
        lng: 121.0232,
        estimatedOffsetMinutes: 22,
      },
      {
        label: 'LRT Gil Puyat / Taft',
        address: 'Taft Ave cor. Gil Puyat, Pasay',
        lat: 14.5542,
        lng: 120.9972,
        estimatedOffsetMinutes: 31,
      },
    ],
  },
  {
    id: 'monumento',
    label: 'Monumento',
    origin: {
      name: 'LRT Monumento',
      address: 'Rizal Ave Ext, Caloocan',
      lat: 14.6544,
      lng: 120.9839,
    },
    pickups: [
      {
        label: 'LRT Blumentritt',
        address: 'Rizal Ave cor. Blumentritt, Manila',
        lat: 14.6227,
        lng: 120.9829,
        estimatedOffsetMinutes: 14,
      },
    ],
  },
];

const QUICK_NOTES = [
  'Hazard lights on at pick-up',
  'Waiting near main footbridge',
  'Curbside loading bay',
  'Message me once outside',
];

function MapClickPicker({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({
    click(e) {
      onPick(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
}

function FitRouteBounds({ coords }: { coords: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (coords.length >= 2) {
      map.fitBounds(L.latLngBounds(coords), { padding: [36, 36], maxZoom: 15 });
    }
  }, [coords, map]);
  return null;
}

function toLocalDatetimeValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

interface QuickDepartureSlot {
  id: string;
  label: string;
  sublabel: string;
  localValue: string;
}

function buildQuickDepartureSlots(): QuickDepartureSlot[] {
  const now = new Date();
  const minAllowedMs = now.getTime() + 12.15 * 60 * 60 * 1000;

  const makeSlot = (hour: number, minute: number, idPrefix: string): QuickDepartureSlot => {
    const d = new Date(now);
    d.setDate(d.getDate() + 1);
    d.setHours(hour, minute, 0, 0);
    if (d.getTime() < minAllowedMs) {
      d.setDate(d.getDate() + 1);
    }
    const isTomorrow =
      d.getDate() === new Date(now.getTime() + 24 * 3600 * 1000).getDate();
    const dayTag = isTomorrow
      ? 'Tomorrow'
      : d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    const timeTag = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    return {
      id: `${idPrefix}-${hour}-${minute}`,
      label: `${dayTag} ${timeTag}`,
      sublabel: d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }),
      localValue: toLocalDatetimeValue(d),
    };
  };

  return [
    makeSlot(7, 0, 'morning-7'),
    makeSlot(8, 30, 'morning-830'),
    makeSlot(13, 0, 'afternoon-1'),
  ];
}

function loadLastRoute(userId?: string | null): SavedRouteDraft | null {
  try {
    const raw = localStorage.getItem(getLastRouteKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedRouteDraft;
    if (parsed?.origin?.name && Array.isArray(parsed.pickups) && parsed.pickups.length > 0) {
      return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

export const CreateTripModal: React.FC<CreateTripModalProps> = ({
  initialDate = null,
  onClose,
  onCreated,
}) => {
  const { user } = useAuth();
  const quickSlots = useMemo(() => buildQuickDepartureSlots(), []);
  const lastRoute = useMemo(() => loadLastRoute(user?.id), [user?.id]);

  const seededSchedule = useMemo(() => {
    const safeInitialDate =
      initialDate instanceof Date && !Number.isNaN(initialDate.getTime())
        ? initialDate
        : null;
    if (!safeInitialDate) {
      return { quickId: quickSlots[0].id, localValue: quickSlots[0].localValue };
    }
    const candidate = new Date(
      safeInitialDate.getFullYear(),
      safeInitialDate.getMonth(),
      safeInitialDate.getDate(),
      7,
      0,
      0,
      0
    );
    const minMs = Date.now() + 12.25 * 60 * 60 * 1000;
    if (candidate.getTime() < minMs) {
      const clamped = new Date(minMs);
      clamped.setMinutes(Math.ceil(clamped.getMinutes() / 15) * 15, 0, 0);
      return { quickId: 'CUSTOM', localValue: toLocalDatetimeValue(clamped) };
    }
    return { quickId: 'CUSTOM', localValue: toLocalDatetimeValue(candidate) };
  }, [initialDate, quickSlots]);

  const defaultSeats = Math.min(8, Math.max(1, Number(user?.vehicle_seat_capacity || 4)));

  const [step, setStep] = useState<WizardStep>(1);

  // Slidable 3-Step Segmented Stepper Scrubbing State
  const stepperTrackRef = useRef<HTMLDivElement | null>(null);
  const [stepScrubRatio, setStepScrubRatio] = useState<number | null>(null);
  const stepPointerDownRef = useRef<{ pointerId: number; startX: number; dragging: boolean } | null>(null);
  const stepLastHoverRef = useRef<WizardStep>(1);
  const stepSuppressClickUntilRef = useRef<number>(0);

  // Step 1 — Where & Seats
  const [origin, setOrigin] = useState<GeoPlace>(CORRIDOR_PRESETS[0].origin);
  const [originQuery, setOriginQuery] = useState(CORRIDOR_PRESETS[0].origin.name);
  const [pickupQuery, setPickupQuery] = useState('');
  const [pickups, setPickups] = useState<DraftPickup[]>(CORRIDOR_PRESETS[0].pickups);
  const [totalSeats, setTotalSeats] = useState<number>(defaultSeats);
  const [mapPinMode, setMapPinMode] = useState<'PICKUP' | 'START'>('PICKUP');
  const [resolvingPin, setResolvingPin] = useState(false);

  // Step 2 — When
  const [selectedQuickId, setSelectedQuickId] = useState<string>(seededSchedule.quickId);
  const [departureLocal, setDepartureLocal] = useState<string>(seededSchedule.localValue);
  const [notes, setNotes] = useState<string>(
    user?.vehicle_color && user?.vehicle_make
      ? `${user.vehicle_color} ${user.vehicle_make}${user.vehicle_model ? ` ${user.vehicle_model}` : ''} · Hazard lights on`
      : ''
  );

  // Routing & Tier state
  const [roadCoords, setRoadCoords] = useState<[number, number][]>([
    [CORRIDOR_PRESETS[0].origin.lat, CORRIDOR_PRESETS[0].origin.lng],
    ...CORRIDOR_PRESETS[0].pickups.map((p) => [p.lat, p.lng] as [number, number]),
    MAPUA_INTRAMUROS_COORDS,
  ]);
  const [routeDistanceKm, setRouteDistanceKm] = useState<number>(0);
  const [routeDurationMin, setRouteDurationMin] = useState<number>(34);
  const [loadingRoute, setLoadingRoute] = useState(false);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const [suggesting, setSuggesting] = useState(false);
  const [suggestNote, setSuggestNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const fallbackKm = useMemo(
    () =>
      estimateRoadDistanceKm(
        { lat: origin.lat, lng: origin.lng },
        { lat: MAPUA_INTRAMUROS_COORDS[0], lng: MAPUA_INTRAMUROS_COORDS[1] }
      ),
    [origin.lat, origin.lng]
  );
  const effectiveKm = routeDistanceKm > 0 ? routeDistanceKm : fallbackKm;
  const computedTier = getTicketTierByDistance(effectiveKm);

  // Live 12-hour advance validation
  const scheduleCheck = useMemo(() => {
    const dep = new Date(departureLocal);
    if (Number.isNaN(dep.getTime())) {
      return { valid: false, hoursAhead: 0, label: 'Choose a valid departure date and time.' };
    }
    const diffMs = dep.getTime() - nowTick;
    const hoursAhead = diffMs / (1000 * 60 * 60);
    if (hoursAhead < 12) {
      return {
        valid: false,
        hoursAhead,
        label: 'Must be scheduled at least 12 hours ahead so riders can pre-book.',
      };
    }
    const wholeHrs = Math.floor(hoursAhead);
    const remMin = Math.round((hoursAhead - wholeHrs) * 60);
    return {
      valid: true,
      hoursAhead,
      label: `Scheduled ${wholeHrs}h ${remMin > 0 ? `${remMin}m ` : ''}from now · Meets the 12-hour pre-booking window.`,
    };
  }, [departureLocal, nowTick]);

  // Snap route along real Manila roads via OSRM
  const pickupSignature = pickups.map((p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`).join('|');
  useEffect(() => {
    let active = true;
    const waypoints = [
      { lat: origin.lat, lng: origin.lng },
      ...pickups.map((p) => ({ lat: p.lat, lng: p.lng })),
      { lat: MAPUA_INTRAMUROS_COORDS[0], lng: MAPUA_INTRAMUROS_COORDS[1] },
    ];
    // Reset stale route distance so if OSRM times out after origin changes, fallbackKm is always accurate
    setRouteDistanceKm(0);
    setLoadingRoute(true);
    fetchRoadRoute(waypoints)
      .then((res) => {
        if (!active) return;
        setRoadCoords(res.coordinates);
        setRouteDistanceKm(res.distanceKm > 0 ? res.distanceKm : 0);
        if (res.durationMinutes > 0) setRouteDurationMin(res.durationMinutes);
        if (res.legDurationsMinutes.length >= pickups.length && pickups.length > 0) {
          let cumulative = 0;
          setPickups((prev) =>
            prev.map((p, idx) => {
              cumulative += res.legDurationsMinutes[idx] || 10;
              return { ...p, estimatedOffsetMinutes: cumulative };
            })
          );
        }
      })
      .finally(() => {
        if (active) setLoadingRoute(false);
      });

    return () => {
      active = false;
    };
  }, [origin.lat, origin.lng, pickups.length, pickupSignature]);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  const applyPreset = (preset: { origin: GeoPlace; pickups: DraftPickup[]; totalSeats?: number; notes?: string }) => {
    setError(null);
    setSuggestNote(null);
    setOrigin(preset.origin);
    setOriginQuery(preset.origin.name);
    setPickups(preset.pickups.map((p) => ({ ...p })));
    if (preset.totalSeats) setTotalSeats(Math.min(8, Math.max(1, preset.totalSeats)));
    if (preset.notes !== undefined) setNotes(preset.notes);
  };

  const handleAutoSuggest = async () => {
    setError(null);
    setSuggestNote(null);
    setSuggesting(true);
    try {
      const res = await apiRequest<SuggestedPickupResponse>('/trips/suggest-pickups', {
        method: 'POST',
        body: JSON.stringify({
          tripDirection: 'TO_CAMPUS',
          originLat: origin.lat,
          originLng: origin.lng,
          totalSeats,
        }),
      });
      if (res.suggestions.length === 0) {
        setSuggestNote('No corridor stops matched automatically. Tap the map or search to drop stops.');
        return;
      }
      setPickups(
        res.suggestions.map((s) => ({
          label: s.label,
          address: s.address,
          lat: s.lat,
          lng: s.lng,
          estimatedOffsetMinutes: s.estimatedOffsetMinutes,
          reason: s.reason,
        }))
      );
      setSuggestNote(
        `Matched ${res.suggestions.length} ordered stop${res.suggestions.length > 1 ? 's' : ''} (${res.routeDistanceKm} km route).`
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSuggesting(false);
    }
  };

  const handleMapClick = async (lat: number, lng: number) => {
    setResolvingPin(true);
    setError(null);
    try {
      const place = await reverseGeocode(lat, lng);
      if (mapPinMode === 'START') {
        setOrigin(place);
        setOriginQuery(place.name);
        setMapPinMode('PICKUP');
      } else {
        if (pickups.length >= 10) {
          setError('You can add up to 10 pick-up stops per trip.');
          return;
        }
        setPickups((prev) =>
          prev.length >= 10
            ? prev
            : [
                ...prev,
                {
                  label: place.name,
                  address: place.address,
                  lat: place.lat,
                  lng: place.lng,
                  estimatedOffsetMinutes: (prev.length + 1) * 10,
                },
              ]
        );
      }
    } finally {
      setResolvingPin(false);
    }
  };

  const handleAddPickupFromSearch = (place: GeoPlace) => {
    setError(null);
    if (pickups.length >= 10) {
      setError('You can add up to 10 pick-up stops per trip.');
      return;
    }
    setPickups((prev) =>
      prev.length >= 10
        ? prev
        : [
            ...prev,
            {
              label: place.name,
              address: place.address,
              lat: place.lat,
              lng: place.lng,
              estimatedOffsetMinutes: (prev.length + 1) * 10,
            },
          ]
    );
    setPickupQuery('');
  };

  const updatePickupLabel = (idx: number, value: string) => {
    setPickups((prev) => prev.map((p, i) => (i === idx ? { ...p, label: value } : p)));
  };

  const movePickup = (idx: number, delta: -1 | 1) => {
    setPickups((prev) => {
      const target = idx + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const removePickup = (idx: number) => {
    if (pickups.length <= 1) {
      setError('Keep at least one along-the-way pick-up stop so riders can book.');
      return;
    }
    setPickups((prev) => prev.filter((_, i) => i !== idx));
  };

  const canAdvanceFromStep1 = origin.name.trim().length >= 2 && pickups.length > 0 && totalSeats >= 1;
  const canAdvanceFromStep2 = scheduleCheck.valid;

  const goNext = () => {
    setError(null);
    if (step === 1) {
      if (!canAdvanceFromStep1) {
        setError('Choose a starting point and at least one pick-up stop before continuing.');
        return;
      }
      setStep(2);
      return;
    }
    if (step === 2) {
      if (!canAdvanceFromStep2) {
        setError(scheduleCheck.label);
        return;
      }
      setStep(3);
    }
  };

  const handlePublish = async () => {
    setError(null);
    if (!scheduleCheck.valid) {
      setError(scheduleCheck.label);
      setStep(2);
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest('/trips', {
        method: 'POST',
        body: JSON.stringify({
          tripDirection: 'TO_CAMPUS',
          originName: origin.name.trim(),
          originLat: origin.lat,
          originLng: origin.lng,
          departureTime: new Date(departureLocal).toISOString(),
          totalSeats,
          ticketCost: computedTier.ticketCost,
          notes: notes.trim() || undefined,
          pickupPoints: pickups.map(({ label, address, lat, lng, estimatedOffsetMinutes }) => ({
            label: label.trim() || 'Pick-up Stop',
            address: address.trim() || label.trim(),
            lat,
            lng,
            estimatedOffsetMinutes,
          })),
        }),
      });
      try {
        const draft: SavedRouteDraft = { origin, pickups, totalSeats, notes };
        localStorage.setItem(getLastRouteKey(user?.id), JSON.stringify(draft));
      } catch {
        // ignore quota
      }
      onCreated();
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const formattedDeparture = useMemo(() => {
    const d = new Date(departureLocal);
    if (Number.isNaN(d.getTime())) return { date: 'Not set', time: '--' };
    return {
      date: d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }),
      time: d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }),
    };
  }, [departureLocal]);

  const wizardSteps: Array<{ id: WizardStep; label: string }> = [
    { id: 1, label: 'Where' },
    { id: 2, label: 'When' },
    { id: 3, label: 'Confirm' },
  ];

  const maxReachableStep: WizardStep = !canAdvanceFromStep1 ? 1 : !canAdvanceFromStep2 ? 2 : 3;

  const computeStepRatioFromClientX = (clientX: number): { ratio: number; targetStep: WizardStep } => {
    const el = stepperTrackRef.current;
    if (!el) return { ratio: step - 1, targetStep: step };
    const rect = el.getBoundingClientRect();
    const pad = 4;
    const innerWidth = Math.max(1, rect.width - pad * 2);
    const segW = innerWidth / 3;
    const relX = clientX - rect.left - pad - segW / 2;
    const maxIndex = maxReachableStep - 1;
    const rawRatio = Math.max(0, Math.min(maxIndex, relX / segW));
    const snapped = (Math.round(rawRatio) + 1) as WizardStep;
    return { ratio: rawRatio, targetStep: Math.min(maxReachableStep, Math.max(1, snapped)) as WizardStep };
  };

  const handleStepperPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    stepPointerDownRef.current = { pointerId: e.pointerId, startX: e.clientX, dragging: false };
    stepLastHoverRef.current = step;
  };

  const handleStepperPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = stepPointerDownRef.current;
    if (!state || state.pointerId !== e.pointerId) return;
    if (!state.dragging && Math.abs(e.clientX - state.startX) > 6) {
      state.dragging = true;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
    if (!state.dragging) return;
    const { ratio, targetStep } = computeStepRatioFromClientX(e.clientX);
    setStepScrubRatio(ratio);
    if (targetStep !== stepLastHoverRef.current) {
      stepLastHoverRef.current = targetStep;
      try {
        navigator.vibrate?.(8);
      } catch {
        // ignore
      }
    }
  };

  const handleStepperPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = stepPointerDownRef.current;
    if (!state || state.pointerId !== e.pointerId) return;
    const wasDragging = state.dragging;
    stepPointerDownRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setStepScrubRatio(null);
    if (wasDragging) {
      stepSuppressClickUntilRef.current = Date.now() + 250;
      const { targetStep } = computeStepRatioFromClientX(e.clientX);
      setError(null);
      setStep(targetStep);
    }
  };

  const visualStepRatio = stepScrubRatio !== null ? stepScrubRatio : step - 1;
  const visualHoveredStep = (Math.round(visualStepRatio) + 1) as WizardStep;

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-md animate-overlay-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-trip-title"
    >
      <div
        className="flex min-h-full items-end justify-center sm:items-center sm:p-5"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="flex max-h-[94dvh] w-full max-w-5xl flex-col overflow-hidden rounded-t-[28px] border border-[var(--hig-separator)] bg-hig-elevated shadow-hig-sheet animate-sheet-in sm:rounded-[24px]">
          <SheetHandle />

          {/* Modal Header */}
          <div className="flex items-start justify-between gap-4 border-b border-[var(--hig-separator)] px-5 pb-3 pt-1.5 sm:px-6 sm:py-4">
            <div className="min-w-0">
              <h2 id="create-trip-title" className="hig-title-2 text-[20px] text-hig-label sm:text-[22px]">
                Post a CardiRide
              </h2>
              <p className="mt-0.5 text-[13px] text-slate-500">
                {step === 1
                  ? 'Set your starting point, along-the-way stops, and available seats.'
                  : step === 2
                    ? 'Pick your departure time at least 12 hours ahead.'
                    : 'Review your route, distance ticket tier, and publish.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-500 transition hover:bg-surface-2 hover:text-hig-label"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Slidable 3-Step Progress Indicator (1. Where -> 2. When -> 3. Confirm) */}
          <nav
            aria-label="Trip creation progress"
            className="border-b border-[var(--hig-separator)] bg-surface-2/70 px-4 py-2.5 sm:px-6"
          >
            <div
              ref={stepperTrackRef}
              onPointerDown={handleStepperPointerDown}
              onPointerMove={handleStepperPointerMove}
              onPointerUp={handleStepperPointerUp}
              onPointerCancel={handleStepperPointerUp}
              style={{ touchAction: 'pan-y' }}
              className="relative mx-auto grid max-w-lg select-none grid-cols-3 rounded-full border border-[var(--hig-separator)] bg-surface-2/90 p-1"
            >
              {/* Smooth Sliding Glass / Elevated Thumb Pill */}
              <div
                aria-hidden
                style={{
                  transform: `translate3d(${visualStepRatio * 100}%, 0, 0) scale(${stepScrubRatio !== null ? 1.03 : 1})`,
                  transition:
                    stepScrubRatio !== null
                      ? 'transform 60ms linear, box-shadow 180ms ease'
                      : 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 200ms ease',
                }}
                className={`pointer-events-none absolute inset-y-1 left-1 w-[calc((100%-8px)/3)] rounded-full bg-hig-elevated ring-1 ring-inset ring-[var(--hig-separator)] ${
                  stepScrubRatio !== null ? 'shadow-hig-sheet' : 'shadow-thumb'
                }`}
              />

              {wizardSteps.map((s) => {
                const isActive = visualHoveredStep === s.id;
                const isDone = step > s.id;
                const canJump = s.id <= maxReachableStep;
                return (
                  <button
                    key={s.id}
                    type="button"
                    disabled={!canJump && !isActive}
                    onClick={() => {
                      if (Date.now() < stepSuppressClickUntilRef.current) return;
                      if (canJump) {
                        setError(null);
                        setStep(s.id);
                      }
                    }}
                    aria-current={step === s.id ? 'step' : undefined}
                    className={`relative z-10 flex min-h-[42px] w-full items-center justify-center gap-2 rounded-full px-2.5 text-[13px] font-semibold transition-colors ${
                      isActive
                        ? 'cursor-grab text-hig-label active:cursor-grabbing'
                        : isDone
                          ? 'cursor-pointer text-emerald-700 hover:text-hig-label dark:text-[#30D158]'
                          : canJump
                            ? 'cursor-pointer text-slate-500 hover:text-hig-label'
                            : 'cursor-not-allowed text-slate-400'
                    }`}
                  >
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-bold transition-colors ${
                        isDone && !isActive
                          ? 'bg-emerald-600 text-white'
                          : isActive
                            ? 'bg-hig-accent-fill text-white'
                            : 'bg-surface-3 text-slate-500'
                      }`}
                    >
                      {isDone && !isActive ? <Check className="h-3.5 w-3.5" strokeWidth={2.6} /> : s.id}
                    </span>
                    <span className="truncate">{s.label}</span>
                  </button>
                );
              })}
            </div>
          </nav>

          {/* Scrollable Step Body */}
          <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6">
            {error && (
              <div
                role="alert"
                className="mb-4 flex items-start gap-2 rounded-[14px] border border-rose-500/35 bg-rose-50 px-3.5 py-2.5 text-[13px] font-medium text-rose-800 dark:bg-rose-500/15 animate-fade-in"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* ============ STEP 1: WHERE & SEATS ============ */}
            {step === 1 && (
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                {/* Interactive Map Canvas (first on mobile, sticky right 6 cols on lg) */}
                <div className="order-first space-y-2.5 lg:sticky lg:top-0 lg:order-last lg:col-span-6 lg:self-start">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                    <div className="flex items-center gap-1.5 font-semibold text-hig-label">
                      <MapPin className="h-4 w-4 text-hig-accent" />
                      <span>
                        {mapPinMode === 'START'
                          ? 'Tap map to set starting point'
                          : 'Tap map to drop a pick-up stop'}
                      </span>
                    </div>
                    <div className="inline-flex items-center gap-2 rounded-full border border-[var(--hig-separator)] bg-surface-2 px-3 py-1 text-[11.5px] font-semibold tabular-nums text-hig-label">
                      {loadingRoute ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-hig-accent" />
                          Snapping route…
                        </>
                      ) : (
                        <>
                          <Route className="h-3.5 w-3.5 text-hig-gold" />
                          {effectiveKm} km · ~{routeDurationMin} min
                        </>
                      )}
                    </div>
                  </div>

                  <div className="relative h-[200px] overflow-hidden rounded-[20px] border border-[var(--hig-separator)] sm:h-[290px] lg:h-[470px] [&_.leaflet-container]:cursor-crosshair">
                    {resolvingPin && (
                      <div className="pointer-events-none absolute left-1/2 top-3 z-[500] -translate-x-1/2">
                        <span className="hig-glass inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[12px] font-semibold text-hig-label">
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-hig-accent" />
                          Resolving street address…
                        </span>
                      </div>
                    )}
                    <MapContainer center={MAPUA_INTRAMUROS_COORDS} zoom={12} scrollWheelZoom className="h-full w-full">
                      <BaseTiles />
                      <MapClickPicker onPick={handleMapClick} />
                      <FitRouteBounds coords={roadCoords} />

                      {roadCoords.length >= 2 && (
                        <>
                          <Polyline positions={roadCoords} pathOptions={routeStyles.casing} />
                          <Polyline positions={roadCoords} pathOptions={routeStyles.line} />
                        </>
                      )}

                      <Marker position={[origin.lat, origin.lng]} icon={startIcon}>
                        <Popup>
                          <strong>Start:</strong> {origin.name}
                        </Popup>
                      </Marker>

                      {pickups.map((p, idx) => (
                        <Marker key={`${p.lat}-${p.lng}-${idx}`} position={[p.lat, p.lng]} icon={stopIcon(idx + 1)}>
                          <Popup>
                            <strong>
                              Stop {idx + 1}: {p.label}
                            </strong>
                            <div>+{p.estimatedOffsetMinutes} min</div>
                          </Popup>
                        </Marker>
                      ))}

                      <Marker position={MAPUA_INTRAMUROS_COORDS} icon={campusIcon}>
                        <Popup>
                          <strong>Mapúa University Intramuros</strong>
                          <div>658 Muralla St, Intramuros, Manila</div>
                        </Popup>
                      </Marker>
                    </MapContainer>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-[var(--hig-separator)] bg-surface-2 px-3.5 py-2.5 text-[12px]">
                    <span className="inline-flex items-center gap-2 font-medium text-slate-500">
                      Estimated Tier:
                      <TicketBadge color={computedTier.color} size="sm" />
                    </span>
                    <span className="font-semibold tabular-nums text-hig-label">
                      ₱{computedTier.payoutPhp}/seat · Up to ₱{(computedTier.payoutPhp * totalSeats).toLocaleString()}
                    </span>
                  </div>
                </div>

                {/* Left 6 cols: Quick Corridors, Start, Pickups, Locked Campus, Seat Stepper */}
                <div className="space-y-4 lg:col-span-6">
                  {/* Quick-fill corridor & Use Last Route rail */}
                  <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5">
                    {lastRoute && (
                      <button
                        type="button"
                        onClick={() => applyPreset(lastRoute)}
                        className="inline-flex min-h-[38px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-amber-500/40 bg-amber-50 px-3.5 text-[12.5px] font-semibold text-amber-900 transition hover:opacity-90 active:scale-95 dark:bg-amber-500/15 dark:text-[#FFD60A]"
                      >
                        <History className="h-3.5 w-3.5" />
                        Use Last Route
                      </button>
                    )}
                    {CORRIDOR_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyPreset(preset)}
                        className={`inline-flex min-h-[38px] shrink-0 cursor-pointer items-center rounded-full border px-3 text-[12.5px] font-semibold transition active:scale-95 ${
                          origin.name === preset.origin.name
                            ? 'border-hig-accent bg-hig-accent-tint text-hig-accent'
                            : 'border-[var(--hig-separator)] bg-surface-2 text-slate-600 hover:text-hig-label'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>

                  {/* Start Location */}
                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <label htmlFor="wizard-origin" className="flex items-center gap-2 text-[13px] font-semibold text-hig-label">
                          <span className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-500" />
                          Start Location
                        </label>
                        <HelpTooltip
                          title="Start Location"
                          content="Choose where your drive begins. Search for a landmark or tap Pin on Map to place your starting point."
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => setMapPinMode(mapPinMode === 'START' ? 'PICKUP' : 'START')}
                        aria-pressed={mapPinMode === 'START'}
                        className={`inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold transition active:scale-95 ${
                          mapPinMode === 'START'
                            ? 'bg-emerald-600 text-white'
                            : 'border border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        <Crosshair className="h-3.5 w-3.5" />
                        {mapPinMode === 'START' ? 'Tap Map Now' : 'Pin on Map'}
                      </button>
                    </div>
                    <LocationSearchField
                      id="wizard-origin"
                      required
                      value={originQuery}
                      selectedName={origin.name}
                      onChange={setOriginQuery}
                      onSelect={(place) => {
                        setOrigin(place);
                        setOriginQuery(place.name);
                      }}
                      onPinOnMap={() => setMapPinMode('START')}
                      placeholder="Search a mall, LRT station, or street"
                    />
                    <p className="mt-1 truncate text-[12px] text-slate-500">{origin.address}</p>
                  </div>

                  {/* Along-the-Way Pick-Up Points */}
                  <div>
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <label htmlFor="wizard-pickup" className="flex items-center gap-2 text-[13px] font-semibold text-hig-label">
                          <span className="inline-block h-2.5 w-2.5 rounded-full bg-gold-400" />
                          Along-the-Way Pick-Up Points ({pickups.length})
                        </label>
                        <HelpTooltip
                          title="Pick-Up Points"
                          content="Add landmarks along your drive where fellow Mapúans can board. Search, tap the map, or use Auto-Suggest to fill common stops, then use the arrows to set the order."
                        />
                      </div>
                      <button
                        type="button"
                        disabled={suggesting}
                        onClick={handleAutoSuggest}
                        className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full bg-hig-accent-tint px-3 text-[12px] font-semibold text-hig-accent transition hover:opacity-90 disabled:opacity-50"
                      >
                        {suggesting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                        {suggesting ? 'Matching…' : 'Auto-Suggest'}
                      </button>
                    </div>

                    {suggestNote && (
                      <p className="mb-2 text-[12px] font-medium text-emerald-700 dark:text-emerald-300">
                        {suggestNote}
                      </p>
                    )}

                    <LocationSearchField
                      id="wizard-pickup"
                      value={pickupQuery}
                      onChange={setPickupQuery}
                      onSelect={handleAddPickupFromSearch}
                      onPinOnMap={() => setMapPinMode('PICKUP')}
                      anchor={{ lat: origin.lat, lng: origin.lng }}
                      placeholder="Add pick-up landmark, e.g. UST España"
                    />

                    {/* Naturally expanding pick-up stop list (zero nested scrollbars) */}
                    <ul className="mt-2.5 space-y-2">
                      {pickups.map((stop, idx) => (
                        <li
                          key={`${stop.lat}-${stop.lng}-${idx}`}
                          className="rounded-[14px] border border-[var(--hig-separator)] bg-surface-2 p-2.5"
                        >
                          <div className="flex items-center gap-2">
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gold-400 font-mono text-[11px] font-bold text-[#0A0909]">
                              {idx + 1}
                            </span>
                            <input
                              type="text"
                              required
                              aria-label={`Stop ${idx + 1} label`}
                              value={stop.label}
                              onChange={(e) => updatePickupLabel(idx, e.target.value)}
                              className="min-w-0 flex-1 rounded-lg border border-[var(--hig-separator)] bg-hig-elevated px-2.5 py-1.5 text-[13.5px] font-semibold text-hig-label focus:border-hig-accent focus:outline-none"
                            />
                            <span className="shrink-0 font-mono text-[11.5px] font-semibold tabular-nums text-slate-500">
                              +{stop.estimatedOffsetMinutes}m
                            </span>
                            <div className="flex items-center gap-0.5">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => movePickup(idx, -1)}
                                aria-label={`Move stop ${idx + 1} up`}
                                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-slate-500 hover:bg-surface-3 hover:text-hig-label disabled:opacity-25"
                              >
                                <ArrowUp className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === pickups.length - 1}
                                onClick={() => movePickup(idx, 1)}
                                aria-label={`Move stop ${idx + 1} down`}
                                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-slate-500 hover:bg-surface-3 hover:text-hig-label disabled:opacity-25"
                              >
                                <ArrowDown className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={pickups.length <= 1}
                                onClick={() => removePickup(idx)}
                                aria-label={`Remove stop ${idx + 1}`}
                                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-rose-600 hover:bg-rose-500/15 disabled:opacity-25"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                          <div className="mt-1 truncate pl-8 text-[11.5px] text-slate-500">
                            {stop.address}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Fixed Read-Only Destination Badge */}
                  <div className="flex items-center justify-between gap-3 rounded-[16px] border border-[var(--hig-separator)] bg-hig-accent-tint/70 px-3.5 py-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-hig-accent-fill text-white">
                        <Navigation className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-[14px] font-bold text-hig-label">
                          Mapúa University Intramuros
                        </div>
                        <div className="truncate text-[12px] text-slate-500">
                          658 Muralla St, Intramuros · Fixed Destination
                        </div>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded-full bg-hig-elevated/80 px-2.5 py-1 text-[11px] font-semibold text-slate-500">
                        <Lock className="h-3 w-3" />
                        Locked
                      </span>
                      <HelpTooltip
                        title="Fixed Campus Destination"
                        content="All trips finish at Mapúa University Intramuros (658 Muralla St) for consistent, safe campus drop-offs."
                      />
                    </div>
                  </div>

                  {/* Tactile 48px Available Seats Stepper */}
                  <div className="flex items-center justify-between gap-3 rounded-[18px] border border-[var(--hig-separator)] bg-surface-2 px-4 py-3.5">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[14px] font-bold text-hig-label">
                        <Users className="h-4 w-4 text-hig-accent" />
                        Available Seats
                        <HelpTooltip
                          title="Available Seats"
                          content="Choose how many passenger seats to offer (1–8). Each rider's tickets are held safely in escrow until you arrive at Mapúa Intramuros."
                        />
                      </div>
                      <div className="mt-1 flex items-center gap-2">
                        <div className="flex items-center gap-1" aria-hidden>
                          {Array.from({ length: totalSeats }).map((_, idx) => (
                            <span
                              key={idx}
                              className="h-2.5 w-2.5 rounded-full bg-hig-accent-fill"
                            />
                          ))}
                        </div>
                        <span className="text-[12px] text-slate-500">
                          {user?.vehicle_seat_capacity
                            ? `Vehicle default: ${user.vehicle_seat_capacity}`
                            : '1 to 8 seats'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        disabled={totalSeats <= 1}
                        onClick={() => setTotalSeats((s) => Math.max(1, s - 1))}
                        aria-label="Decrease available seats"
                        className="inline-flex h-12 w-12 cursor-pointer items-center justify-center rounded-full border border-[var(--hig-separator)] bg-hig-elevated text-hig-label shadow-sm transition hover:bg-surface-3 active:scale-95 disabled:opacity-35"
                      >
                        <Minus className="h-5 w-5" />
                      </button>
                      <span
                        aria-live="polite"
                        className="w-7 text-center font-display text-[22px] font-bold tabular-nums text-hig-label"
                      >
                        {totalSeats}
                      </span>
                      <button
                        type="button"
                        disabled={totalSeats >= 8}
                        onClick={() => setTotalSeats((s) => Math.min(8, s + 1))}
                        aria-label="Increase available seats"
                        className="inline-flex h-12 w-12 cursor-pointer items-center justify-center rounded-full border border-[var(--hig-separator)] bg-hig-elevated text-hig-label shadow-sm transition hover:bg-surface-3 active:scale-95 disabled:opacity-35"
                      >
                        <Plus className="h-5 w-5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ============ STEP 2: WHEN (DATE & TIME) ============ */}
            {step === 2 && (
              <div className="mx-auto max-w-xl space-y-5">
                {/* Live 12-Hour Advance Validation Banner */}
                <div
                  role="status"
                  className={`flex items-start gap-3 rounded-[18px] border px-4 py-3.5 text-[13.5px] font-medium ${
                    scheduleCheck.valid
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                      : 'border-amber-500/40 bg-amber-50 text-amber-900 dark:bg-amber-500/15 dark:text-[#FFD60A]'
                  }`}
                >
                  {scheduleCheck.valid ? (
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
                  )}
                  <div>
                    <div className="font-bold">
                      {scheduleCheck.valid ? 'Advance Booking Window Valid' : 'Minimum 12-Hour Notice Required'}
                    </div>
                    <p className="mt-0.5 text-[12.5px] opacity-90">{scheduleCheck.label}</p>
                  </div>
                </div>

                {/* Quick-Pick Departure Chips */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] font-semibold text-hig-label">Quick-Pick Departure</span>
                    <HelpTooltip
                      title="12-Hour Advance Window"
                      content="Trips must be posted at least 12 hours ahead so Mapúa riders can reserve seats reliably."
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    {quickSlots.map((slot) => {
                      const active = selectedQuickId === slot.id;
                      return (
                        <button
                          key={slot.id}
                          type="button"
                          onClick={() => {
                            setSelectedQuickId(slot.id);
                            setDepartureLocal(slot.localValue);
                          }}
                          className={`min-h-[56px] cursor-pointer rounded-[16px] border px-3.5 py-2.5 text-left transition active:scale-[0.98] ${
                            active
                              ? 'border-hig-accent bg-hig-accent-tint'
                              : 'border-[var(--hig-separator)] bg-surface-2 hover:bg-surface-3'
                          }`}
                        >
                          <div className="text-[13.5px] font-bold tabular-nums text-hig-label">
                            {slot.label}
                          </div>
                          <div className="text-[12px] text-slate-500">{slot.sublabel}</div>
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => setSelectedQuickId('CUSTOM')}
                      className={`min-h-[56px] cursor-pointer rounded-[16px] border px-3.5 py-2.5 text-left transition active:scale-[0.98] ${
                        selectedQuickId === 'CUSTOM'
                          ? 'border-hig-accent bg-hig-accent-tint'
                          : 'border-[var(--hig-separator)] bg-surface-2 hover:bg-surface-3'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-[13.5px] font-bold text-hig-label">
                        <CalendarClock className="h-4 w-4 text-hig-accent" />
                        Custom Date &amp; Time
                      </div>
                      <div className="text-[12px] text-slate-500">Scroll 12h wheel</div>
                    </button>
                  </div>
                </div>

                {/* Apple HIG Calendar + 12-Hour Cutoff Scroll Wheel Picker */}
                <div className="space-y-1.5">
                  <label htmlFor="wizard-departure" className="text-[13px] font-semibold text-hig-label">
                    Exact Departure Schedule
                  </label>
                  <DateTimePicker
                    id="wizard-departure"
                    value={departureLocal}
                    onChange={(nextVal) => {
                      setDepartureLocal(nextVal);
                      setSelectedQuickId('CUSTOM');
                    }}
                  />
                </div>

                {/* Optional Driver Note + 1-Tap Note Chips */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label htmlFor="wizard-notes" className="text-[13px] font-semibold text-hig-label">
                      Note for Riders (Optional)
                    </label>
                    <HelpTooltip
                      title="Note for Riders"
                      content="Share details that help riders spot you quickly curbside—such as your vehicle color, exact landmark, or hazard lights."
                    />
                  </div>
                  <input
                    id="wizard-notes"
                    type="text"
                    maxLength={240}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Pearl White RAV4 · Hazard lights on by the footbridge"
                    className={inputCls}
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_NOTES.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() =>
                          setNotes((prev) => {
                            const next = prev ? `${prev} · ${chip}` : chip;
                            return next.slice(0, 240);
                          })
                        }
                        className="min-h-[36px] cursor-pointer rounded-full border border-[var(--hig-separator)] bg-surface-2 px-3 text-[12px] font-medium text-slate-600 transition hover:bg-surface-3 hover:text-hig-label"
                      >
                        + {chip}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* ============ STEP 3: SUMMARY & CONFIRMATION ============ */}
            {step === 3 && (
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                {/* Mini Road-Route Map Preview */}
                <div className="space-y-2.5 lg:col-span-5">
                  <div className="flex items-center justify-between text-[12.5px] font-semibold text-slate-500">
                    <span>Route Preview</span>
                    <span className="tabular-nums text-hig-label">
                      {effectiveKm} km · ~{routeDurationMin} min
                    </span>
                  </div>
                  <div className="h-[220px] overflow-hidden rounded-[20px] border border-[var(--hig-separator)] sm:h-[280px] lg:h-[350px]">
                    <MapContainer
                      center={MAPUA_INTRAMUROS_COORDS}
                      zoom={12}
                      zoomControl={false}
                      dragging={false}
                      scrollWheelZoom={false}
                      doubleClickZoom={false}
                      className="h-full w-full"
                    >
                      <BaseTiles />
                      <FitRouteBounds coords={roadCoords} />
                      {roadCoords.length >= 2 && (
                        <>
                          <Polyline positions={roadCoords} pathOptions={routeStyles.casing} />
                          <Polyline positions={roadCoords} pathOptions={routeStyles.line} />
                        </>
                      )}
                      <Marker position={[origin.lat, origin.lng]} icon={startIcon} />
                      {pickups.map((p, idx) => (
                        <Marker key={`prev-${idx}`} position={[p.lat, p.lng]} icon={stopIcon(idx + 1)} />
                      ))}
                      <Marker position={MAPUA_INTRAMUROS_COORDS} icon={campusIcon} />
                    </MapContainer>
                  </div>
                </div>

                {/* Summary Card & Auto-Calculated Distance Ticket Tier */}
                <div className="space-y-4 lg:col-span-7">
                  {/* Auto-Calculated Color-Coded Ticket Tier Highlight */}
                  <div className="rounded-[20px] border border-[var(--hig-separator)] bg-surface-2 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-slate-500">
                        Auto-Calculated Distance Ticket Tier
                        <HelpTooltip
                          title="Distance Ticket Tier"
                          content="Set automatically by your road distance to Mapúa Intramuros: Green (0–5 km · 10 tickets), Blue (5–12 km · 20 tickets), or Gold (12+ km · 35 tickets)."
                        />
                      </span>
                      <TicketTierLegend compact />
                    </div>
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <TicketBadge color={computedTier.color} />
                        <div>
                          <div className="font-display text-[17px] font-bold tabular-nums text-hig-label">
                            {computedTier.ticketCost} tickets / seat
                          </div>
                          <div className="text-[12px] text-slate-500">
                            {computedTier.distanceBracket} · ₱{computedTier.payoutPhp} payout per seat
                          </div>
                        </div>
                      </div>
                      <div className="rounded-[14px] border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-right">
                        <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                          Full Car ({totalSeats} seats)
                        </div>
                        <div className="font-display text-[18px] font-bold tabular-nums text-emerald-800 dark:text-[#30D158]">
                          ₱{(computedTier.payoutPhp * totalSeats).toLocaleString()}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Apple HIG Grouped Trip Details */}
                  <div className="hig-grouped-list">
                    <div className="hig-grouped-row flex items-center justify-between gap-3 px-4 py-3.5">
                      <div className="flex items-center gap-2.5 text-[13px] font-medium text-slate-500">
                        <Clock className="h-4 w-4 text-hig-accent" />
                        Departure
                      </div>
                      <div className="text-right">
                        <div className="font-display text-[15px] font-bold tabular-nums text-hig-label">
                          {formattedDeparture.time} · {formattedDeparture.date}
                        </div>
                      </div>
                    </div>

                    <div className="hig-grouped-row flex items-center justify-between gap-3 px-4 py-3.5">
                      <div className="flex items-center gap-2.5 text-[13px] font-medium text-slate-500">
                        <Users className="h-4 w-4 text-hig-accent" />
                        Seats &amp; Vehicle
                      </div>
                      <div className="text-right text-[13.5px] font-semibold text-hig-label">
                        <span>{totalSeats} open seat{totalSeats > 1 ? 's' : ''}</span>
                        {user?.vehicle_make && (
                          <div className="mt-0.5 flex items-center justify-end gap-1.5 text-[12px] font-normal text-slate-500">
                            <Car className="h-3.5 w-3.5 text-hig-gold" />
                            <span>
                              {user.vehicle_color} {user.vehicle_make} {user.vehicle_model}
                            </span>
                            {user.vehicle_plate_number && (
                              <span className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-hig-label">
                                {user.vehicle_plate_number}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Ordered Route Timeline */}
                    <div className="hig-grouped-row px-4 py-3.5">
                      <div className="mb-2.5 text-[12.5px] font-semibold text-slate-500">
                        Route &amp; Pick-Up Stops
                      </div>
                      <div className="relative space-y-2.5 pl-6 before:absolute before:bottom-2.5 before:left-[9px] before:top-2.5 before:w-px before:bg-[var(--hig-separator)]">
                        <div className="relative flex items-center justify-between gap-2 text-[13.5px]">
                          <span className="absolute -left-6 flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500/20">
                            <span className="h-2 w-2 rounded-full bg-emerald-500" />
                          </span>
                          <span className="truncate font-bold text-hig-label">{origin.name}</span>
                          <span className="shrink-0 text-[11.5px] text-slate-500">Start</span>
                        </div>
                        {pickups.map((p, idx) => (
                          <div key={idx} className="relative flex items-center justify-between gap-2 text-[13.5px]">
                            <span className="absolute -left-6 flex h-5 w-5 items-center justify-center rounded-full bg-gold-400 font-mono text-[10px] font-bold text-[#0A0909]">
                              {idx + 1}
                            </span>
                            <span className="truncate font-semibold text-hig-label">{p.label}</span>
                            <span className="shrink-0 font-mono text-[11.5px] tabular-nums text-slate-500">
                              +{p.estimatedOffsetMinutes}m
                            </span>
                          </div>
                        ))}
                        <div className="relative flex items-center justify-between gap-2 text-[13.5px]">
                          <span className="absolute -left-6 flex h-5 w-5 items-center justify-center rounded-full bg-hig-accent-fill text-white">
                            <Navigation className="h-2.5 w-2.5" />
                          </span>
                          <span className="truncate font-bold text-hig-label">
                            Mapúa University Intramuros
                          </span>
                          <Pill tone="cardinal">Campus</Pill>
                        </div>
                      </div>
                    </div>

                    {notes.trim() && (
                      <div className="hig-grouped-row px-4 py-3">
                        <div className="text-[11.5px] font-semibold text-slate-500">Note for Riders</div>
                        <p className="mt-0.5 text-[13px] text-hig-label">{notes.trim()}</p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Sticky Thumb-Friendly Wizard Footer (48px+ Controls) */}
          <div className="flex items-center justify-between gap-3 border-t border-[var(--hig-separator)] bg-hig-elevated px-4 pb-[max(14px,env(safe-area-inset-bottom))] pt-3.5 sm:px-6 sm:py-3.5">
            {step > 1 ? (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep((s) => (s === 3 ? 2 : 1));
                }}
                className={`${btn('secondary')} min-h-[48px] px-5`}
              >
                <ArrowLeft className="h-4 w-4" />
                Back
              </button>
            ) : (
              <button type="button" onClick={onClose} className={`${btn('secondary')} min-h-[48px] px-5`}>
                Cancel
              </button>
            )}

            {step < 3 ? (
              <button
                type="button"
                disabled={(step === 1 && !canAdvanceFromStep1) || (step === 2 && !canAdvanceFromStep2)}
                onClick={goNext}
                className={`${btn('primary')} min-h-[48px] px-6`}
              >
                {step === 1 ? 'Next: When' : 'Next: Confirm'}
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                disabled={submitting}
                onClick={handlePublish}
                className={`${btn('primary')} min-h-[52px] px-7 text-[15px]`}
              >
                {submitting && <Spinner className="h-4 w-4" />}
                {submitting ? 'Publishing…' : 'Publish CardiRide'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
