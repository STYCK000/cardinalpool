import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Clock,
  Lock,
  MapPin,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { Trip } from '../types';
import { apiRequest } from '../services/api';
import { GeoPlace } from '../services/geo';
import { evaluateClientTripEditWindow } from '../config/tripPolicies';
import { DateTimePicker } from './DateTimePicker';
import { LocationSearchField } from './LocationSearchField';
import { Pill, SelectMenu, Spinner, btn, inputCls, labelCls } from './ui';

interface DraftEditPickup {
  id?: string;
  label: string;
  address: string;
  lat: number;
  lng: number;
  estimatedOffsetMinutes: number;
}

interface SuggestedPickupResponse {
  suggestions: Array<{
    label: string;
    address: string;
    lat: number;
    lng: number;
    estimatedOffsetMinutes: number;
  }>;
  targetStops: number;
}

interface EditTripModalProps {
  trip: Trip;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}

function toLocalDatetimeValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export const EditTripModal: React.FC<EditTripModalProps> = ({ trip, onClose, onSaved }) => {
  const phaseInfo = useMemo(() => evaluateClientTripEditWindow(trip.departure_time), [trip.departure_time]);
  const isFullEdit = phaseInfo.phase === 'FULL_EDIT';
  const isProtected = phaseInfo.phase === 'PROTECTED_ADJUSTMENTS';
  const isLocked = phaseInfo.phase === 'PRE_DEPARTURE_LOCK';

  const activeBookings = useMemo(
    () => (trip.bookings || []).filter((b) => b.status === 'CONFIRMED' || b.status === 'BOARDED'),
    [trip.bookings]
  );

  const bookedCountByStopId = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of activeBookings) {
      map.set(b.pickup_point_id, (map.get(b.pickup_point_id) || 0) + (b.seats_booked || 1));
    }
    return map;
  }, [activeBookings]);

  const isGoingHome = trip.trip_direction === 'FROM_CAMPUS';
  const [origin, setOrigin] = useState<GeoPlace>({
    name: isGoingHome ? trip.destination_name : trip.origin_name,
    address: isGoingHome ? trip.destination_name : trip.origin_name,
    lat: Number(isGoingHome ? trip.destination_lat : trip.origin_lat),
    lng: Number(isGoingHome ? trip.destination_lng : trip.origin_lng),
  });
  const [originQuery, setOriginQuery] = useState(
    isGoingHome ? trip.destination_name : trip.origin_name
  );
  const [pickupQuery, setPickupQuery] = useState('');
  const [departureLocal, setDepartureLocal] = useState(() =>
    toLocalDatetimeValue(new Date(trip.departure_time))
  );
  const [totalSeats, setTotalSeats] = useState<number>(trip.total_seats);
  const [notes, setNotes] = useState<string>(trip.notes || '');
  const [pickups, setPickups] = useState<DraftEditPickup[]>(() =>
    trip.pickup_points.map((p) => ({
      id: p.id,
      label: p.label,
      address: p.address,
      lat: Number(p.lat),
      lng: Number(p.lng),
      estimatedOffsetMinutes: p.estimated_offset_minutes || 15,
    }))
  );

  const [suggesting, setSuggesting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const keptStopIds = useMemo(() => new Set(pickups.filter((p) => p.id).map((p) => p.id as string)), [pickups]);
  const removedBookedSeats = useMemo(
    () =>
      activeBookings
        .filter((b) => !keptStopIds.has(b.pickup_point_id))
        .reduce((sum, b) => sum + (b.seats_booked || 1), 0),
    [activeBookings, keptStopIds]
  );
  const remainingBookedSeats = useMemo(
    () =>
      activeBookings
        .filter((b) => keptStopIds.has(b.pickup_point_id))
        .reduce((sum, b) => sum + (b.seats_booked || 1), 0),
    [activeBookings, keptStopIds]
  );

  const minSeats = Math.max(1, remainingBookedSeats);
  const maxSeats = isLocked ? Math.max(minSeats, trip.total_seats) : 8;
  const safeTotalSeats = Math.min(Math.max(totalSeats, minSeats), maxSeats);
  const minEditDate = useMemo(
    () => new Date(Date.now() + (isFullEdit ? 2 * 60 : 30) * 60 * 1000),
    [isFullEdit]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, submitting]);

  const originalDepMs = new Date(trip.departure_time).getTime();
  const nextDepMs = new Date(departureLocal).getTime();
  const shiftMinutes = Number.isNaN(nextDepMs) ? 0 : Math.round((nextDepMs - originalDepMs) / 60000);
  const shiftExceedsProtected = isProtected && Math.abs(shiftMinutes) > phaseInfo.maxShiftMinutes;

  const handleAddStop = (place: GeoPlace) => {
    setPickups((prev) => [
      ...prev,
      {
        label: place.name,
        address: place.address || place.name,
        lat: place.lat,
        lng: place.lng,
        estimatedOffsetMinutes: (prev.length + 1) * 12,
      },
    ]);
    setPickupQuery('');
  };

  const handleRemoveStop = (index: number) => {
    if (pickups.length <= 1) {
      setError('A trip must have at least one pick-up point.');
      return;
    }
    const target = pickups[index];
    if (target.id && bookedCountByStopId.has(target.id) && !isFullEdit) {
      setError('Booked pick-up stops cannot be removed within 8 hours of departure.');
      return;
    }
    setError(null);
    setPickups((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleMoveStop = (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= pickups.length) return;
    setPickups((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
  };

  const handleAutoSuggest = async () => {
    setError(null);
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
                totalSeats: safeTotalSeats,
              }
            : {
                tripDirection: 'TO_CAMPUS',
                originLat: origin.lat,
                originLng: origin.lng,
                totalSeats: safeTotalSeats,
              }
        ),
      });
      if (res.suggestions.length > 0) {
        setPickups(
          res.suggestions.map((s) => ({
            label: s.label,
            address: s.address,
            lat: s.lat,
            lng: s.lng,
            estimatedOffsetMinutes: s.estimatedOffsetMinutes,
          }))
        );
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSuggesting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (shiftExceedsProtected) {
      setError(`Within 8 hours of departure, you can shift departure time by at most ±${phaseInfo.maxShiftMinutes} minutes.`);
      return;
    }

    const payload: Record<string, unknown> = {
      totalSeats: safeTotalSeats,
      notes,
    };

    const stopsDirty =
      pickups.length !== trip.pickup_points.length ||
      pickups.some((p, idx) => {
        const orig = trip.pickup_points[idx];
        if (!orig) return true;
        return (
          p.id !== orig.id ||
          p.label.trim() !== orig.label ||
          (p.address.trim() || p.label.trim()) !== orig.address ||
          Math.abs(p.lat - Number(orig.lat)) > 1e-5 ||
          Math.abs(p.lng - Number(orig.lng)) > 1e-5
        );
      });

    if (!isLocked) {
      const depDate = new Date(departureLocal);
      if (Number.isNaN(depDate.getTime())) {
        setError('Please select a valid departure date and time.');
        return;
      }
      if (Math.abs(depDate.getTime() - new Date(trip.departure_time).getTime()) >= 60 * 1000) {
        payload.departureTime = depDate.toISOString();
      }
      if (stopsDirty) {
        payload.pickupPoints = pickups.map((p, idx) => ({
          ...(p.id ? { id: p.id } : {}),
          label: p.label.trim(),
          address: p.address.trim() || p.label.trim(),
          lat: p.lat,
          lng: p.lng,
          estimatedOffsetMinutes: p.estimatedOffsetMinutes || (idx + 1) * 10,
        }));
      }
    }

    if (isFullEdit) {
      if (isGoingHome) {
        payload.destinationName = origin.name;
        payload.destinationLat = origin.lat;
        payload.destinationLng = origin.lng;
      } else {
        payload.originName = origin.name;
        payload.originLat = origin.lat;
        payload.originLng = origin.lng;
      }
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{ message: string }>(`/trips/${trip.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      await onSaved(res.message);
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const seatOptions = Array.from({ length: maxSeats - minSeats + 1 }, (_, i) => {
    const val = minSeats + i;
    return {
      value: String(val),
      label: `${val} seat${val > 1 ? 's' : ''}`,
      description:
        val === remainingBookedSeats && remainingBookedSeats > 0
          ? 'Matches booked riders (closes unsold seats)'
          : `${val - remainingBookedSeats} open`,
    };
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-trip-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="relative flex max-h-[94dvh] w-full max-w-2xl flex-col overflow-hidden rounded-[24px] border border-slate-200 bg-surface shadow-lift"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200/80 px-5 py-4 sm:px-6">
          <div>
            <h2 id="edit-trip-title" className="font-display text-lg font-bold tracking-[-0.025em] text-slate-900">
              Edit scheduled trip
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {isGoingHome
                ? `Mapúa Intramuros → ${trip.destination_name}`
                : `${trip.origin_name} → Mapúa Intramuros`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close edit trip modal"
            className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-500 transition hover:bg-surface-2 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6">
          {/* Active Fairness Phase Banner */}
          <div className="rounded-2xl border border-slate-200 bg-surface-2 p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Pill tone={isFullEdit ? 'green' : isProtected ? 'amber' : 'rose'}>
                {phaseInfo.label}
              </Pill>
              <span className="text-xs font-medium text-slate-600 tabular-nums">
                {activeBookings.length} booked rider{activeBookings.length === 1 ? '' : 's'}
              </span>
            </div>
            <p className="text-xs leading-relaxed text-slate-600">{phaseInfo.description}</p>
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-50 p-3 text-xs text-rose-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Origin (Full Edit only) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="edit-trip-origin" className={labelCls}>
                {isGoingHome ? 'Final destination' : 'Starting point'}
              </label>
              {!isFullEdit && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                  <Lock className="h-3 w-3" />
                  Locked under 8h
                </span>
              )}
            </div>
            {isFullEdit ? (
              <LocationSearchField
                id="edit-trip-origin"
                value={originQuery}
                selectedName={origin.name}
                onChange={setOriginQuery}
                onSelect={(place) => {
                  setOrigin(place);
                  setOriginQuery(place.name);
                }}
                placeholder="Search starting landmark or city"
              />
            ) : (
              <div className="rounded-xl border border-slate-200 bg-surface-2 px-4 py-2.5 text-sm font-medium text-slate-700">
                {origin.name}
              </div>
            )}
          </div>

          {/* Departure Time & Total Seats */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="edit-trip-departure" className="text-xs font-medium text-slate-600">
                  Departure date &amp; time
                </label>
                {isProtected && (
                  <span className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                    Max ±60 min shift
                  </span>
                )}
                {isLocked && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                    <Lock className="h-3 w-3" />
                    Locked under 2h
                  </span>
                )}
              </div>
              {isLocked ? (
                <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-surface-2 px-3.5 py-2.5 text-sm text-slate-700">
                  <Clock className="h-4 w-4 text-slate-400" />
                  {new Date(trip.departure_time).toLocaleString(undefined, {
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric',
                    hour: 'numeric',
                    minute: '2-digit',
                  })}
                </div>
              ) : (
                <DateTimePicker
                  id="edit-trip-departure"
                  value={departureLocal}
                  onChange={setDepartureLocal}
                  minDate={minEditDate}
                />
              )}
              {isProtected && shiftMinutes !== 0 && (
                <p
                  className={`mt-1 text-[11px] font-medium ${
                    shiftExceedsProtected ? 'text-rose-700' : 'text-amber-700 dark:text-amber-300'
                  }`}
                >
                  Shifting by {shiftMinutes > 0 ? `+${shiftMinutes}` : shiftMinutes} min
                  {shiftExceedsProtected
                    ? ' — exceeds ±60 min limit.'
                    : ' · booked riders will be notified and get a free opt-out.'}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="edit-trip-seats" className={labelCls}>
                Total seats {isLocked ? '(close unsold only)' : `(min ${minSeats})`}
              </label>
              <SelectMenu
                id="edit-trip-seats"
                variant="field"
                ariaLabel="Total seats"
                value={String(safeTotalSeats)}
                onChange={(v) => setTotalSeats(Number(v))}
                options={seatOptions}
              />
            </div>
          </div>

          {/* Pickup Stops */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-700">
                {isGoingHome
                  ? `Drop-off stops along your way home (${pickups.length})`
                  : `Pick-up stops along your route (${pickups.length})`}
              </div>
              {isFullEdit && activeBookings.length === 0 && (
                <button
                  type="button"
                  onClick={handleAutoSuggest}
                  disabled={suggesting}
                  className={btn('secondary', 'sm')}
                >
                  {suggesting ? <Spinner className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5 text-gold-400" />}
                  Auto-suggest ({Math.min(safeTotalSeats, 5)} stops)
                </button>
              )}
              {isLocked && (
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                  <Lock className="h-3 w-3" />
                  Stops locked under 2h
                </span>
              )}
            </div>

            <div className="space-y-2">
              {pickups.map((stop, idx) => {
                const bookedAtStop = stop.id ? bookedCountByStopId.get(stop.id) || 0 : 0;
                const stopLocked = isLocked || (isProtected && bookedAtStop > 0);
                return (
                  <div
                    key={stop.id || `${stop.label}-${idx}`}
                    className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-surface-2 px-3 py-2.5"
                  >
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gold-400 font-mono text-[11px] font-bold text-[#0A0909]">
                      {idx + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-slate-900">
                        <span className="truncate">{stop.label}</span>
                        {bookedAtStop > 0 && (
                          <Pill tone={isFullEdit ? 'amber' : 'cardinal'}>
                            {bookedAtStop} seat{bookedAtStop > 1 ? 's' : ''} booked
                          </Pill>
                        )}
                        {stopLocked && bookedAtStop > 0 && (
                          <Lock className="h-3.5 w-3.5 text-slate-400" aria-label="Locked stop" />
                        )}
                      </div>
                      <div className="truncate text-[11px] text-slate-500">{stop.address}</div>
                    </div>

                    {!isLocked && (
                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => handleMoveStop(idx, -1)}
                          disabled={idx === 0}
                          aria-label="Move stop earlier"
                          className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl text-slate-500 transition hover:bg-surface disabled:cursor-not-allowed disabled:opacity-30"
                        >
                          <ArrowUp className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveStop(idx, 1)}
                          disabled={idx === pickups.length - 1}
                          aria-label="Move stop later"
                          className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl text-slate-500 transition hover:bg-surface disabled:cursor-not-allowed disabled:opacity-30"
                        >
                          <ArrowDown className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveStop(idx)}
                          disabled={stopLocked || pickups.length <= 1}
                          aria-label="Remove stop"
                          className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl text-rose-600 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-30"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {!isLocked && pickups.length < 10 && (
              <div className="space-y-1">
                <label htmlFor="edit-trip-add-stop" className="flex items-center gap-1 text-[11px] font-medium text-slate-500">
                  <MapPin className="h-3 w-3 text-accent" />
                  Add another pick-up stop
                </label>
                <LocationSearchField
                  id="edit-trip-add-stop"
                  value={pickupQuery}
                  onChange={setPickupQuery}
                  onSelect={handleAddStop}
                  placeholder="Search landmark along your route to add..."
                />
              </div>
            )}

            {removedBookedSeats > 0 && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-50 p-3 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <span>
                  You removed a stop with <strong>{removedBookedSeats}</strong> booked seat(s). Saving will automatically notify and refund those riders <strong>100%</strong>.
                </span>
              </div>
            )}
          </div>

          {/* Trip Notes */}
          <div>
            <label htmlFor="edit-trip-notes" className={labelCls}>
              Driver notes (always editable)
            </label>
            <textarea
              id="edit-trip-notes"
              rows={2}
              maxLength={500}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Meeting landmark, gate info, or traffic heads-up for riders..."
              className={inputCls}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200/80 bg-surface-2/60 px-5 pb-[max(14px,env(safe-area-inset-bottom))] pt-3.5 sm:px-6 sm:py-3.5">
          <button type="button" onClick={onClose} disabled={submitting} className={btn('secondary', 'sm')}>
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting || shiftExceedsProtected}
            className={btn('primary', 'sm')}
          >
            {submitting && <Spinner className="h-3.5 w-3.5" />}
            Save trip changes
          </button>
        </div>
      </form>
    </div>
  );
};
