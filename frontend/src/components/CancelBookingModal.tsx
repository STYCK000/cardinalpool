import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, Clock, ShieldCheck, Ticket, X } from 'lucide-react';
import { TripBookingItem } from '../types';
import { evaluateClientCancellationPolicy } from '../config/tripPolicies';
import { Pill, SheetHandle, Spinner, btn, inputCls } from './ui';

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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, submitting]);

  const modalContent = (
    <div
      className="fixed inset-0 z-[75] flex items-end justify-center bg-black/60 backdrop-blur-sm animate-overlay-in sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cancel-booking-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div className="relative w-full max-w-lg overflow-hidden rounded-t-[28px] border border-[var(--hig-separator)] bg-hig-elevated shadow-hig-sheet animate-sheet-in sm:rounded-[22px]">
        <SheetHandle />
        <div className="flex items-start justify-between gap-3 border-b border-[var(--hig-separator)] px-5 pb-4 pt-2 sm:px-6 sm:pt-4">
          <div>
            <h2 id="cancel-booking-title" className="hig-title-2 text-[20px] text-hig-label">
              Cancel Reservation
            </h2>
            <p className="mt-0.5 text-[13px] text-slate-500">
              {booking.pickup_label} → Mapúa Intramuros · Driver {booking.driver_name}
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

        <div className="max-h-[75vh] space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
          {/* Active Policy Summary */}
          <div className="space-y-3 rounded-[16px] border border-[var(--hig-separator)] bg-surface-2 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Pill tone={policy.badgeTone}>{policy.badgeLabel}</Pill>
              <span className="inline-flex items-center gap-1 font-mono text-xs tabular-nums text-slate-500">
                <Clock className="h-3.5 w-3.5 text-hig-accent" />
                {policy.hoursUntilDeparture > 0
                  ? `${policy.hoursUntilDeparture.toFixed(1)}h until departure`
                  : 'Departing soon'}
              </span>
            </div>

            <p className="text-[13px] leading-relaxed text-slate-600">{policy.summary}</p>

            {/* Exact Ticket Split */}
            <div className="grid grid-cols-3 gap-2 rounded-[12px] border border-[var(--hig-separator)] bg-hig-elevated p-3 text-center">
              <div>
                <div className="text-[12px] text-slate-500">Held</div>
                <div className="mt-0.5 flex items-center justify-center gap-1 font-display text-base font-bold tabular-nums text-hig-label">
                  <Ticket className="h-3.5 w-3.5 text-hig-gold" />
                  {booking.tickets_escrowed}
                </div>
              </div>
              <div className="border-x border-[var(--hig-separator)]">
                <div className="text-[12px] text-slate-500">Your Refund</div>
                <div className="mt-0.5 font-display text-base font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                  +{policy.refundTickets}
                </div>
              </div>
              <div>
                <div className="text-[12px] text-slate-500">Driver Share</div>
                <div className="mt-0.5 font-display text-base font-bold tabular-nums text-amber-800 dark:text-amber-300">
                  {policy.driverCompensationTickets}
                </div>
              </div>
            </div>
          </div>

          {/* Cancellation Policy */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-700">
              <ShieldCheck className="h-4 w-4 text-hig-accent" />
              Cancellation Policy
            </div>
            <div className="divide-y divide-[var(--hig-separator)] overflow-hidden rounded-[12px] border border-[var(--hig-separator)] bg-hig-elevated text-[13px]">
              {TIER_ROWS.map((row) => {
                const active = policy.tier === row.id;
                return (
                  <div
                    key={row.id}
                    className={`flex items-center justify-between gap-2 px-3.5 py-2.5 ${
                      active ? 'bg-hig-accent-tint font-semibold text-hig-label' : 'text-slate-500'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      {active && <CheckCircle2 className="h-3.5 w-3.5 text-hig-accent" />}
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
            <div className="text-[13px] font-semibold text-slate-700">
              Reason (Optional)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_REASONS.map((reason) => {
                const picked = selectedReason === reason;
                return (
                  <button
                    key={reason}
                    type="button"
                    onClick={() => setSelectedReason(picked ? '' : reason)}
                    className={`min-h-[36px] cursor-pointer rounded-full px-3.5 py-1.5 text-[13px] font-medium transition ${
                      picked
                        ? 'bg-hig-accent-fill text-white'
                        : 'border border-[var(--hig-separator)] bg-surface-2 text-slate-700 hover:bg-surface-3'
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
              aria-label="Note for the driver"
              value={customReason}
              onChange={(e) => setCustomReason(e.target.value)}
              placeholder="Add a note for the driver"
              className={inputCls}
            />
          </div>

          {policy.refundPercent === 0 && policy.allowed && (
            <div className="flex items-start gap-2 rounded-[12px] border border-rose-500/30 bg-rose-50 p-3 text-[13px] text-rose-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Because departure is less than 1 hour away, tickets cannot be refunded. Cancelling still lets your driver know not to wait at {booking.pickup_label}.
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--hig-separator)] bg-surface-2/60 px-5 pb-[max(14px,env(safe-area-inset-bottom))] pt-3.5 sm:px-6 sm:pb-3.5">
          <button type="button" onClick={onClose} disabled={submitting} className={btn('secondary', 'sm')}>
            Keep Seat
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!policy.allowed || submitting}
            className={btn('danger', 'sm')}
          >
            {submitting && <Spinner className="h-3.5 w-3.5" />}
            Cancel Reservation
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : null;
};
