import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Car,
  Check,
  CheckCircle2,
  Phone,
  Send,
  Share2,
  ShieldAlert,
  X,
} from 'lucide-react';
import { Trip, TripBookingItem } from '../types';
import { apiRequest } from '../services/api';
import { shareLiveTripDetails } from '../utils/shareTrip';
import { SheetHandle, Spinner, btn, inputCls } from './ui';

interface RideSafetySheetProps {
  open: boolean;
  trip: Trip;
  booking?: TripBookingItem | null;
  etaText?: string | null;
  onClose: () => void;
}

export const RideSafetySheet: React.FC<RideSafetySheetProps> = ({
  open,
  trip,
  booking,
  etaText,
  onClose,
}) => {
  const [sharedState, setSharedState] = useState<'idle' | 'shared' | 'copied'>('idle');
  const [reportOpen, setReportOpen] = useState(false);
  const [reportSubject, setReportSubject] = useState('Urgent safety concern during active ride');
  const [reportDescription, setReportDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [reportSent, setReportSent] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const vehicleText = [trip.vehicle_color, trip.vehicle_make, trip.vehicle_model]
    .filter(Boolean)
    .join(' ');
  const destinationLabel =
    trip.trip_direction === 'FROM_CAMPUS'
      ? trip.destination_name || 'Drop-Off Corridor'
      : 'Mapúa University Intramuros';

  const handleShare = async () => {
    const outcome = await shareLiveTripDetails({ trip, booking, etaText });
    if (outcome === 'shared' || outcome === 'copied') {
      setSharedState(outcome);
      window.setTimeout(() => setSharedState('idle'), 2600);
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reportDescription.trim().length < 10) {
      setReportError('Please describe what is happening (at least 10 characters).');
      return;
    }
    setSubmitting(true);
    setReportError(null);
    try {
      const prefix = reportSubject.trim() ? `[${reportSubject.trim()}] ` : '';
      const combinedDetails = `${prefix}${reportDescription.trim()}`.slice(0, 1500);
      await apiRequest('/support/reports', {
        method: 'POST',
        body: JSON.stringify({
          tripId: trip.id,
          category: 'SAFETY',
          details: combinedDetails,
        }),
      });
      setReportSent(true);
      setReportDescription('');
    } catch (err) {
      setReportError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const sheet = (
    <div
      className="fixed inset-0 z-[85] flex items-end justify-center bg-black/65 backdrop-blur-md animate-overlay-in sm:items-center sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="safety-sheet-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-t-[28px] border border-[var(--hig-separator)] bg-hig-elevated shadow-hig-sheet animate-sheet-in sm:rounded-[24px]">
        <SheetHandle />

        <div className="flex items-start justify-between gap-3 border-b border-[var(--hig-separator)] px-5 pb-3.5 pt-2 sm:px-6 sm:pt-5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-rose-500/15 text-rose-700 dark:text-[#FF6961]">
              <ShieldAlert className="h-5 w-5" />
            </span>
            <div>
              <h2
                id="safety-sheet-title"
                className="font-display text-[18px] font-bold tracking-[-0.02em] text-hig-label"
              >
                Ride Safety Toolkit
              </h2>
              <p className="text-[12.5px] text-slate-500">
                Emergency contacts &amp; instant trip verification
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close safety toolkit"
            className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-500 transition hover:bg-surface-2 hover:text-hig-label"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6">
          {/* Quick-Read Ride Identification Card */}
          <div className="rounded-[16px] border border-[var(--hig-separator)] bg-surface-2 p-3.5 text-[13px]">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-hig-label">
                <Car className="h-4 w-4 text-hig-accent" />
                {trip.driver_name}
              </span>
              {trip.vehicle_plate_number && (
                <span className="rounded-md border border-[var(--hig-separator)] bg-hig-elevated px-2 py-0.5 font-mono text-[12px] font-bold tracking-wider text-hig-label">
                  {trip.vehicle_plate_number}
                </span>
              )}
            </div>
            <div className="mt-1 text-[12.5px] text-slate-600">
              {vehicleText || 'Registered Mapúa vehicle'} · {trip.origin_name} → {destinationLabel}
            </div>
            {booking?.pickup_label && (
              <div className="mt-0.5 text-[12px] text-slate-500">
                Pick-up stop: {booking.pickup_label}
              </div>
            )}
          </div>

          {/* 1-Tap Emergency Calls */}
          <div className="grid grid-cols-1 gap-2.5">
            <a
              href="tel:911"
              className="flex min-h-[52px] items-center justify-between gap-3 rounded-[16px] bg-gradient-to-b from-[#C81E25] to-[#9E1B22] px-4 py-3 text-white shadow-sm transition active:scale-[0.98]"
            >
              <span className="flex items-center gap-3">
                <Phone className="h-5 w-5 shrink-0" />
                <span>
                  <span className="block text-[15px] font-bold leading-tight">Call 911 Emergency</span>
                  <span className="block text-[12px] text-white/85">Philippine National Emergency Hotline</span>
                </span>
              </span>
              <span className="font-mono text-[13px] font-bold">911</span>
            </a>

            <a
              href="tel:+63282475000"
              className="flex min-h-[52px] items-center justify-between gap-3 rounded-[16px] border border-[var(--hig-separator)] bg-surface-2 px-4 py-3 text-hig-label transition hover:bg-surface-3 active:scale-[0.98]"
            >
              <span className="flex items-center gap-3">
                <Phone className="h-5 w-5 shrink-0 text-hig-accent" />
                <span>
                  <span className="block text-[14.5px] font-semibold leading-tight">
                    Mapúa Intramuros Security
                  </span>
                  <span className="block text-[12px] text-slate-500">
                    Campus Trunkline · +63 2 8247 5000
                  </span>
                </span>
              </span>
              <span className="text-[12px] font-semibold text-hig-accent">Call</span>
            </a>

            <button
              type="button"
              onClick={handleShare}
              className="flex min-h-[50px] w-full cursor-pointer items-center justify-between gap-3 rounded-[16px] border border-[var(--hig-separator)] bg-surface-2 px-4 py-3 text-left text-hig-label transition hover:bg-surface-3 active:scale-[0.98]"
            >
              <span className="flex items-center gap-3">
                {sharedState !== 'idle' ? (
                  <Check className="h-5 w-5 shrink-0 text-emerald-600 dark:text-[#30D158]" />
                ) : (
                  <Share2 className="h-5 w-5 shrink-0 text-hig-accent" />
                )}
                <span>
                  <span className="block text-[14.5px] font-semibold leading-tight">
                    {sharedState === 'copied'
                      ? 'Ride Details Copied'
                      : sharedState === 'shared'
                        ? 'Ride Details Shared'
                        : 'Share Live Ride Summary'}
                  </span>
                  <span className="block text-[12px] text-slate-500">
                    Send driver, plate, stop &amp; ETA to family or friends
                  </span>
                </span>
              </span>
            </button>
          </div>

          {/* Urgent Safety Report Form */}
          <div className="border-t border-[var(--hig-separator)] pt-3.5">
            {reportSent ? (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-[14px] border border-emerald-500/30 bg-emerald-50 p-3.5 text-[13px] text-emerald-900"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                <div>
                  <strong>Safety report logged for this trip.</strong> Campus administrators can review it immediately in the Safety Inbox. Call 911 right away if you are in immediate danger.
                </div>
              </div>
            ) : !reportOpen ? (
              <button
                type="button"
                onClick={() => setReportOpen(true)}
                className={`${btn('danger', 'md')} w-full`}
              >
                <AlertTriangle className="h-4 w-4" />
                Report a Safety Issue on This Ride
              </button>
            ) : (
              <form onSubmit={handleSubmitReport} className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-semibold text-hig-label">
                    Urgent Trip Safety Report
                  </span>
                  <button
                    type="button"
                    onClick={() => setReportOpen(false)}
                    className="cursor-pointer text-[12.5px] font-medium text-slate-500 hover:text-hig-label"
                  >
                    Cancel
                  </button>
                </div>

                {reportError && (
                  <div
                    role="alert"
                    className="rounded-[12px] border border-rose-500/30 bg-rose-50 px-3 py-2 text-[12.5px] font-medium text-rose-800"
                  >
                    {reportError}
                  </div>
                )}

                <input
                  type="text"
                  maxLength={140}
                  aria-label="Safety report summary"
                  value={reportSubject}
                  onChange={(e) => setReportSubject(e.target.value)}
                  className={inputCls}
                />

                <textarea
                  rows={3}
                  required
                  minLength={10}
                  maxLength={1400}
                  aria-label="Safety report details"
                  value={reportDescription}
                  onChange={(e) => setReportDescription(e.target.value)}
                  placeholder="Describe the incident, route deviation, or concern…"
                  className={`${inputCls} min-h-[88px] resize-y`}
                />

                <button type="submit" disabled={submitting} className={`${btn('primary')} w-full`}>
                  {submitting ? <Spinner className="h-4 w-4" /> : <Send className="h-4 w-4" />}
                  Submit Urgent Report
                </button>
              </form>
            )}
          </div>
        </div>

        <div className="border-t border-[var(--hig-separator)] bg-surface-2/60 px-5 pb-[max(14px,env(safe-area-inset-bottom))] pt-3 sm:px-6 sm:pb-3.5">
          <button type="button" onClick={onClose} className={`${btn('secondary', 'sm')} w-full`}>
            Done
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(sheet, document.body) : null;
};
