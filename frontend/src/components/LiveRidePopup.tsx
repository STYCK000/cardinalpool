import React, { useEffect, useState } from 'react';
import { Car, ChevronDown, ChevronUp, KeyRound, MapPin, Maximize2, Navigation, X } from 'lucide-react';
import { LiveEtaSummary, Trip, TripBookingItem } from '../types';
import { getTrackingSocket } from '../services/socket';
import { LiveTripMap } from './LiveTripMap';
import { Pill, btn, cardCls } from './ui';

interface LiveRidePopupProps {
  liveTrip: Trip;
  booking?: TripBookingItem | null;
  isDriver: boolean;
  hideFloatingCard: boolean;
  onOpenInActivity: (tripId: string) => void;
  onTripUpdated: () => Promise<void>;
}

export const LiveRidePopup: React.FC<LiveRidePopupProps> = ({
  liveTrip,
  booking,
  isDriver,
  hideFloatingCard,
  onOpenInActivity,
  onTripUpdated,
}) => {
  const [minimized, setMinimized] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [etaSummary, setEtaSummary] = useState<LiveEtaSummary | null>(null);
  const [pickupEtaMin, setPickupEtaMin] = useState<number | null>(null);

  useEffect(() => {
    const socket = getTrackingSocket();
    socket.emit('trip:join', liveTrip.id);

    const handleEta = (payload: {
      tripId: string;
      campusEta: LiveEtaSummary;
      pickupEtas: Record<string, LiveEtaSummary>;
    }) => {
      if (payload.tripId !== liveTrip.id) return;
      setEtaSummary(payload.campusEta);
      if (booking?.pickup_point_id && payload.pickupEtas[booking.pickup_point_id]) {
        setPickupEtaMin(payload.pickupEtas[booking.pickup_point_id].driverToPickupMinutes);
      } else {
        setPickupEtaMin(payload.campusEta.driverToPickupMinutes);
      }
    };

    socket.on('eta:update', handleEta);
    return () => {
      socket.off('eta:update', handleEta);
    };
  }, [liveTrip.id, booking?.pickup_point_id]);

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen]);

  const isBoarded = booking?.status === 'BOARDED';
  const statusHeadline = isDriver
    ? 'Live trip in progress'
    : isBoarded
      ? 'Heading to MapÃºa Intramuros'
      : `Driver moving to ${booking?.pickup_label || 'your pickup stop'}`;

  const etaText = isBoarded || isDriver
    ? etaSummary?.driverToCampusMinutes != null
      ? `${etaSummary.driverToCampusMinutes} min to campus`
      : 'Live GPS active'
    : pickupEtaMin != null
      ? `${pickupEtaMin} min away`
      : 'En route now';

  return (
    <>
      {/* Persistent Non-Occluding Live Ride Dock */}
      {!hideFloatingCard && !modalOpen && (
        <div className="mx-auto w-full max-w-7xl px-4 pt-3 sm:px-6 lg:px-8 animate-fade-in">
          {minimized ? (
            <div className="flex items-center justify-between gap-3 rounded-full border border-emerald-500/35 bg-surface px-4 py-2 text-xs text-slate-900 shadow-card">
              <button
                type="button"
                onClick={() => setMinimized(false)}
                className="inline-flex min-w-0 items-center gap-2 font-semibold text-slate-900 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9E1B22]"
              >
                <span className="live-dot h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                <span className="truncate">{statusHeadline}</span>
                <span className="hidden font-mono text-[11px] text-amber-700 dark:text-[#F5B841] sm:inline">
                  Â· {etaText}
                </span>
              </button>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(true)}
                  className={btn('primary', 'sm')}
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Live popup</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMinimized(false)}
                  aria-label="Expand live ride bar"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-500 transition hover:bg-surface-2 hover:text-slate-900"
                >
                  <ChevronDown className="h-4 w-4" />
                </button>
              </div>
            </div>
          ) : (
            <div className={`${cardCls} border-emerald-500/35 px-4 py-3`}>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Pill tone="green" live>
                      Live ride
                    </Pill>
                    <span className="font-mono text-[11px] font-semibold text-amber-700 dark:text-[#F5B841] tabular-nums">
                      {etaText}
                    </span>
                    <span className="hidden text-slate-300 sm:inline">Â·</span>
                    <span className="w-full truncate font-display text-sm font-bold text-slate-900 sm:w-auto">
                      {statusHeadline}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <Car className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-[#F5B841]" />
                      {liveTrip.driver_name}
                      {liveTrip.vehicle_plate_number ? ` Â· ${liveTrip.vehicle_plate_number}` : ''}
                    </span>
                    {booking?.completion_pin && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-50 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-800 dark:bg-[#F5B841]/10 dark:text-[#F5B841]">
                        <KeyRound className="h-3 w-3" />
                        PIN {booking.completion_pin}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2 border-t border-slate-200 pt-2.5 sm:border-t-0 sm:pt-0">
                  <button
                    type="button"
                    onClick={() => setModalOpen(true)}
                    className={`${btn('primary', 'sm')} flex-1 sm:flex-none`}
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                    Live popup
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenInActivity(liveTrip.id)}
                    className={btn('secondary', 'sm')}
                  >
                    <Navigation className="h-3.5 w-3.5 text-accent" />
                    Activity
                  </button>
                  <button
                    type="button"
                    onClick={() => setMinimized(true)}
                    aria-label="Minimize live ride card"
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-500 transition hover:bg-surface-2 hover:text-slate-900"
                  >
                    <ChevronUp className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Expanded Grab-Style Live Pickup Popup Window */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-[70] overflow-y-auto bg-black/70 backdrop-blur-md animate-overlay-in"
          role="dialog"
          aria-modal="true"
          aria-labelledby="live-popup-title"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="flex min-h-full items-end justify-center sm:items-center sm:p-6">
            <div className="w-full max-w-5xl overflow-hidden rounded-t-[26px] border border-slate-200 bg-paper shadow-lift animate-sheet-in sm:rounded-[26px]">
              <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-surface px-5 py-3.5 text-slate-900">
                <div className="flex min-w-0 items-center gap-2.5">
                  <MapPin className="h-4 w-4 shrink-0 text-[#9E1B22]" />
                  <div className="min-w-0">
                    <h2 id="live-popup-title" className="truncate font-display text-base font-bold text-slate-900">
                      {liveTrip.origin_name} â†’ MapÃºa Intramuros
                    </h2>
                    <p className="truncate text-xs text-slate-500">{statusHeadline}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setModalOpen(false);
                      onOpenInActivity(liveTrip.id);
                    }}
                    className={`${btn('secondary', 'sm')} hidden sm:inline-flex`}
                  >
                    Open full Activity
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    aria-label="Close live ride popup"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-full text-slate-500 transition hover:bg-surface-2 hover:text-slate-900"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
              </div>

              <div className="p-4 sm:p-5">
                <LiveTripMap
                  key={liveTrip.id}
                  tripId={liveTrip.id}
                  compact
                  onTripUpdated={onTripUpdated}
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
