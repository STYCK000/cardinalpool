import React, { useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Car,
  CheckCircle2,
  KeyRound,
  MapPin,
  Route,
  Star,
  Ticket,
  UserCheck,
} from 'lucide-react';
import { MAPUA_INTRAMUROS_COORDS, Trip, TripBookingItem } from '../types';
import {
  estimateRoadDistanceKm,
  getTicketTierByColor,
  getTicketTierByDistance,
} from '../config/ticketTiers';
import { TicketBadge, TicketTierLegend } from './TicketBadge';
import { Pill, Spinner, StatusPill, btn, cardCls } from './ui';

interface TripCardProps {
  trip: Trip;
  isOwnTrip: boolean;
  riderTicketBalance?: number;
  onBook: (tripId: string, pickupPointId: string) => Promise<void>;
  onOpenMap: (tripId: string) => void;
  onStartTrip?: (tripId: string) => Promise<void>;
  onCompleteTrip?: (tripId: string, pins?: Record<string, string>) => Promise<void>;
  onMarkBoarded?: (bookingId: string) => Promise<void>;
  onRateRider?: (booking: TripBookingItem, tripOrigin: string) => void;
}

export const TripCard: React.FC<TripCardProps> = ({
  trip,
  isOwnTrip,
  riderTicketBalance = 0,
  onBook,
  onOpenMap,
  onStartTrip,
  onCompleteTrip,
  onMarkBoarded,
  onRateRider,
}) => {
  const [selectedPickupId, setSelectedPickupId] = useState<string>(
    trip.pickup_points[0]?.id || ''
  );
  const [busy, setBusy] = useState(false);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [showCompletePanel, setShowCompletePanel] = useState(false);
  const [pinInputs, setPinInputs] = useState<Record<string, string>>({});

  const selectedStop =
    trip.pickup_points.find((p) => p.id === selectedPickupId) ?? trip.pickup_points[0];

  const estimatedPickupDistanceKm = selectedStop
    ? estimateRoadDistanceKm(
        { lat: selectedStop.lat, lng: selectedStop.lng },
        { lat: MAPUA_INTRAMUROS_COORDS[0], lng: MAPUA_INTRAMUROS_COORDS[1] }
      )
    : Number(trip.distance_km || 0);

  const previewTier = selectedStop
    ? getTicketTierByDistance(estimatedPickupDistanceKm)
    : getTicketTierByColor(trip.ticket_color);

  const tripHeaderTier = getTicketTierByColor(trip.ticket_color);
  const hasEnoughTickets = riderTicketBalance >= previewTier.ticketCost;

  const handleBookClick = async () => {
    if (!selectedPickupId || !hasEnoughTickets) return;
    setBusy(true);
    try {
      await onBook(trip.id, selectedPickupId);
    } finally {
      setBusy(false);
    }
  };

  const runAction = async (key: string, fn?: () => Promise<void>) => {
    if (!fn) return;
    setActionBusy(key);
    try {
      await fn();
    } finally {
      setActionBusy(null);
    }
  };

  const departure = new Date(trip.departure_time);
  const dayLabel = departure.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  const timeLabel = departure.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });

  const bookedRiders = trip.bookings || [];
  const activeRiders = bookedRiders.filter((b) => b.status === 'CONFIRMED' || b.status === 'BOARDED');
  const isEnded = trip.status === 'COMPLETED' || trip.status === 'CANCELLED';
  const totalHeldTickets = bookedRiders.reduce((sum, b) => sum + (b.tickets_escrowed || 0), 0);
  const totalEstimatedCashPhp = bookedRiders.reduce((sum, b) => sum + (b.payout_php || 0), 0);
  const seatsTaken = trip.total_seats - trip.available_seats;

  const allRidersReadyForCompletion = activeRiders.every(
    (b) => b.rider_confirmed || (pinInputs[b.id] && pinInputs[b.id].trim().length === 4)
  );

  const handleConfirmComplete = async () => {
    if (!onCompleteTrip) return;
    await runAction('complete', async () => {
      await onCompleteTrip(trip.id, pinInputs);
      setShowCompletePanel(false);
    });
  };

  return (
    <article className={`${cardCls} flex flex-col`}>
      <div className="space-y-5 p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill status={trip.status} />
              <TicketBadge color={tripHeaderTier.color} />
              <span className="text-xs text-slate-500">
                {trip.driver_role === 'FACULTY' ? 'Faculty driver' : 'Student driver'}
              </span>
            </div>
            <h3 className="mt-2 text-lg font-semibold leading-tight tracking-tight text-slate-900">
              {trip.origin_name}
            </h3>
            <p className="mt-0.5 text-sm text-slate-500">
              to Mapúa Intramuros
              {trip.distance_km ? ` • ${Number(trip.distance_km).toFixed(1)} km route` : ''}
            </p>
          </div>

          <div className="shrink-0 rounded-xl bg-gold-400/15 px-3 py-2 text-center ring-1 ring-gold-500/30">
            <div className="flex items-center justify-center gap-1 text-lg font-semibold tabular-nums text-amber-900">
              <Ticket className="h-4 w-4 text-gold-600" />
              {isOwnTrip ? trip.ticket_cost : previewTier.ticketCost}
            </div>
            <div className="text-[11px] text-amber-800/70">tickets / seat</div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl bg-slate-50 p-3.5 text-sm">
          <div className="flex items-start gap-2.5">
            <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
            <div>
              <div className="font-semibold leading-tight text-slate-900">{dayLabel}</div>
              <div className="text-xs text-slate-500">{timeLabel}</div>
            </div>
          </div>

          <div>
            <div className="flex items-center gap-1" aria-hidden>
              {Array.from({ length: trip.total_seats }).map((_, i) => (
                <span
                  key={i}
                  className={`h-2.5 w-2.5 rounded-full ${
                    i < seatsTaken ? 'bg-cardinal-700' : 'border-2 border-slate-300 bg-surface'
                  }`}
                />
              ))}
            </div>
            <div className="mt-1 text-xs text-slate-600">
              <span className="font-semibold text-slate-900">{trip.available_seats}</span> of{' '}
              {trip.total_seats} seats open
            </div>
          </div>

          <div className="col-span-2 flex items-center gap-2.5 border-t border-slate-200/80 pt-3">
            <Car className="h-4 w-4 shrink-0 text-slate-400" />
            <div className="min-w-0 text-xs text-slate-600">
              <span className="font-semibold text-slate-900">{trip.driver_name}</span>
              {trip.driver_avg_rating != null && (
                <span className="ml-1.5 inline-flex items-center gap-0.5 rounded-full bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200">
                  <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                  {trip.driver_avg_rating.toFixed(1)}
                  {trip.driver_rating_count ? ` (${trip.driver_rating_count})` : ''}
                </span>
              )}
              <span className="mx-1.5 text-slate-300">|</span>
              {trip.vehicle_color} {trip.vehicle_make} {trip.vehicle_model}
              <span className="ml-1.5 rounded bg-surface px-1.5 py-0.5 font-mono text-[11px] text-slate-700 ring-1 ring-slate-200">
                {trip.vehicle_plate_number}
              </span>
            </div>
          </div>
        </div>

        {isOwnTrip && (
          <div className="space-y-3 rounded-xl border border-cardinal-100 bg-cardinal-50/50 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-sm font-semibold text-accent">
                <UserCheck className="h-4 w-4 text-accent" />
                Riders on this trip ({bookedRiders.length})
              </div>
              {totalHeldTickets > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <Pill tone="amber">{totalHeldTickets} tickets held</Pill>
                  {totalEstimatedCashPhp > 0 && (
                    <Pill tone="green">₱{totalEstimatedCashPhp.toLocaleString()} payout value</Pill>
                  )}
                </div>
              )}
            </div>

            {bookedRiders.length === 0 ? (
              <p className="text-xs leading-relaxed text-slate-500">
                Nobody has booked yet. Riders and their pick-up stops will show up here.
              </p>
            ) : (
              <ul className="space-y-2">
                {bookedRiders.map((b) => (
                  <li
                    key={b.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-surface p-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-slate-900">
                        {b.rider_name}
                        <Pill>{b.rider_role === 'FACULTY' ? 'Faculty' : 'Student'}</Pill>
                        <TicketBadge color={b.ticket_color} showPayout />
                        {b.rider_avg_rating != null && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200">
                            <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                            {b.rider_avg_rating.toFixed(1)}
                          </span>
                        )}
                        <Pill tone={b.status === 'BOARDED' ? 'green' : 'amber'}>
                          {b.status === 'BOARDED' ? 'Picked up' : b.status === 'COMPLETED' ? 'Completed' : 'Waiting'}
                        </Pill>
                        {b.rider_confirmed && b.status !== 'COMPLETED' && (
                          <Pill tone="green">Arrival confirmed</Pill>
                        )}
                      </div>
                      {b.rider_department && (
                        <div className="text-xs text-slate-500">
                          {b.rider_department}
                          {b.rider_university_id ? `, ID ${b.rider_university_id}` : ''}
                        </div>
                      )}
                      <div className="flex items-start gap-1.5 pt-0.5 text-xs font-semibold text-accent">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-600" />
                        <span>
                          {b.pickup_sequence ? `Stop ${b.pickup_sequence} at ` : ''}
                          {b.pickup_label}
                          {b.distance_km ? ` (${Number(b.distance_km).toFixed(1)} km)` : ''}
                          {b.pickup_address && (
                            <span className="block font-normal text-slate-500">{b.pickup_address}</span>
                          )}
                        </span>
                      </div>
                    </div>

                    {trip.status === 'COMPLETED' && !b.driver_has_rated && onRateRider && (
                      <button
                        type="button"
                        onClick={() => onRateRider(b, trip.origin_name)}
                        className={btn('primary', 'sm')}
                      >
                        <Star className="h-3.5 w-3.5 fill-amber-300 text-amber-300" />
                        Rate rider
                      </button>
                    )}
                    {trip.status === 'COMPLETED' && b.driver_has_rated && (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 ring-1 ring-amber-200">
                        <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                        Rated {b.driver_rating_stars}/5
                      </span>
                    )}
                    {b.status === 'CONFIRMED' && onMarkBoarded && (
                      <button
                        type="button"
                        disabled={actionBusy === b.id}
                        onClick={() => runAction(b.id, () => onMarkBoarded(b.id))}
                        className={btn('success', 'sm')}
                      >
                        {actionBusy === b.id ? (
                          <Spinner className="h-3.5 w-3.5" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                        Mark picked up
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}

            {showCompletePanel && trip.status === 'IN_PROGRESS' && (
              <div className="space-y-3 rounded-xl border border-amber-200 bg-surface p-3.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                  <KeyRound className="h-4 w-4 text-accent" />
                  Confirm arrival to release held tickets
                </div>
                {activeRiders.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No active riders on this trip. You can finalize and mark the trip completed now.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    <p className="text-xs text-slate-500">
                      Each rider can tap <strong>Confirm arrival</strong> on their booking, or give you their 4-digit completion PIN below.
                    </p>
                    {activeRiders.map((b) => (
                      <div
                        key={b.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs"
                      >
                        <div className="font-medium text-slate-800">{b.rider_name}</div>
                        {b.rider_confirmed ? (
                          <Pill tone="green">Confirmed by rider</Pill>
                        ) : (
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={4}
                            placeholder="4-digit PIN"
                            value={pinInputs[b.id] || ''}
                            onChange={(e) =>
                              setPinInputs((prev) => ({
                                ...prev,
                                [b.id]: e.target.value.replace(/\D/g, '').slice(0, 4),
                              }))
                            }
                            className="w-28 rounded-lg border border-slate-300 bg-surface px-2.5 py-1.5 text-center font-mono text-sm font-semibold tracking-widest text-slate-900 focus:border-cardinal-600 focus:outline-none focus:ring-2 focus:ring-cardinal-600/20"
                          />
                        )}
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowCompletePanel(false)}
                    className={btn('secondary', 'sm')}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={actionBusy === 'complete' || !allRidersReadyForCompletion}
                    onClick={handleConfirmComplete}
                    className={btn('primary', 'sm')}
                  >
                    {actionBusy === 'complete' && <Spinner className="h-3.5 w-3.5" />}
                    Verify &amp; claim tickets
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        <fieldset className="min-w-0">
          <legend className="mb-2.5 text-xs font-semibold text-slate-700">
            {isOwnTrip ? 'Your route' : 'Choose where you get picked up'}
          </legend>

          <div className="relative">
            <span
              aria-hidden
              className="absolute bottom-4 left-[11px] top-4 w-0.5 rounded-full bg-slate-200"
            />

            <div className="relative flex items-center gap-3 py-1.5">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center">
                <span className="h-3 w-3 rounded-full border-[3px] border-emerald-600 bg-surface" />
              </span>
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-slate-800">{trip.origin_name}</div>
                <div className="text-[11px] text-slate-500">Driver starts here</div>
              </div>
            </div>

            {trip.pickup_points.map((stop, idx) => {
              const ridersAtStop = bookedRiders.filter((b) => b.pickup_point_id === stop.id);
              const selected = !isOwnTrip && selectedPickupId === stop.id;
              const stopKm = estimateRoadDistanceKm(
                { lat: stop.lat, lng: stop.lng },
                { lat: MAPUA_INTRAMUROS_COORDS[0], lng: MAPUA_INTRAMUROS_COORDS[1] }
              );
              const stopTier = getTicketTierByDistance(stopKm);

              return (
                <label
                  key={stop.id}
                  className={`relative my-1 flex items-center gap-3 rounded-xl border px-2 py-2 transition-colors duration-150 focus-within:ring-2 focus-within:ring-cardinal-600/40 ${
                    isOwnTrip ? 'cursor-default' : 'cursor-pointer'
                  } ${
                    selected
                      ? 'border-cardinal-600 bg-cardinal-50/70'
                      : isOwnTrip
                        ? 'border-transparent'
                        : 'border-transparent hover:bg-slate-50'
                  }`}
                >
                  {!isOwnTrip && (
                    <input
                      type="radio"
                      name={`pickup-${trip.id}`}
                      value={stop.id}
                      checked={selectedPickupId === stop.id}
                      onChange={() => setSelectedPickupId(stop.id)}
                      className="sr-only"
                    />
                  )}
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold transition-colors duration-150 ${
                      selected ? 'bg-cardinal-700 text-white' : 'bg-gold-400 text-[#1d1d1f]'
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-slate-900">
                      <span className="truncate">{stop.label}</span>
                      <TicketBadge color={stopTier.color} />
                      {isOwnTrip && ridersAtStop.length > 0 && (
                        <Pill tone="amber">
                          {ridersAtStop.length} rider{ridersAtStop.length > 1 ? 's' : ''}
                        </Pill>
                      )}
                    </div>
                    <div className="truncate text-[11px] text-slate-500">
                      {stop.address} • ~{stopKm} km to campus
                    </div>
                  </div>
                  <span className="shrink-0 text-xs font-medium tabular-nums text-slate-500">
                    +{stop.estimated_offset_minutes} min
                  </span>
                </label>
              );
            })}

            <div className="relative flex items-center gap-3 py-1.5">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center">
                <span className="h-3 w-3 rounded-full bg-cardinal-700 ring-4 ring-cardinal-100" />
              </span>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-800">Mapúa Intramuros</div>
                <div className="text-[11px] text-slate-500">Final stop</div>
              </div>
            </div>
          </div>
        </fieldset>

        {!isOwnTrip && !isEnded && (
          <div className={`rounded-xl border p-3.5 text-xs ${previewTier.borderClass} ${previewTier.surfaceClass}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                <Route className="h-3.5 w-3.5 text-accent" />
                Pre-Booking Ticket Preview
              </div>
              <TicketTierLegend compact />
            </div>

            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <TicketBadge color={previewTier.color} showDistance />
                <span className="font-medium text-slate-700">
                  ~{estimatedPickupDistanceKm} km from {selectedStop?.label || 'stop'}
                </span>
              </div>
              <div className="font-semibold tabular-nums text-slate-900">
                {previewTier.ticketCost} tickets held
              </div>
            </div>

            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-900/[0.08] pt-2">
              <span className="text-slate-600">
                Your wallet: <strong className="tabular-nums text-slate-900">{riderTicketBalance} tickets</strong>
              </span>
              {hasEnoughTickets ? (
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Enough tickets ({riderTicketBalance - previewTier.ticketCost} left after hold)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 font-semibold text-rose-700">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Need {previewTier.ticketCost - riderTicketBalance} more tickets
                </span>
              )}
            </div>
          </div>
        )}

        {!isOwnTrip && trip.booking_eligible === false && trip.booking_window_reason && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>{trip.booking_window_reason}</span>
          </div>
        )}
      </div>

      <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-slate-100 px-5 py-4">
        {!isEnded ? (
          <button type="button" onClick={() => onOpenMap(trip.id)} className={btn('secondary', 'sm')}>
            <MapPin className="h-3.5 w-3.5 text-accent" />
            Live route and ETA
          </button>
        ) : (
          <span className="text-xs font-medium text-slate-400">
            {trip.status === 'COMPLETED' ? 'Trip completed' : 'Trip cancelled'}
          </span>
        )}

        {!isOwnTrip && (
          <button
            type="button"
            onClick={handleBookClick}
            disabled={busy || !trip.booking_eligible || !selectedPickupId || !hasEnoughTickets}
            className={`ml-auto ${btn('primary')}`}
          >
            {busy && <Spinner />}
            {busy
              ? 'Booking'
              : !trip.booking_eligible
                ? 'Booking closed'
                : !hasEnoughTickets
                  ? 'Insufficient tickets'
                  : `Book seat (${previewTier.ticketCost} tickets)`}
          </button>
        )}

        {isOwnTrip && trip.status === 'SCHEDULED' && onStartTrip && (
          <button
            type="button"
            disabled={actionBusy === 'start'}
            onClick={() => runAction('start', () => onStartTrip(trip.id))}
            className={`ml-auto ${btn('success')}`}
          >
            {actionBusy === 'start' && <Spinner />}
            Start live trip
          </button>
        )}

        {isOwnTrip && trip.status === 'IN_PROGRESS' && onCompleteTrip && !showCompletePanel && (
          <button
            type="button"
            disabled={actionBusy === 'complete'}
            onClick={() => setShowCompletePanel(true)}
            className={`ml-auto ${btn('primary')}`}
          >
            Arrived, claim tickets
          </button>
        )}
      </div>
    </article>
  );
};
