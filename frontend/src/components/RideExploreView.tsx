import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { MapContainer, Marker, Popup, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';
import {
  AlertTriangle,
  CalendarClock,
  Car,
  CheckCircle2,
  Compass,
  MapPin,
  Plus,
  Route,
  Search,
  ShieldCheck,
  Star,
  Ticket,
  X,
} from 'lucide-react';
import { MAPUA_INTRAMUROS_COORDS, Trip, TripDirection } from '../types';
import {
  TicketColor,
  TICKET_TIERS,
  estimateRoadDistanceKm,
  getTicketTierByColor,
  getTicketTierByDistance,
} from '../config/ticketTiers';
import { formatDepartureCountdown, getTripHeadline } from '../config/tripPolicies';
import { fetchRoadRoute } from '../services/geo';
import { BaseTiles, campusIcon, routeStyles, startIcon, stopIcon } from './MapKit';
import { TicketBadge, TicketTierLegend } from './TicketBadge';
import { EmptyState, Pill, SelectMenu, SheetHandle, Skeleton, Spinner, StatusPill, btn, cardCls } from './ui';

interface RideExploreViewProps {
  trips: Trip[];
  loading: boolean;
  currentUserId: string;
  riderTicketBalance: number;
  isDriverMode: boolean;
  initialSearchQuery?: string;
  initialDirectionFilter?: 'ALL' | TripDirection;
  onPostTrip: () => void;
  onBook: (tripId: string, pickupPointId: string, seatsBooked: number) => Promise<void>;
  onOpenTripWorkspace: (tripId: string) => void;
}

type SortBy = 'soonest' | 'cheapest' | 'seats';

function FitPreviewBounds({ coords }: { coords: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (coords.length >= 2) {
      map.fitBounds(L.latLngBounds(coords), { padding: [36, 36], maxZoom: 14 });
    }
  }, [coords, map]);
  return null;
}

