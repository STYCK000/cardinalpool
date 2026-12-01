import React, { useState } from 'react';
import { ArrowRight, CalendarClock, CheckCircle2, KeyRound, MapPin, MessageSquare, Star, Ticket } from 'lucide-react';
import { TripBookingItem } from '../types';
import { evaluateClientCancellationPolicy, formatDepartureCountdown } from '../config/tripPolicies';
import { CancelBookingModal } from './CancelBookingModal';
import { TicketBadge } from './TicketBadge';
import { Pill, Spinner, StatusPill, btn, cardCls } from './ui';

interface BookingCardProps {
  booking: TripBookingItem;
  onTrack: (tripId: string) => void;
  onChat?: (tripId: string) => void;
  onCancel: (bookingId: string, reason?: string) => Promise<void>;
  onConfirmArrival?: (bookingId: string) => Promise<void>;
  onRateDriver?: (booking: TripBookingItem) => void;
}

export const BookingCard: React.FC<BookingCardProps> = ({
  booking: b,
  onTrack,
  onChat,
  onCancel,
  onConfirmArrival,
  onRateDriver,
}) => {
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const cancelPolicy = evaluateClientCancellationPolicy({
    departureTime: b.departure_time,
    bookedAt: b.booked_at,
    scheduleUpdatedAt: b.schedule_updated_at,
    ticketsEscrowed: b.tickets_escrowed,
    tripStatus: b.trip_status,
    bookingStatus: b.status,
  });

  const handleConfirm = async () => {
    if (!onConfirmArrival) return;
    setConfirming(true);
    try {
      await onConfirmArrival(b.id);
    } finally {
      setConfirming(false);
    }
  };

  const dep = formatDepartureCountdown(b.departure_time, b.trip_status);
  const goingHome = b.trip_direction === 'FROM_CAMPUS';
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
          {goingHome && <Pill tone="sky">Going Home</Pill>}
          {!isEnded && b.status === 'CONFIRMED' && cancelPolicy.allowed && (
            <Pill tone={cancelPolicy.badgeTone}>{cancelPolicy.badgeLabel}</Pill>
          )}
          {b.distance_km != null && b.distance_km > 0 && (
            <span className="text-xs font-medium tabular-nums text-slate-500">
              {Number(b.distance_km).toFixed(1)} km
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-display text-[17px] font-bold tracking-[-0.02em] text-slate-900">
          {goingHome ? (
            <>
              <span>Mapúa Intramuros</span>
              <ArrowRight className="h-4 w-4 text-accent" aria-label="to" />
              <span>{b.pickup_label}</span>
            </>
          ) : (
            <>
              <span>{b.pickup_label}</span>
              <ArrowRight className="h-4 w-4 text-accent" aria-label="to" />
              <span>Mapúa Intramuros</span>
            </>
          )}
        </div>

        {b.departure_time && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-display text-sm font-bold tabular-nums text-slate-900">
              <CalendarClock className="h-3.5 w-3.5 text-accent" />
              {dep.timeLabel}
            </span>
            <span className="font-medium text-slate-600">{dep.dateLabel}</span>
            {!isEnded && dep.countdownLabel && <Pill tone={dep.tone}>{dep.countdownLabel}</Pill>}
          </div>
        )}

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

        {(b.status === 'CANCELLED' || b.status === 'REFUNDED') &&
          (b.cancellation_reason || b.refunded_tickets != null) && (
            <div className="rounded-xl border border-slate-200/80 bg-surface-2 px-3 py-2 text-xs text-slate-600">
              {b.refunded_tickets != null && (
                <div className="font-semibold text-slate-800">
                  Refunded {b.refunded_tickets} of {b.tickets_escrowed} tickets
                  {b.driver_compensation_tickets
                    ? ` · ${b.driver_compensation_tickets} compensated to driver`
                    : ''}
                </div>
              )}
              {b.cancellation_reason && (
                <div className="mt-0.5 text-slate-500">Reason: {b.cancellation_reason}</div>
              )}
            </div>
          )}
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {!isEnded && onChat && (
          <button type="button" onClick={() => onChat(b.trip_id)} className={btn('secondary', 'sm')}>
            <MessageSquare className="h-3.5 w-3.5 text-accent" />
            Chat
          </button>
        )}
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
        {b.status === 'CONFIRMED' && cancelPolicy.allowed && (
          <button
            type="button"
            onClick={() => setShowCancelModal(true)}
            className={btn('danger', 'sm')}
          >
            Cancel booking
          </button>
        )}
      </div>

      {showCancelModal && (
        <CancelBookingModal
          booking={b}
          onClose={() => setShowCancelModal(false)}
          onConfirm={onCancel}
        />
      )}
    </div>
  );
};
