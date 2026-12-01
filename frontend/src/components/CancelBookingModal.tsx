import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, ShieldCheck, Ticket, X } from 'lucide-react';
import { TripBookingItem } from '../types';
import { evaluateClientCancellationPolicy } from '../config/tripPolicies';
import { Pill, Spinner, btn, inputCls } from './ui';

interface CancelBookingModalProps {
  booking: TripBookingItem;
  onClose: () => void;
  onConfirm: (bookingId: string, reason?: string) => Promise<void>;
}

const QUICK_REASONS = [
  'Class cancelled / shifted online',
  'Schedule changed',
  'Found another ride',
  'Personal emergency',
  'Driver updated trip time',
];

const TIER_ROWS = [
  { id: 'FREE_6H', label: '6+ hours before departure', pct: '100% refund' },
  { id: 'MODERATE_50', label: '2 to 6 hours before departure', pct: '50% refund' },
  { id: 'LATE_25', label: '1 to 2 hours before departure', pct: '25% refund' },
  { id: 'LAST_MINUTE_0', label: 'Under 1 hour before departure', pct: '0% refund (release seat)' },
] as const;

export const CancelBookingModal: React.FC<CancelBookingModalProps> = ({
  booking,
  onClose,
  onConfirm,
}) => {
  const [selectedReason, setSelectedReason] = useState<string>('');
  const [customReason, setCustomReason] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);

  const policy = evaluateClientCancellationPolicy({
    departureTime: booking.departure_time,
    bookedAt: booking.booked_at,
    scheduleUpdatedAt: booking.schedule_updated_at,
    ticketsEscrowed: booking.tickets_escrowed,
    tripStatus: booking.trip_status,
    bookingStatus: booking.status,
  });

  const finalReason = customReason.trim() || selectedReason || undefined;

  const handleSubmit = async () => {
    if (!policy.allowed || submitting) return;
    setSubmitting(true);
    try {
      await onConfirm(booking.id, finalReason);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cancel-booking-title"
    >
      <div className="relative w-full max-w-lg overflow-hidden rounded-[24px] border border-slate-200 bg-surface shadow-lift">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200/80 px-5 py-4 sm:px-6">
          <div>
            <h2 id="cancel-booking-title" className="font-display text-lg font-bold tracking-[-0.025em] text-slate-900">
              Cancel your reserved seat
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {booking.pickup_label} → Mapúa Intramuros · Driver {booking.driver_name}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cancel modal"
            className="rounded-full p-1.5 text-slate-500 transition hover:bg-surface-2 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[75vh] space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
          {/* Active Policy Summary */}
          <div className="rounded-2xl border border-slate-200 bg-surface-2 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Pill tone={policy.badgeTone}>{policy.badgeLabel}</Pill>
              <span className="inline-flex items-center gap-1 font-mono text-xs tabular-nums text-slate-500">
                <Clock className="h-3.5 w-3.5 text-accent" />
                {policy.hoursUntilDeparture > 0
                  ? `${policy.hoursUntilDeparture.toFixed(1)}h until departure`
                  : 'Departing soon'}
              </span>
            </div>

            <p className="text-xs leading-relaxed text-slate-600">{policy.summary}</p>

            {/* Exact Ticket Split */}
            <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-200/80 bg-surface p-3 text-center">
              <div>
                <div className="text-[11px] text-slate-500">Held</div>
                <div className="mt-0.5 flex items-center justify-center gap-1 font-display text-base font-bold tabular-nums text-slate-900">
                  <Ticket className="h-3.5 w-3.5 text-gold-400" />
                  {booking.tickets_escrowed}
                </div>
              </div>
              <div className="border-x border-slate-200/80">
                <div className="text-[11px] text-slate-500">Refund to you</div>
                <div className="mt-0.5 font-display text-base font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                  +{policy.refundTickets}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">To driver</div>
                <div className="mt-0.5 font-display text-base font-bold tabular-nums text-amber-800 dark:text-amber-300">
                  {policy.driverCompensationTickets}
                </div>
              </div>
            </div>
          </div>

          {/* 4-Tier Fairness Schedule Reference */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <ShieldCheck className="h-3.5 w-3.5 text-accent" />
              CardiRide fair cancellation tiers
            </div>
            <div className="divide-y divide-slate-200/70 overflow-hidden rounded-xl border border-slate-200 bg-surface text-xs">
              {TIER_ROWS.map((row) => {
                const active = policy.tier === row.id;
                return (
                  <div
                    key={row.id}
                    className={`flex items-center justify-between gap-2 px-3.5 py-2 ${
                      active ? 'bg-cardinal-50 font-semibold text-slate-900' : 'text-slate-500'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      {active && <CheckCircle2 className="h-3.5 w-3.5 text-accent" />}
                      {row.label}
                    </span>
                    <span className="tabular-nums">{row.pct}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Optional Reason Selection */}
          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-slate-700">
              Let the driver know why (optional)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_REASONS.map((reason) => {
                const picked = selectedReason === reason;
                return (
                  <button
                    key={reason}
                    type="button"
                    onClick={() => setSelectedReason(picked ? '' : reason)}
                    className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                      picked
                        ? 'bg-[#9E1B22] text-[#EDE8E0]'
                        : 'border border-slate-200 bg-surface-2 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    {reason}
                  </button>
                );
              })}
            </div>
            <input
              type="text"
              maxLength={200}
              value={customReason}
              onChange={(e) => setCustomReason(e.target.value)}
              placeholder="Or add a short note for the driver..."
              className={inputCls}
            />
          </div>

          {policy.refundPercent === 0 && policy.allowed && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-50 p-3 text-xs text-rose-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Because departure is less than 1 hour away, 0 tickets will be refunded. Releasing your seat still lets the driver know not to wait at {booking.pickup_label}.
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200/80 bg-surface-2/60 px-5 py-3.5 sm:px-6">
          <button type="button" onClick={onClose} disabled={submitting} className={btn('secondary', 'sm')}>
            Keep my seat
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!policy.allowed || submitting}
            className={btn('danger', 'sm')}
          >
            {submitting && <Spinner className="h-3.5 w-3.5" />}
            {policy.refundPercent === 100
              ? 'Confirm free cancel (100% refund)'
              : policy.refundPercent > 0
                ? `Cancel & release (${policy.refundPercent}% refund)`
                : 'Release seat (0% refund)'}
          </button>
        </div>
      </div>
    </div>
  );
};