export const RideExploreView: React.FC<RideExploreViewProps> = ({
  trips,
  loading,
  currentUserId,
  riderTicketBalance,
  isDriverMode,
  initialSearchQuery = '',
  initialDirectionFilter = 'ALL',
  onPostTrip,
  onBook,
  onOpenTripWorkspace,
}) => {
  const [searchQuery, setSearchQuery] = useState(initialSearchQuery);
  const [directionFilter, setDirectionFilter] = useState<'ALL' | TripDirection>(
    initialDirectionFilter === 'FROM_CAMPUS' ? 'TO_CAMPUS' : initialDirectionFilter
  );
  const [goingHomeWipNote, setGoingHomeWipNote] = useState(false);

  useEffect(() => {
    setSearchQuery(initialSearchQuery);
  }, [initialSearchQuery]);

  useEffect(() => {
    setDirectionFilter(
      initialDirectionFilter === 'FROM_CAMPUS' ? 'TO_CAMPUS' : initialDirectionFilter
    );
  }, [initialDirectionFilter]);
  const [tierFilter, setTierFilter] = useState<'ALL' | TicketColor>('ALL');
  const [openOnly, setOpenOnly] = useState(false);
  const [sortBy, setSortBy] = useState<SortBy>('soonest');
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [selectedPickupId, setSelectedPickupId] = useState<string>('');
  const [seatsBooked, setSeatsBooked] = useState<number>(1);
  const [bookingBusy, setBookingBusy] = useState(false);
  const [routeCoords, setRouteCoords] = useState<[number, number][]>([MAPUA_INTRAMUROS_COORDS]);

  const activeTrips = useMemo(
    () => trips.filter((t) => t.status === 'SCHEDULED' || t.status === 'IN_PROGRESS'),
    [trips]
  );

  const filteredTrips = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = activeTrips.filter((t) => {
      const dir: TripDirection = t.trip_direction === 'FROM_CAMPUS' ? 'FROM_CAMPUS' : 'TO_CAMPUS';
      if (directionFilter !== 'ALL' && dir !== directionFilter) return false;
      if (tierFilter !== 'ALL' && t.ticket_color !== tierFilter) return false;
      if (openOnly && !t.booking_eligible) return false;
      if (!q) return true;
      const haystack = [
        t.origin_name,
        t.destination_name,
        t.driver_name,
        t.driver_department,
        ...t.pickup_points.map((p) => `${p.label} ${p.address}`),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'cheapest') return a.ticket_cost - b.ticket_cost;
      if (sortBy === 'seats') return b.available_seats - a.available_seats;
      return new Date(a.departure_time).getTime() - new Date(b.departure_time).getTime();
    });
  }, [activeTrips, searchQuery, directionFilter, tierFilter, openOnly, sortBy]);

  const selectedTrip = useMemo(() => {
    if (filteredTrips.length === 0) return null;
    return filteredTrips.find((t) => t.id === selectedTripId) ?? filteredTrips[0];
  }, [filteredTrips, selectedTripId]);

  useEffect(() => {
    if (selectedTrip) {
      setSelectedPickupId(selectedTrip.pickup_points[0]?.id || '');
      setSeatsBooked(1);
    }
  }, [selectedTrip?.id]);

  useEffect(() => {
    if (!mobileSheetOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileSheetOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileSheetOpen]);

  useEffect(() => {
    let active = true;
    if (!selectedTrip) return;
    const saved = selectedTrip.route_geojson?.coordinates || [];
    if (saved.length > selectedTrip.pickup_points.length + 3) {
      setRouteCoords(saved.map(([lng, lat]) => [lat, lng]));
      return;
    }
    const waypoints = [
      { lat: selectedTrip.origin_lat, lng: selectedTrip.origin_lng },
      ...selectedTrip.pickup_points.map((p) => ({ lat: p.lat, lng: p.lng })),
      { lat: selectedTrip.destination_lat, lng: selectedTrip.destination_lng },
    ];
    fetchRoadRoute(waypoints).then((res) => {
      if (active) setRouteCoords(res.coordinates);
    });
    return () => {
      active = false;
    };
  }, [selectedTrip?.id]);

  const seatsOpenTotal = activeTrips.reduce((sum, t) => sum + t.available_seats, 0);

  const renderDetailPanel = (trip: Trip) => {
    const isOwnTrip = trip.driver_id === currentUserId;
    const alreadyBooked = Boolean(trip.my_booking_id);
    const selectedStop =
      trip.pickup_points.find((p) => p.id === selectedPickupId) ?? trip.pickup_points[0];
    const stopKm = selectedStop
      ? estimateRoadDistanceKm(
          { lat: selectedStop.lat, lng: selectedStop.lng },
          { lat: MAPUA_INTRAMUROS_COORDS[0], lng: MAPUA_INTRAMUROS_COORDS[1] }
        )
      : Number(trip.distance_km || 0);
    const previewTier = selectedStop
      ? getTicketTierByDistance(stopKm)
      : getTicketTierByColor(trip.ticket_color);
    const maxSeats = Math.max(1, Math.min(4, trip.available_seats || 1));
    const safeSeats = Math.min(seatsBooked, maxSeats);
    const totalCost = previewTier.ticketCost * safeSeats;
    const hasEnoughTickets = riderTicketBalance >= totalCost;

    const handleBook = async () => {
      if (!selectedStop || !hasEnoughTickets || alreadyBooked) return;
      setBookingBusy(true);
      try {
        await onBook(trip.id, selectedStop.id, safeSeats);
        setMobileSheetOpen(false);
      } finally {
        setBookingBusy(false);
      }
    };

    return (
      <div className={`${cardCls} flex flex-col overflow-hidden`}>
        {/* Mini interactive route map */}
        <div className="relative h-56 w-full border-b border-slate-200/80 sm:h-64">
          <MapContainer center={MAPUA_INTRAMUROS_COORDS} zoom={12} scrollWheelZoom={false}>
            <BaseTiles />
            <FitPreviewBounds coords={routeCoords} />
            <Polyline positions={routeCoords} pathOptions={routeStyles.casing} />
            <Polyline positions={routeCoords} pathOptions={routeStyles.line} />
            <Marker position={[trip.origin_lat, trip.origin_lng]} icon={startIcon}>
              <Popup>{trip.origin_name}</Popup>
            </Marker>
            {trip.pickup_points.map((stop, idx) => (
              <Marker key={stop.id} position={[stop.lat, stop.lng]} icon={stopIcon(idx + 1)}>
                <Popup>
                  <strong>
                    Stop {idx + 1}: {stop.label}
                  </strong>
                  <br />
                  {stop.address}
                </Popup>
              </Marker>
            ))}
            <Marker position={MAPUA_INTRAMUROS_COORDS} icon={campusIcon}>
              <Popup>Mapúa University Intramuros</Popup>
            </Marker>
          </MapContainer>
        </div>

        <div className="space-y-4 p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <StatusPill status={trip.status} />
                <TicketBadge color={trip.ticket_color} />
                {trip.trip_direction === 'FROM_CAMPUS' && <Pill tone="sky">Going Home</Pill>}
              </div>
              <h3 className="mt-2 font-display text-lg font-bold tracking-[-0.02em] text-slate-900">
                {trip.trip_direction === 'FROM_CAMPUS'
                  ? `Mapúa Intramuros → ${trip.destination_name}`
                  : `${trip.origin_name} → Mapúa Intramuros`}
              </h3>
              {(() => {
                const dep = formatDepartureCountdown(trip.departure_time, trip.status);
                return (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 font-display text-base font-bold tabular-nums text-slate-900">
                      <CalendarClock className="h-4 w-4 text-accent" />
                      {dep.timeLabel}
                    </span>
                    <span className="text-xs font-medium text-slate-600">{dep.dateLabel}</span>
                    {dep.countdownLabel && <Pill tone={dep.tone}>{dep.countdownLabel}</Pill>}
                  </div>
                );
              })()}
              <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500">
                <span>{trip.driver_name}</span>
                {trip.driver_avg_rating != null && (
                  <span className="inline-flex items-center gap-0.5 font-semibold text-amber-700">
                    <span>·</span>
                    <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                    {trip.driver_avg_rating.toFixed(1)}
                  </span>
                )}
                <span>
                  · {trip.vehicle_color} {trip.vehicle_make} {trip.vehicle_model}
                  {trip.vehicle_plate_number ? ` (${trip.vehicle_plate_number})` : ''}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenTripWorkspace(trip.id)}
              className={`${btn('secondary', 'sm')} shrink-0 self-start`}
            >
              <MapPin className="h-3.5 w-3.5 text-hig-accent" />
              Live Route &amp; ETA
            </button>
          </div>

          {trip.notes && (
            <p className="rounded-xl border border-slate-200 bg-surface-2 px-3 py-2 text-xs text-slate-600">
              {trip.notes}
            </p>
          )}

          {/* Pickup / drop-off stop selector */}
          <fieldset className="min-w-0">
            <legend className="mb-2 flex w-full items-center justify-between text-xs font-semibold text-slate-600">
              <span>
                {trip.trip_direction === 'FROM_CAMPUS'
                  ? isOwnTrip
                    ? 'Your drop-off stops'
                    : 'Choose your drop-off stop'
                  : isOwnTrip
                    ? 'Your pick-up stops'
                    : 'Choose where you get picked up'}
              </span>
              <TicketTierLegend compact />
            </legend>
            <div className="space-y-1.5">
              {trip.pickup_points.map((stop, idx) => {
                const selected = !isOwnTrip && selectedStop?.id === stop.id;
                const km = estimateRoadDistanceKm(
                  { lat: stop.lat, lng: stop.lng },
                  { lat: MAPUA_INTRAMUROS_COORDS[0], lng: MAPUA_INTRAMUROS_COORDS[1] }
                );
                const tier = getTicketTierByDistance(km);
                return (
                  <label
                    key={stop.id}
                    className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-xs transition ${
                      isOwnTrip ? 'cursor-default' : 'cursor-pointer'
                    } ${
                      selected
                        ? 'border-[#9E1B22] bg-cardinal-50'
                        : 'border-slate-200 bg-surface-2/60 hover:bg-surface-2'
                    }`}
                  >
                    {!isOwnTrip && (
                      <input
                        type="radio"
                        name={`explore-pickup-${trip.id}`}
                        value={stop.id}
                        checked={selected}
                        onChange={() => setSelectedPickupId(stop.id)}
                        className="sr-only"
                      />
                    )}
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-bold ${
                        selected ? 'bg-[#9E1B22] text-[#EDE8E0]' : 'bg-gold-400 text-[#0A0909]'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 font-semibold text-slate-900">
                        <span className="truncate">{stop.label}</span>
                        <TicketBadge color={tier.color} />
                      </div>
                      <div className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-slate-500">
                        {stop.address}{' '}
                        <span className="whitespace-nowrap font-medium text-slate-600">
                          · ~{km} km to campus
                        </span>
                      </div>
                    </div>
                    <span className="shrink-0 tabular-nums text-slate-500">
                      +{stop.estimated_offset_minutes}m
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          {/* Booking summary & CTA */}
          {!isOwnTrip && !alreadyBooked && (
            <div className={`rounded-2xl border p-3.5 text-xs ${previewTier.borderClass} ${previewTier.surfaceClass}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <TicketBadge color={previewTier.color} showDistance />
                  <span className="font-semibold tabular-nums text-slate-900">
                    {totalCost} tickets
                  </span>
                </div>
                {maxSeats > 1 && (
                  <div className="inline-flex items-center gap-2 font-medium text-slate-700">
                    <span>Seats:</span>
                    <SelectMenu
                      variant="compact"
                      ariaLabel="Seats to book"
                      value={String(safeSeats)}
                      onChange={(v) => setSeatsBooked(Number(v))}
                      options={Array.from({ length: maxSeats }, (_, i) => ({
                        value: String(i + 1),
                        label: `${i + 1} seat${i > 0 ? 's' : ''}`,
                      }))}
                    />
                  </div>
                )}
              </div>
              <div className="mt-2 flex items-center justify-between border-t border-slate-200/70 pt-2">
                <span className="text-slate-600">
                  Wallet: <strong className="tabular-nums text-slate-900">{riderTicketBalance}</strong>
                </span>
                {hasEnoughTickets ? (
                  <span className="font-semibold text-emerald-700">
                    {riderTicketBalance - totalCost} left after hold
                  </span>
                ) : (
                  <span className="font-semibold text-rose-700">
                    Need {totalCost - riderTicketBalance} more tickets
                  </span>
                )}
              </div>
            </div>
          )}

          {!isOwnTrip && alreadyBooked && (
            <div className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-900">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Seat already reserved on this trip
              </span>
              <button
                type="button"
                onClick={() => onOpenTripWorkspace(trip.id)}
                className={btn('success', 'sm')}
              >
                Open in Activity
              </button>
            </div>
          )}

          {!isOwnTrip && !alreadyBooked && trip.booking_eligible === false && trip.booking_window_reason && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-50 p-3 text-xs text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <span>{trip.booking_window_reason}</span>
            </div>
          )}

          {!isOwnTrip && !alreadyBooked && (
            <button
              type="button"
              disabled={bookingBusy || !trip.booking_eligible || !selectedStop || !hasEnoughTickets}
              onClick={handleBook}
              className={`${btn('primary')} w-full`}
            >
              {bookingBusy && <Spinner />}
              {bookingBusy
                ? 'Reserving…'
                : !trip.booking_eligible
                  ? 'Booking Closed (< 12h or Full)'
                  : !hasEnoughTickets
                    ? 'Insufficient Tickets'
                    : `Reserve ${safeSeats > 1 ? `${safeSeats} Seats` : 'Seat'} · ${totalCost} Tickets`}
            </button>
          )}

          {isOwnTrip && (
            <button
              type="button"
              onClick={() => onOpenTripWorkspace(trip.id)}
              className={`${btn('primary')} w-full`}
            >
              Manage Trip
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Compact Dispatch Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="hig-large-title text-[28px] text-hig-label sm:text-[34px]">
            Available Rides
          </h1>
          <p className="mt-1 text-[14px] text-slate-500">
            Reserve at least <strong className="text-hig-label">12 hours</strong> ahead ·{' '}
            <span className="tabular-nums font-semibold text-hig-label">{activeTrips.length}</span> routes ·{' '}
            <span className="tabular-nums font-semibold text-hig-accent">{seatsOpenTotal}</span> open seats
          </p>
        </div>

        {isDriverMode && (
          <button type="button" onClick={onPostTrip} className={btn('primary')}>
            <Plus className="h-4 w-4" />
            Post a Trip
          </button>
        )}
      </div>

      {/* Organized Apple HIG Search, Direction & Filter Toolbar */}
      {!loading && activeTrips.length > 0 && (
        <div className="space-y-3">
          {/* Row 1: Search + Direction Segmented Control */}
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search area, stop, or driver"
                aria-label="Filter rides by area, stop, or driver"
                className="min-h-[44px] w-full rounded-full border-[1.5px] border-transparent bg-hig-tertiary py-2 pl-10 pr-9 text-[16px] text-hig-label placeholder:text-hig-label-secondary transition duration-150 focus:border-hig-accent focus:bg-hig-elevated focus:outline-none focus:ring-[3px] focus:ring-[var(--hig-accent-ring)] sm:text-[15px]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-1.5 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-slate-400 hover:bg-surface-2 hover:text-hig-label"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div
              role="tablist"
              aria-label="Trip direction"
              className="grid grid-cols-2 rounded-full bg-hig-tertiary p-1 text-[13px] font-semibold sm:inline-grid sm:shrink-0"
            >
              <button
                type="button"
                role="tab"
                aria-selected="true"
                onClick={() => {
                  setGoingHomeWipNote(false);
                  setDirectionFilter('ALL');
                }}
                className="min-h-[36px] cursor-pointer whitespace-nowrap rounded-full bg-hig-elevated px-4 py-1 text-hig-label shadow-thumb transition"
              >
                To Mapúa
              </button>
              <button
                type="button"
                role="tab"
                aria-selected="false"
                aria-disabled="true"
                onClick={() => setGoingHomeWipNote(true)}
                className="inline-flex min-h-[36px] cursor-not-allowed items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1 text-slate-400 opacity-75 transition"
              >
                <span>Going Home</span>
                <span className="rounded-full bg-hig-gold-tint px-1.5 py-0.5 text-[10px] font-semibold text-hig-gold">
                  Soon
                </span>
              </button>
            </div>
          </div>

          {/* Row 2: Clean Grouped Filter Controls (Tier · Open Only · Sort — fits cleanly on 390px with zero overflow) */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <SelectMenu
                variant="pill"
                ariaLabel="Ticket tier filter"
                value={tierFilter}
                onChange={(v) => setTierFilter(v as 'ALL' | TicketColor)}
                options={[
                  { value: 'ALL', label: 'All Tiers' },
                  ...TICKET_TIERS.map((tier) => ({
                    value: tier.color,
                    label: tier.name.replace(' Ticket', ''),
                    description: `${tier.distanceBracket} · ${tier.ticketCost} tickets`,
                  })),
                ]}
              />

              <button
                type="button"
                aria-pressed={openOnly}
                onClick={() => setOpenOnly((v) => !v)}
                className={`min-h-[38px] cursor-pointer whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition duration-150 active:scale-[0.97] ${
                  openOnly
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'border border-[var(--hig-separator)] bg-hig-elevated text-slate-600 hover:bg-surface-2 hover:text-hig-label'
                }`}
              >
                Open Only
              </button>
            </div>

            <SelectMenu
              variant="pill"
              ariaLabel="Sort rides"
              value={sortBy}
              onChange={(v) => setSortBy(v as SortBy)}
              options={[
                { value: 'soonest', label: 'Soonest' },
                { value: 'cheapest', label: 'Fewest Tickets' },
                { value: 'seats', label: 'Most Seats' },
              ]}
            />
          </div>
        </div>
      )}

      {goingHomeWipNote && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-[14px] border border-amber-500/30 bg-amber-50 px-4 py-2.5 text-[13px] font-medium text-amber-900 animate-fade-in"
        >
          <span>
            Going Home trips are coming soon. Rides to Mapúa Intramuros are available now.
          </span>
          <button
            type="button"
            onClick={() => setGoingHomeWipNote(false)}
            aria-label="Dismiss"
            className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-amber-800/70 hover:bg-amber-200/50 hover:text-amber-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Main Master-Detail Content */}
      {loading ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-6">
            <Skeleton className="h-36 rounded-[20px]" />
            <Skeleton className="h-36 rounded-[20px]" />
          </div>
          <div className="hidden lg:col-span-6 lg:block">
            <Skeleton className="h-[480px] rounded-[20px]" />
          </div>
        </div>
      ) : activeTrips.length === 0 ? (
        <EmptyState
          icon={<Compass className="h-6 w-6" />}
          title="No rides scheduled yet"
          action={
            isDriverMode ? (
              <button type="button" onClick={onPostTrip} className={btn('primary')}>
                <Plus className="h-4 w-4" />
                Post a trip
              </button>
            ) : undefined
          }
        >
          {isDriverMode
            ? 'Be the first to post a ride to Intramuros.'
            : 'Switch to Driver mode in the top bar or Account menu to post the first ride.'}
        </EmptyState>
      ) : filteredTrips.length === 0 ? (
        <EmptyState
          icon={<Search className="h-5 w-5" />}
          title="No matching corridors"
          action={
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setTierFilter('ALL');
                setOpenOnly(false);
              }}
              className={btn('secondary', 'sm')}
            >
              Reset Filters
            </button>
          }
        >
          Clear your search or turn off Open Only to view all scheduled rides.
        </EmptyState>
      ) : (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* Left: Compact Scan-Friendly Ride List */}
          <div className="space-y-3 lg:col-span-6">
            {filteredTrips.map((trip) => {
              const isSelected = selectedTrip?.id === trip.id;
              const isOwn = trip.driver_id === currentUserId;
              const alreadyBooked = Boolean(trip.my_booking_id);
              const dep = formatDepartureCountdown(trip.departure_time, trip.status);
              const headline = getTripHeadline(trip);
              const seatsTaken = trip.total_seats - trip.available_seats;
              const tier = getTicketTierByColor(trip.ticket_color);

              return (
                <article
                  key={trip.id}
                  onClick={() => {
                    setSelectedTripId(trip.id);
                    if (window.innerWidth < 1024) {
                      setMobileSheetOpen(true);
                    }
                  }}
                  className={`${cardCls} cursor-pointer p-4 transition duration-150 ${
                    isSelected
                      ? 'border-[#9E1B22] ring-2 ring-[#9E1B22]/25'
                      : 'hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusPill status={trip.status} />
                        <TicketBadge color={tier.color} />
                        {headline.isGoingHome && <Pill tone="sky">Going Home</Pill>}
                        {alreadyBooked && <Pill tone="green">Booked</Pill>}
                        {isOwn && <Pill tone="cardinal">Your trip</Pill>}
                      </div>

                      <div>
                        <h3 className="truncate font-display text-[17px] font-bold tracking-[-0.02em] text-slate-900">
                          {headline.primary}
                        </h3>
                        <p className="text-[11px] text-slate-500">{headline.secondary}</p>
                      </div>

                      {/* Prominent Departure Time + Live Hours-Before-Departure Countdown */}
                      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200/80 bg-surface-2 px-3 py-2">
                        <CalendarClock className="h-4 w-4 shrink-0 text-accent" />
                        <span className="font-display text-[15px] font-bold tabular-nums text-slate-900">
                          {dep.timeLabel}
                        </span>
                        <span className="text-xs font-medium text-slate-600">{dep.dateLabel}</span>
                        {dep.countdownLabel && (
                          <Pill tone={dep.tone}>{dep.countdownLabel}</Pill>
                        )}
                        <span className="ml-auto inline-flex items-center gap-1 text-xs text-slate-500">
                          <Route className="h-3.5 w-3.5 text-gold-400" />
                          {trip.pickup_points.length} stop{trip.pickup_points.length > 1 ? 's' : ''}
                        </span>
                      </div>
                    </div>

                    <div className="shrink-0 rounded-xl border border-amber-500/30 bg-amber-50 px-3 py-1.5 text-center">
                      <div className="flex items-center justify-center gap-1 font-display text-base font-bold tabular-nums text-amber-900">
                        <Ticket className="h-3.5 w-3.5 text-gold-400" />
                        {trip.ticket_cost}
                      </div>
                      <div className="text-[10px] font-medium text-amber-800/80">max / seat</div>
                    </div>
                  </div>

                  {/* Compact Stop Chips */}
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {trip.pickup_points.map((stop, idx) => (
                      <span
                        key={stop.id}
                        className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-surface-2 px-2.5 py-0.5 text-[11px] font-medium text-slate-700"
                      >
                        <span className="font-mono text-[10px] font-bold text-accent">{idx + 1}</span>
                        {stop.label}
                      </span>
                    ))}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-3 text-xs">
                    <div className="flex items-center gap-2 text-slate-500">
                      <Car className="h-3.5 w-3.5 text-slate-400" />
                      <span className="font-semibold text-slate-900">{trip.driver_name}</span>
                      {trip.driver_verified && (
                        <span
                          title="Admin-verified Mapúa driver"
                          className="inline-flex items-center gap-0.5 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300"
                        >
                          <ShieldCheck className="h-3 w-3" />
                          Verified
                        </span>
                      )}
                      {trip.driver_avg_rating != null && (
                        <span className="inline-flex items-center gap-0.5 text-amber-700 font-semibold">
                          <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                          {trip.driver_avg_rating.toFixed(1)}
                        </span>
                      )}
                      <span className="hidden sm:inline">·</span>
                      <span className="hidden items-center gap-1 sm:inline-flex">
                        {Array.from({ length: trip.total_seats }).map((_, i) => (
                          <span
                            key={i}
                            className={`h-2 w-2 rounded-full ${
                              i < seatsTaken ? 'bg-[#9E1B22]' : 'border border-slate-400'
                            }`}
                          />
                        ))}
                        <span className="ml-1 tabular-nums">{trip.available_seats} left</span>
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenTripWorkspace(trip.id);
                        }}
                        className={btn('secondary', 'sm')}
                      >
                        <MapPin className="h-3.5 w-3.5 text-hig-accent" />
                        Live Route &amp; ETA
                      </button>
                      <span className="text-[12px] font-semibold text-hig-accent lg:hidden">
                        Select Stop →
                      </span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Right: Sticky Desktop Route Preview & Booking Panel */}
          {selectedTrip && (
            <div className="hidden lg:sticky lg:top-20 lg:col-span-6 lg:block">
              {renderDetailPanel(selectedTrip)}
            </div>
          )}
        </div>
      )}

      {/* Mobile Slide-Up Route & Booking Sheet (portaled to body to escape transform stacking contexts) */}
      {mobileSheetOpen &&
        selectedTrip &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Route and seat booking"
            className="fixed inset-0 z-[70] flex items-end bg-black/65 pt-12 backdrop-blur-sm lg:hidden"
            onClick={(e) => {
              if (e.target === e.currentTarget) setMobileSheetOpen(false);
            }}
          >
            <div className="max-h-full w-full overflow-y-auto rounded-t-[28px] border-t border-[var(--hig-separator)] bg-paper px-4 pb-8 shadow-hig-sheet animate-sheet-in">
              <div className="sticky top-0 z-10 -mx-4 mb-3 border-b border-[var(--hig-separator)] bg-paper px-4 pb-2.5">
                <SheetHandle />
                <div className="flex items-center justify-between pt-0.5">
                  <span className="text-[14px] font-semibold text-hig-label">Route &amp; Seat Booking</span>
                  <button
                    type="button"
                    onClick={() => setMobileSheetOpen(false)}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-full text-slate-500 transition hover:bg-surface-2 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9E1B22]"
                    aria-label="Close"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
              </div>
              {renderDetailPanel(selectedTrip)}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
