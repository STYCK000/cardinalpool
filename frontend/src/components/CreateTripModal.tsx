import React, { useEffect, useRef, useState } from 'react';
import { MapContainer, Marker, Popup, Polyline, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Clock,
  Crosshair,
  Loader2,
  MapPin,
  Navigation,
  Route,
  Trash2,
  X,
} from 'lucide-react';
import { MAPUA_INTRAMUROS_COORDS, TripDirection } from '../types';
import { apiRequest } from '../services/api';
import { fetchRoadRoute, GeoPlace, reverseGeocode } from '../services/geo';
import { BaseTiles, campusIcon, routeStyles, startIcon, stopIcon } from './MapKit';
import { HelpTooltip, SheetHandle, Spinner, btn, inputCls } from './ui';
import { getTicketTierByDistance } from '../config/ticketTiers';
import { TicketBadge, TicketTierLegend } from './TicketBadge';
import { DateTimePicker } from './DateTimePicker';
import { LocationSearchField } from './LocationSearchField';

interface DraftPickup {
  label: string;
  address: string;
  lat: number;
  lng: number;
  estimatedOffsetMinutes: number;
  reason?: string;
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
  onClose: () => void;
  onCreated: () => void;
}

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
      const bounds = L.latLngBounds(coords);
      map.fitBounds(bounds, { padding: [45, 45], maxZoom: 15 });
    }
  }, [coords, map]);
  return null;
}

function toLocalDatetimeValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export const CreateTripModal: React.FC<CreateTripModalProps> = ({ onClose, onCreated }) => {
  const defaultDeparture = toLocalDatetimeValue(new Date(Date.now() + 15 * 60 * 60 * 1000));
  const tripDirection: TripDirection = 'TO_CAMPUS';
  const isGoingHome = false;
  const [wipNotice, setWipNotice] = useState(false);
  const [mobileStep, setMobileStep] = useState<'route' | 'schedule'>('route');

  const [origin, setOrigin] = useState<GeoPlace>({
    name: 'SM City North EDSA',
    address: 'North Ave cor. EDSA, Quezon City',
    lat: 14.6565,
    lng: 121.0305,
  });
  const [originQuery, setOriginQuery] = useState('SM City North EDSA');
  const [pickupQuery, setPickupQuery] = useState('');

  const [mapPinMode, setMapPinMode] = useState<'PICKUP' | 'START'>('PICKUP');
  const [resolvingPin, setResolvingPin] = useState(false);

  const [departureLocal, setDepartureLocal] = useState(defaultDeparture);
  const [totalSeats, setTotalSeats] = useState(3);
  const [notes, setNotes] = useState('');
  const [pickups, setPickups] = useState<DraftPickup[]>([
    {
      label: 'Welcome Rotonda',
      address: 'Quezon Ave cor. España Blvd, Manila',
      lat: 14.6182,
      lng: 121.0002,
      estimatedOffsetMinutes: 18,
    },
  ]);

  const [roadCoords, setRoadCoords] = useState<[number, number][]>([
    [14.6565, 121.0305],
    [14.6182, 121.0002],
    MAPUA_INTRAMUROS_COORDS,
  ]);
  const [routeDistanceKm, setRouteDistanceKm] = useState<number>(0);
  const [routeDurationMin, setRouteDurationMin] = useState<number>(0);
  const [loadingRoute, setLoadingRoute] = useState(false);
  const computedTier = getTicketTierByDistance(routeDistanceKm);

  const [error, setError] = useState<string | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [suggestNote, setSuggestNote] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleAutoSuggest = async () => {
    setError(null);
    setSuggestNote(null);
    setSuggesting(true);
    try {
      const res = await apiRequest<SuggestedPickupResponse>('/trips/suggest-pickups', {
        method: 'POST',
        body: JSON.stringify(
          isGoingHome
            ? {
                tripDirection: 'FROM_CAMPUS',
                destinationLat: origin.lat,
                destinationLng: origin.lng,
                totalSeats: Number(totalSeats) || 1,
              }
            : {
                tripDirection: 'TO_CAMPUS',
                originLat: origin.lat,
                originLng: origin.lng,
                totalSeats: Number(totalSeats) || 1,
              }
        ),
      });
      if (res.suggestions.length === 0) {
        setSuggestNote('No corridor stops found automatically. Tap the map or search to pin stops.');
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
        `Matched ${res.suggestions.length} ordered stop${res.suggestions.length > 1 ? 's' : ''} for ${totalSeats} seat${totalSeats > 1 ? 's' : ''} (${res.routeDistanceKm} km route).`
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSuggesting(false);
    }
  };

  useEffect(() => {
    let active = true;
    const campusPt = { lat: MAPUA_INTRAMUROS_COORDS[0], lng: MAPUA_INTRAMUROS_COORDS[1] };
    const driverPt = { lat: origin.lat, lng: origin.lng };
    const waypoints = isGoingHome
      ? [campusPt, ...pickups.map((p) => ({ lat: p.lat, lng: p.lng })), driverPt]
      : [driverPt, ...pickups.map((p) => ({ lat: p.lat, lng: p.lng })), campusPt];

    setLoadingRoute(true);
    fetchRoadRoute(waypoints)
      .then((res) => {
        if (!active) return;
        setRoadCoords(res.coordinates);
        setRouteDistanceKm(res.distanceKm);
        setRouteDurationMin(res.durationMinutes);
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
  }, [isGoingHome, origin.lat, origin.lng, pickups.length, pickups.map((p) => `${p.lat},${p.lng}`).join('|')]);

  const handleSelectOrigin = (place: GeoPlace) => {
    setOrigin(place);
    setOriginQuery(place.name);
  };

  const handleAddPickupFromSearch = (place: GeoPlace) => {
    setPickups((prev) => [
      ...prev,
      {
        label: place.name,
        address: place.address,
        lat: place.lat,
        lng: place.lng,
        estimatedOffsetMinutes: (prev.length + 1) * 10,
      },
    ]);
    setPickupQuery('');
  };

  const handleMapClick = async (lat: number, lng: number) => {
    setResolvingPin(true);
    try {
      const place = await reverseGeocode(lat, lng);
      if (mapPinMode === 'START') {
        setOrigin(place);
        setOriginQuery(place.name);
        setMapPinMode('PICKUP');
      } else {
        setPickups((prev) => [
          ...prev,
          {
            label: place.name,
            address: place.address,
            lat: place.lat,
            lng: place.lng,
            estimatedOffsetMinutes: (prev.length + 1) * 10,
          },
        ]);
      }
    } finally {
      setResolvingPin(false);
    }
  };

  const updatePickup = (index: number, field: keyof DraftPickup, value: string | number) => {
    setPickups((prev) => prev.map((p, i) => (i === index ? { ...p, [field]: value } : p)));
  };

  const removePickup = (index: number) => {
    setPickups((prev) => prev.filter((_, i) => i !== index));
  };

  const movePickup = (index: number, dir: -1 | 1) => {
    setPickups((prev) => {
      const target = index + dir;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      await apiRequest('/trips', {
        method: 'POST',
        body: JSON.stringify({
          tripDirection,
          ...(isGoingHome
            ? {
                destinationName: origin.name,
                destinationLat: origin.lat,
                destinationLng: origin.lng,
              }
            : {
                originName: origin.name,
                originLat: origin.lat,
                originLng: origin.lng,
              }),
          departureTime: new Date(departureLocal).toISOString(),
          totalSeats: Number(totalSeats),
          ticketCost: computedTier.ticketCost,
          notes,
          pickupPoints: pickups.map(({ label, address, lat, lng, estimatedOffsetMinutes }) => ({
            label,
            address,
            lat,
            lng,
            estimatedOffsetMinutes,
          })),
        }),
      });
      onCreated();
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-md animate-overlay-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-trip-title"
    >
      <div
        className="flex min-h-full items-end justify-center sm:items-center sm:p-6"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="w-full max-w-6xl overflow-hidden rounded-t-[28px] border border-[var(--hig-separator)] bg-hig-elevated shadow-hig-sheet animate-sheet-in sm:rounded-[22px]">
          <SheetHandle />
          <div className="flex items-start justify-between gap-4 border-b border-[var(--hig-separator)] bg-hig-elevated px-5 pb-3.5 pt-2.5 text-hig-label sm:px-6 sm:py-4">
            <div className="min-w-0">
              <h2 id="create-trip-title" className="hig-title-2 text-[20px] text-hig-label sm:text-[22px]">
                Post a Trip
              </h2>
              <p className="mt-0.5 text-[13px] text-slate-500">
                Set your route, pick-up stops, and departure time. Tap <span className="font-semibold text-hig-label">?</span> anytime for details.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-500 transition hover:bg-surface-2 hover:text-hig-label focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--hig-accent-ring)]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Mobile 2-Step Segmented Flow */}
          <div className="border-b border-[var(--hig-separator)] bg-surface-2/70 px-4 py-2.5 lg:hidden">
            <div className="grid grid-cols-2 gap-1 rounded-full bg-hig-tertiary p-1 text-[13px] font-semibold">
              <button
                type="button"
                onClick={() => setMobileStep('route')}
                className={`min-h-[38px] cursor-pointer rounded-full px-3 py-1.5 transition ${
                  mobileStep === 'route'
                    ? 'bg-hig-elevated text-hig-label shadow-thumb'
                    : 'text-slate-500 hover:text-hig-label'
                }`}
              >
                1. Route &amp; Map
              </button>
              <button
                type="button"
                onClick={() => setMobileStep('schedule')}
                className={`min-h-[38px] cursor-pointer rounded-full px-3 py-1.5 transition ${
                  mobileStep === 'schedule'
                    ? 'bg-hig-elevated text-hig-label shadow-thumb'
                    : 'text-slate-500 hover:text-hig-label'
                }`}
              >
                2. Schedule &amp; Seats
              </button>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-5 p-4 sm:gap-6 sm:p-6 lg:grid-cols-12">
            {/* Left panel */}
            <div className="space-y-5 lg:col-span-5">
              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-500/30 bg-rose-50 p-3 text-sm text-rose-800 animate-fade-in"
                >
                  {error}
                </div>
              )}

              {/* Step 1 Content on Mobile (always visible on lg:) */}
              <div className={mobileStep === 'route' ? 'space-y-5' : 'hidden space-y-5 lg:block'}>
                {/* Direction Toggle: To Mapúa vs Going Home (Soon) */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold text-slate-700">Trip Direction</span>
                    <HelpTooltip
                      title="Trip Direction"
                      content="All trips currently head to Mapúa University Intramuros. Going Home rides departing from campus are coming soon."
                    />
                  </div>
                  <div className="grid grid-cols-2 rounded-full bg-hig-tertiary p-1 text-[13px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setWipNotice(false)}
                      className="min-h-[38px] cursor-pointer rounded-full bg-hig-elevated px-3 py-1.5 text-hig-label shadow-thumb transition"
                    >
                      To Mapúa
                    </button>
                    <button
                      type="button"
                      aria-disabled="true"
                      onClick={() => setWipNotice(true)}
                      className="inline-flex min-h-[38px] cursor-not-allowed items-center justify-center gap-1.5 rounded-full px-2.5 py-1.5 text-slate-400 opacity-75 transition"
                    >
                      <span className="truncate">Going Home</span>
                      <span className="rounded-full bg-hig-gold-tint px-1.5 py-0.5 text-[10px] font-semibold text-hig-gold">
                        Soon
                      </span>
                    </button>
                  </div>
                  {wipNotice && (
                    <p
                      role="status"
                      className="mt-2 rounded-[12px] border border-amber-500/30 bg-amber-50 px-3 py-2 text-[12px] font-medium text-amber-900 animate-fade-in"
                    >
                      Going Home trips are coming soon. Rides to Mapúa Intramuros are available now.
                    </p>
                  )}
                </div>

                {/* Starting location */}
                <div className="relative">
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      <label htmlFor="trip-origin" className="flex items-center gap-2 text-[13px] font-semibold text-slate-700">
                        <span className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-400" />
                        Starting Point
                      </label>
                      <HelpTooltip
                        title="Starting Point"
                        content="Choose where your drive begins. Search for a landmark or tap Pin on Map to place your starting point."
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setMapPinMode(mapPinMode === 'START' ? 'PICKUP' : 'START')}
                      aria-pressed={mapPinMode === 'START'}
                      className={`inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-semibold transition duration-150 active:scale-95 ${
                        mapPinMode === 'START'
                          ? 'bg-emerald-600 text-white'
                          : 'border border-emerald-500/30 bg-emerald-50 text-emerald-800'
                      }`}
                    >
                      <Crosshair className="h-3.5 w-3.5" />
                      {mapPinMode === 'START' ? 'Tap Map' : 'Pin on Map'}
                    </button>
                  </div>
                  <LocationSearchField
                    id="trip-origin"
                    required
                    value={originQuery}
                    selectedName={origin.name}
                    onChange={setOriginQuery}
                    onSelect={handleSelectOrigin}
                    onPinOnMap={() => setMapPinMode('START')}
                    placeholder="Search a mall, street, or landmark"
                  />
                  <p className="mt-1.5 truncate text-[12px] text-slate-500">{origin.address}</p>
                </div>

                {/* Pick-up stops */}
                <div className="relative">
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      <label htmlFor="trip-stop" className="flex items-center gap-2 text-[13px] font-semibold text-slate-700">
                        <span className="inline-block h-2.5 w-2.5 rounded-full bg-gold-400" />
                        Pick-Up Stops ({pickups.length})
                      </label>
                      <HelpTooltip
                        title="Pick-Up Stops"
                        content="Add stops along your route where riders can board. Search, tap the map, or use Auto-Suggest to fill common stops, then use the arrows to set the order."
                      />
                    </div>
                    <button
                      type="button"
                      disabled={suggesting}
                      onClick={handleAutoSuggest}
                      title="Suggest popular stops along your route"
                      className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full bg-hig-accent-tint px-3.5 py-1.5 text-[12px] font-semibold text-hig-accent transition hover:opacity-90 disabled:opacity-45"
                    >
                      {suggesting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Route className="h-3.5 w-3.5" />
                      )}
                      {suggesting
                        ? 'Matching Route…'
                        : `Auto-Suggest (${Math.min(Math.max(1, totalSeats), 5)})`}
                    </button>
                  </div>
                  {suggestNote && (
                    <p className="mb-2 text-[11px] font-medium text-emerald-700 animate-fade-in">
                      {suggestNote}
                    </p>
                  )}
                  <LocationSearchField
                    id="trip-stop"
                    value={pickupQuery}
                    onChange={setPickupQuery}
                    onSelect={handleAddPickupFromSearch}
                    onPinOnMap={() => setMapPinMode('PICKUP')}
                    anchor={{ lat: origin.lat, lng: origin.lng }}
                    placeholder="Add a stop, e.g. UST España or LRT Vito Cruz"
                  />

                  <ul className="mt-2.5 max-h-56 space-y-2 overflow-y-auto pr-0.5">
                    {pickups.map((stop, idx) => (
                      <li
                        key={idx}
                        className="space-y-1 rounded-xl border border-slate-200 bg-surface-2 p-2.5 animate-fade-in"
                      >
                        <div className="flex items-center gap-2">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gold-400 font-mono text-[11px] font-semibold text-[#0A0909]">
                            {idx + 1}
                          </span>
                          <input
                            type="text"
                            required
                            aria-label={`Name of stop ${idx + 1}`}
                            value={stop.label}
                            onChange={(e) => updatePickup(idx, 'label', e.target.value)}
                            className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-surface px-2.5 py-1.5 text-sm font-semibold text-slate-900 focus:border-[#9E1B22] focus:outline-none focus:ring-2 focus:ring-[#9E1B22]/20"
                          />
                          <span className="whitespace-nowrap text-xs font-medium tabular-nums text-slate-500">
                            +{stop.estimatedOffsetMinutes} min
                          </span>
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => movePickup(idx, -1)}
                              disabled={idx === 0}
                              aria-label={`Move stop ${idx + 1} up`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-surface-3 hover:text-slate-900 disabled:opacity-25 sm:h-7 sm:w-7"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => movePickup(idx, 1)}
                              disabled={idx === pickups.length - 1}
                              aria-label={`Move stop ${idx + 1} down`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-surface-3 hover:text-slate-900 disabled:opacity-25 sm:h-7 sm:w-7"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => removePickup(idx)}
                            disabled={pickups.length <= 1}
                            aria-label={`Remove stop ${idx + 1}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-500/15 hover:text-rose-700 disabled:opacity-30 sm:h-7 sm:w-7"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                        <div className="flex items-center justify-between gap-2 pl-8 text-[11px] text-slate-500">
                          <span className="truncate">{stop.address}</span>
                          {stop.reason && (
                            <span className="shrink-0 rounded-full border border-slate-200 bg-surface px-2 py-0.5 text-[10px] font-medium text-slate-600">
                              {stop.reason}
                            </span>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Fixed destination */}
                <div className="flex items-center justify-between gap-3 rounded-[14px] border border-[var(--hig-separator)] bg-hig-accent-tint px-3.5 py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <Navigation className="h-4 w-4 shrink-0 text-hig-accent" />
                    <div className="min-w-0">
                      <div className="truncate text-[14px] font-semibold text-hig-label">
                        Mapúa University Intramuros
                      </div>
                      <div className="truncate text-[12px] text-slate-600">
                        658 Muralla St, Intramuros, Manila · Destination
                      </div>
                    </div>
                  </div>
                  <HelpTooltip
                    title="Destination"
                    content="Every trip finishes at Mapúa University Intramuros (658 Muralla St) for consistent campus drop-offs."
                  />
                </div>
              </div>

              {/* Step 2 Content on Mobile (always visible on lg:) */}
              <div className={mobileStep === 'schedule' ? 'space-y-5' : 'hidden space-y-5 lg:block'}>
                {/* Schedule, seats, tier */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <label htmlFor="trip-departure" className="text-[13px] font-semibold text-slate-700">
                        Departure Date &amp; Time
                      </label>
                      <HelpTooltip
                        title="Departure Time"
                        content="Choose your date and scroll the hours and minutes to set your departure time. Trips must start at least 12 hours from now so riders can reserve seats."
                      />
                    </div>
                    <DateTimePicker
                      id="trip-departure"
                      value={departureLocal}
                      onChange={setDepartureLocal}
                    />
                    <p className="mt-1.5 text-[12px] text-slate-500">Must start at least 12 hours from now.</p>
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <label htmlFor="trip-seats" className="text-[13px] font-semibold text-slate-700">
                        Open Seats
                      </label>
                      <HelpTooltip
                        title="Open Seats"
                        content="Choose how many passenger seats to offer (1–8). Each rider's tickets are held safely until you arrive on campus."
                      />
                    </div>
                    <input
                      id="trip-seats"
                      type="number"
                      min={1}
                      max={8}
                      required
                      value={totalSeats}
                      onChange={(e) => setTotalSeats(Number(e.target.value))}
                      className={inputCls}
                    />
                  </div>

                  <div className="flex flex-col justify-between rounded-[14px] border border-[var(--hig-separator)] bg-surface-2 p-3">
                    <div className="flex items-center justify-between gap-1">
                      <span className="inline-flex items-center gap-1 text-[12px] font-medium text-slate-500">
                        Ticket Tier
                        <HelpTooltip
                          title="Ticket Tier"
                          content="Set automatically by your road distance: Green (0–5 km · 10 tickets), Blue (5–12 km · 20 tickets), or Gold (12+ km · 35 tickets)."
                        />
                      </span>
                      <TicketTierLegend compact />
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <TicketBadge color={computedTier.color} />
                      <span className="text-[13px] font-semibold tabular-nums text-hig-label">
                        {computedTier.ticketCost} tickets
                      </span>
                    </div>
                    <div className="mt-1 text-[12px] tabular-nums text-slate-500">
                      {routeDistanceKm > 0 ? `${routeDistanceKm} km` : 'Calculating'} · ₱{computedTier.payoutPhp} payout
                    </div>
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label htmlFor="trip-notes" className="text-[13px] font-semibold text-slate-700">
                      Note for Riders (Optional)
                    </label>
                    <HelpTooltip
                      title="Note for Riders"
                      content="Share details that help riders find you—such as your vehicle color, exact landmark, or hazard lights."
                    />
                  </div>
                  <input
                    id="trip-notes"
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="White SUV, hazard lights on"
                    className={inputCls}
                  />
                </div>
              </div>

              {/* Sticky Bottom Action Bar */}
              <div className="sticky bottom-0 z-10 -mx-1 flex items-center justify-between gap-2 border-t border-[var(--hig-separator)] bg-hig-elevated px-1 pb-1 pt-3.5">
                {/* Mobile Step 1 footer */}
                <div className={`flex w-full items-center justify-between gap-2 lg:hidden ${mobileStep === 'route' ? '' : 'hidden'}`}>
                  <div className="min-w-0 text-[13px]">
                    <div className="font-semibold tabular-nums text-hig-label">
                      {routeDistanceKm > 0 ? `${routeDistanceKm} km` : 'Route Ready'} · {computedTier.ticketCost} tickets
                    </div>
                    <div className="text-[12px] text-slate-500">
                      {pickups.length} stop{pickups.length > 1 ? 's' : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileStep('schedule')}
                    className={btn('primary', 'sm')}
                  >
                    Next: Schedule
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>

                {/* Mobile Step 2 footer */}
                <div className={`flex w-full items-center justify-between gap-2 lg:hidden ${mobileStep === 'schedule' ? '' : 'hidden'}`}>
                  <button
                    type="button"
                    onClick={() => setMobileStep('route')}
                    className={btn('secondary', 'sm')}
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Route
                  </button>
                  <button type="submit" disabled={submitting} className={btn('primary', 'sm')}>
                    {submitting && <Spinner />}
                    {submitting ? 'Publishing…' : 'Publish Ride'}
                  </button>
                </div>

                {/* Desktop footer */}
                <div className="hidden w-full justify-end gap-2 lg:flex">
                  <button type="button" onClick={onClose} className={btn('secondary')}>
                    Cancel
                  </button>
                  <button type="submit" disabled={submitting} className={btn('primary')}>
                    {submitting && <Spinner />}
                    {submitting ? 'Publishing…' : 'Publish Ride'}
                  </button>
                </div>
              </div>
            </div>

            {/* Right panel: road-following map */}
            <div
              className={`flex flex-col gap-3 lg:col-span-7 ${
                mobileStep === 'route' ? 'order-first flex lg:order-none' : 'hidden lg:flex'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                <div className="flex items-center gap-1 font-medium text-slate-700">
                  <MapPin className="h-4 w-4 text-hig-accent" />
                  <span>
                    {mapPinMode === 'START'
                      ? 'Tap map to set starting point'
                      : 'Tap map to add a pick-up stop'}
                  </span>
                  <HelpTooltip
                    title="Route Map"
                    content="Tap the map to add a pick-up stop, or switch to Pin on Map to move your starting point. Your route follows Manila roads automatically."
                  />
                </div>
                {loadingRoute ? (
                  <span className="inline-flex items-center gap-1.5 text-slate-500">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Snapping route
                  </span>
                ) : (
                  routeDistanceKm > 0 && (
                    <div className="inline-flex items-center gap-3 rounded-full border border-slate-200 bg-surface-2 px-3 py-1 text-[11px] font-semibold text-slate-900">
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Route className="h-3.5 w-3.5 text-amber-600 dark:text-[#F5B841]" />
                        {routeDistanceKm} km
                      </span>
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Clock className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                        ~{routeDurationMin} min
                      </span>
                    </div>
                  )
                )}
              </div>

              <div className="relative h-[240px] overflow-hidden rounded-2xl border border-slate-200 sm:h-[360px] lg:h-[600px] [&_.leaflet-container]:cursor-crosshair">
                {resolvingPin && (
                  <div className="pointer-events-none absolute left-1/2 top-3 z-[500] -translate-x-1/2 animate-fade-in">
                    <span className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-surface px-3.5 py-1.5 text-xs font-semibold text-slate-900 shadow-lift">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
                      Finding that address
                    </span>
                  </div>
                )}
                <MapContainer center={[14.615, 121.0]} zoom={12} scrollWheelZoom>
                  <BaseTiles />
                  <MapClickPicker onPick={handleMapClick} />
                  <FitRouteBounds coords={roadCoords} />

                  <Polyline positions={roadCoords} pathOptions={routeStyles.casing} />
                  <Polyline positions={roadCoords} pathOptions={routeStyles.line} />

                  <Marker position={[origin.lat, origin.lng]} icon={startIcon}>
                    <Popup>
                      <strong>Start</strong>
                      <br />
                      {origin.name}
                      <br />
                      <span className="opacity-75">{origin.address}</span>
                    </Popup>
                  </Marker>

                  {pickups.map((p, idx) => (
                    <Marker key={idx} position={[p.lat, p.lng]} icon={stopIcon(idx + 1)}>
                      <Popup>
                        <strong>
                          Stop {idx + 1}, {p.label}
                        </strong>
                        <br />
                        <span className="opacity-75">{p.address}</span>
                      </Popup>
                    </Marker>
                  ))}

                  <Marker position={MAPUA_INTRAMUROS_COORDS} icon={campusIcon}>
                    <Popup>
                      <strong>Mapúa University Intramuros</strong>
                      <br />
                      658 Muralla St, Intramuros, Manila
                    </Popup>
                  </Marker>
                </MapContainer>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
