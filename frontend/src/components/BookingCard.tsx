import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, KeyRound, MapPin, Star, Ticket } from 'lucide-react';
import { TripBookingItem } from '../types';
import { TicketBadge } from './TicketBadge';
import { Pill, Spinner, StatusPill, btn, cardCls } from './ui';

interface BookingCardProps {
  booking: TripBookingItem;
  onTrack: (tripId: string) => void;
  onCancel: (bookingId: string) => Promise<void>;
  onConfirmArrival?: (bookingId: string) => Promise<void>;
  onRateDriver?: (booking: TripBookingItem) => void;
}

export const BookingCard: React.FC<BookingCardProps> = ({
  booking: b,
  onTrack,
  onCancel,
  onConfirmArrival,
  onRateDriver,
}) => {
  const [cancelling, setCancelling] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const handleCancel = async () => {
    setCancelling(true);
    try {
      await onCancel(b.id);
      setConfirmCancel(false);
    } finally {
      setCancelling(false);
    }
  };

  const handleConfirm = async () => {
    if (!onConfirmArrival) return;
    setConfirming(true);
    try {
      await onConfirmArrival(b.id);
    } finally {
      setConfirming(false);
    }
  };

  const departure = b.departure_time ? new Date(b.departure_time) : null;
  const isEnded =
    b.status === 'COMPLETED' ||
    b.status === 'CANCELLED' ||
    b.status === 'REFUNDED' ||
    b.trip_status === 'COMPLETED' ||
    b.trip_status === 'CANCELLED';

  const canConfirmArrival =
    !isEnded && b.trip_status === 'IN_PROGRESS' && !b.rider_confirmed && Boolean(onConfirmArrival);

  return (
    <div className={`${cardCls} flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between`}>
      <div className="min-w-0 space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill status={b.status} />
          <TicketBadge color={b.ticket_color} />
          {b.distance_km != null && b.distance_km > 0 && (
            <span className="text-xs font-medium tabular-nums text-slate-500">
              {Number(b.distance_km).toFixed(1)} km
            </span>
          )}
          {departure && (
            <span className="text-xs text-slate-500">
              {departure.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}
              {', '}
              {departure.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-display text-[17px] font-bold tracking-[-0.02em] text-slate-900">
          <span>{b.pickup_label}</span>
          <ArrowRight className="h-4 w-4 text-accent" aria-label="to" />
          <span>Mapúa Intramuros</span>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-500">
          <span>
            Driver <span className="font-semibold text-slate-900">{b.driver_name}</span>
            {b.driver_avg_rating != null && (
              <span className="ml-1.5 inline-flex items-center gap-0.5 rounded-full bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-500/30">
                <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                {b.driver_avg_rating.toFixed(1)}
              </span>
            )}
          </span>
          <span className="inline-flex items-center gap-1.5">
            {b.vehicle_make} {b.vehicle_model}
            {b.vehicle_plate_number && (
              <span className="rounded border border-slate-200 bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] text-slate-700">
                {b.vehicle_plate_number}
              </span>
            )}
          </span>
          <span className="inline-flex items-center gap-1 font-semibold tabular-nums text-amber-800">
            <Ticket className="h-3.5 w-3.5 text-gold-400" />
            {b.tickets_escrowed}{' '}
            {b.status === 'COMPLETED'
              ? 'tickets transferred'
              : b.status === 'REFUNDED'
                ? 'tickets released'
                : 'tickets held'}
          </span>
        </div>

        {!isEnded && b.completion_pin && (
          <div className="inline-flex items-center gap-2.5 rounded-xl border border-slate-200 bg-surface-2 px-3.5 py-2 text-xs">
            <KeyRound className="h-3.5 w-3.5 text-accent" />
            <span className="text-slate-600">Completion PIN</span>
            <span className="font-mono text-sm font-bold tracking-[0.22em] text-slate-900">
              {b.completion_pin}
            </span>
            {b.rider_confirmed && <Pill tone="green">Arrival confirmed</Pill>}
          </div>
        )}
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {!isEnded && (
          <button type="button" onClick={() => onTrack(b.trip_id)} className={btn('secondary', 'sm')}>
            <MapPin className="h-3.5 w-3.5 text-accent" />
            Track live
          </button>
        )}
        {canConfirmArrival && (
          <button
            type="button"
            onClick={handleConfirm}
            disabled={confirming}
            className={btn('success', 'sm')}
          >
            {confirming ? <Spinner className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
            Confirm arrival
          </button>
        )}
        {b.status === 'COMPLETED' && !b.rider_has_rated && onRateDriver && (
          <button type="button" onClick={() => onRateDriver(b)} className={btn('primary', 'sm')}>
            <Star className="h-3.5 w-3.5 fill-amber-300 text-amber-300" />
            Rate driver
          </button>
        )}
        {b.status === 'COMPLETED' && b.rider_has_rated && (
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">
            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
            Rated {b.rider_rating_stars}/5
          </span>
        )}
        {b.status === 'CONFIRMED' &&
          (confirmCancel ? (
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleCancel}
                disabled={cancelling}
                className={btn('danger', 'sm')}
              >
                {cancelling && <Spinner className="h-3.5 w-3.5" />}
                Confirm cancel
              </button>
              <button
                type="button"
                onClick={() => setConfirmCancel(false)}
                disabled={cancelling}
                className={btn('secondary', 'sm')}
              >
                Keep seat
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmCancel(true)}
              disabled={cancelling}
              className={btn('danger', 'sm')}
            >
              Cancel and release
            </button>
          ))}
      </div>
    </div>
  );
};
