import React, { useEffect, useRef, useState } from 'react';
import {
  Car,
  Check,
  KeyRound,
  MapPin,
  Maximize2,
  MessageSquare,
  Navigation,
  Share2,
  ShieldAlert,
  X,
} from 'lucide-react';
import { LiveEtaSummary, Trip, TripBookingItem } from '../types';
import { getTrackingSocket, joinTripRoom, leaveTripRoom } from '../services/socket';
import { shareLiveTripDetails } from '../utils/shareTrip';
import { LiveTripMap } from './LiveTripMap';
import { RideSafetySheet } from './RideSafetySheet';
import { SheetHandle, btn } from './ui';

interface LiveRidePopupProps {
  liveTrip: Trip;
  booking?: TripBookingItem | null;
  isDriver: boolean;
  hideFloatingCard: boolean;
  onOpenInActivity: (tripId: string) => void;
  onResumeActiveDrive?: () => void;
  onOpenChat?: (tripId: string) => void;
  onTripUpdated: () => Promise<void>;
}

export const LiveRidePopup: React.FC<LiveRidePopupProps> = ({
  liveTrip,
  booking,
  isDriver,
  hideFloatingCard,
  onOpenInActivity,
  onResumeActiveDrive,
  onOpenChat,
  onTripUpdated,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [safetyOpen, setSafetyOpen] = useState(false);
  const [sharedFeedback, setSharedFeedback] = useState(false);
  const [etaSummary, setEtaSummary] = useState<LiveEtaSummary | null>(liveTrip.eta ?? null);
  const [pickupEtaMin, setPickupEtaMin] = useState<number | null>(
    liveTrip.eta?.driverToPickupMinutes ?? null
  );
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (liveTrip.eta) {
      setEtaSummary((cur) => cur ?? liveTrip.eta ?? null);
    }
  }, [liveTrip.eta]);

  useEffect(() => {
    const socket = getTrackingSocket();
    joinTripRoom(liveTrip.id);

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
      leaveTripRoom(liveTrip.id);
      socket.off('eta:update', handleEta);
    };
  }, [liveTrip.id, booking?.pickup_point_id]);

  // Collapse widened panel on outside click or Escape
  useEffect(() => {
    if (!expanded) return;
    const onPointerDown = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setExpanded(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [expanded]);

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
      ? 'Heading to Mapúa Intramuros'
      : `Heading to ${booking?.pickup_label || 'your pickup stop'}`;

  const etaShort =
    isBoarded || isDriver
      ? etaSummary?.driverToCampusMinutes != null
        ? `${etaSummary.driverToCampusMinutes}m`
        : 'Live'
      : pickupEtaMin != null
        ? `${pickupEtaMin}m`
        : 'Live';

  const etaText =
    isBoarded || isDriver
      ? etaSummary?.driverToCampusMinutes != null
        ? `${etaSummary.driverToCampusMinutes} min to campus`
        : 'Live GPS'
      : pickupEtaMin != null
        ? `${pickupEtaMin} min away`
        : 'En route';

  return (
    <>
      {/* Morphing Liquid Glass Live Activity Trigger (starts as a compact button above Wallet, widens smoothly on tap) */}
      {!hideFloatingCard && !modalOpen && (
        <aside
          aria-label="Ongoing trip live activity"
          className="pointer-events-none fixed inset-x-0 bottom-[calc(86px+env(safe-area-inset-bottom))] z-[38] px-3.5 md:inset-x-auto md:bottom-6 md:right-6 md:z-40 md:px-0"
        >
          <div className="mx-auto flex max-w-md justify-end md:max-w-none">
            <div
              ref={panelRef}
              className={`hig-glass-sub pointer-events-auto overflow-hidden rounded-[24px] transition-[width,box-shadow] duration-300 ease-hig-spring ${
                expanded
                  ? 'w-full max-w-[420px] md:w-[392px]'
                  : 'w-[94px]'
              }`}
            >
              {!expanded ? (
                /* Compact Liquid Glass Button perched cleanly above Wallet */
                <button
                  type="button"
                  onClick={() => setExpanded(true)}
                  aria-expanded={false}
                  aria-label={`Open ongoing trip: ${statusHeadline}`}
                  className="flex h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-full pl-1.5 pr-3 transition duration-150 active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                >
                  <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#34C759] to-[#0D9488] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.38),0_4px_12px_rgba(16,185,129,0.34)]">
                    <Car className="h-4 w-4" strokeWidth={2.2} />
                    <span className="live-dot absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-[#30D158] ring-2 ring-white dark:ring-[#1C1C1E]" />
                  </span>
                  <span className="font-display text-[12.5px] font-bold tracking-[-0.01em] tabular-nums text-emerald-800 dark:text-[#30D158]">
                    {etaShort}
                  </span>
                </button>
              ) : (
                /* Widened Liquid Glass Live Activity Card */
                <div className="animate-fade-in">
                  <div className="flex items-center gap-2.5 px-3.5 pb-2.5 pt-3">
                    <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#34C759] to-[#0D9488] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.38),0_4px_12px_rgba(16,185,129,0.3)]">
                      <Car className="h-4 w-4" strokeWidth={2.2} />
                      <span className="live-dot absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-[#30D158] ring-2 ring-white dark:ring-[#1C1C1E]" />
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 whitespace-nowrap text-[11px] leading-tight">
                        <span className="font-semibold text-emerald-700 dark:text-[#30D158]">Live Trip</span>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono font-semibold tabular-nums text-amber-700 dark:text-[#FFD60A]">
                          {etaText}
                        </span>
                      </div>
                      <div className="mt-0.5 truncate text-[14px] font-semibold tracking-[-0.01em] text-hig-label">
                        {statusHeadline}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setExpanded(false)}
                      aria-label="Collapse live trip card"
                      className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-500 transition hover:bg-black/5 hover:text-hig-label active:scale-95 dark:text-white/75 dark:hover:bg-white/10 dark:hover:text-white"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="space-y-3 border-t border-[var(--hig-separator)] bg-white/30 px-3.5 pb-3.5 pt-3 dark:bg-black/20">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-slate-600 dark:text-[#AEAEB2]">
                      <span className="inline-flex items-center gap-1.5 truncate">
                        <Car className="h-3.5 w-3.5 shrink-0 text-hig-gold" />
                        <span className="font-semibold text-hig-label">{liveTrip.driver_name}</span>
                        {liveTrip.vehicle_plate_number ? (
                          <span className="rounded bg-black/5 px-1.5 py-0.5 font-mono text-[11px] text-hig-label dark:bg-white/10">
                            {liveTrip.vehicle_plate_number}
                          </span>
                        ) : null}
                      </span>
                      {booking?.completion_pin && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-hig-gold-tint px-2.5 py-0.5 font-mono text-[11px] font-bold text-hig-gold">
                          <KeyRound className="h-3 w-3" />
                          PIN {booking.completion_pin}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setExpanded(false);
                          if (isDriver && onResumeActiveDrive) {
                            onResumeActiveDrive();
                          } else {
                            setModalOpen(true);
                          }
                        }}
                        className="inline-flex min-h-[42px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-gradient-to-b from-[#9E1B22] to-[#6E1117] px-3.5 py-1.5 text-[12.5px] font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.24)] transition active:scale-[0.97]"
                      >
                        <Maximize2 className="h-3.5 w-3.5" />
                        {isDriver && onResumeActiveDrive ? 'Resume Drive' : 'Live View'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setExpanded(false);
                          onOpenInActivity(liveTrip.id);
                        }}
                        className="inline-flex min-h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[var(--hig-separator)] bg-white/75 px-3.5 py-1.5 text-[12.5px] font-semibold text-hig-label shadow-sm transition hover:bg-white active:scale-[0.97] dark:bg-white/10 dark:hover:bg-white/15"
                      >
                        <Navigation className="h-3.5 w-3.5 text-hig-accent" />
                        Activity
                      </button>
                      {onOpenChat && (
                        <button
                          type="button"
                          onClick={() => {
                            setExpanded(false);
                            onOpenChat(liveTrip.id);
                          }}
                          aria-label="Message trip chat"
                          className="inline-flex h-[38px] w-[38px] shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--hig-separator)] bg-white/75 text-hig-label shadow-sm transition hover:bg-white active:scale-[0.97] dark:bg-white/10 dark:hover:bg-white/15"
                        >
                          <MessageSquare className="h-4 w-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setExpanded(false);
                          setSafetyOpen(true);
                        }}
                        aria-label="Open Ride Safety Toolkit"
                        title="Ride Safety Toolkit"
                        className="inline-flex h-[40px] w-[40px] shrink-0 cursor-pointer items-center justify-center rounded-full border border-rose-500/35 bg-rose-500/[0.12] text-rose-700 shadow-sm transition hover:bg-rose-500/20 active:scale-[0.97] dark:text-[#FF6961]"
                      >
                        <ShieldAlert className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const outcome = await shareLiveTripDetails({
                            trip: liveTrip,
                            booking,
                            etaText,
                          });
                          if (outcome !== 'failed') {
                            setSharedFeedback(true);
                            window.setTimeout(() => setSharedFeedback(false), 2200);
                          }
                        }}
                        aria-label="Share live trip safety details"
                        title="Share live trip details"
                        className="inline-flex h-[38px] w-[38px] shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--hig-separator)] bg-white/75 text-hig-label shadow-sm transition hover:bg-white active:scale-[0.97] dark:bg-white/10 dark:hover:bg-white/15"
                      >
                        {sharedFeedback ? (
                          <Check className="h-4 w-4 text-emerald-600 dark:text-[#30D158]" />
                        ) : (
                          <Share2 className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </aside>
      )}

      {/* Expanded Live Map Sheet */}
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
            <div className="w-full max-w-5xl overflow-hidden rounded-t-[28px] border border-[var(--hig-separator)] bg-paper shadow-hig-sheet animate-sheet-in sm:rounded-[22px]">
              <SheetHandle />
              <div className="flex items-center justify-between gap-3 border-b border-[var(--hig-separator)] bg-hig-elevated px-5 py-3.5 text-hig-label">
                <div className="flex min-w-0 items-center gap-2.5">
                  <MapPin className="h-4 w-4 shrink-0 text-hig-accent" />
                  <div className="min-w-0">
                    <h2 id="live-popup-title" className="truncate font-display text-base font-bold text-hig-label">
                      {liveTrip.origin_name} → Mapúa Intramuros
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
                    Open Full Activity
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    aria-label="Close"
                    className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-slate-500 transition hover:bg-surface-2 hover:text-hig-label"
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
      <RideSafetySheet
        open={safetyOpen}
        trip={liveTrip}
        booking={booking}
        etaText={etaText}
        onClose={() => setSafetyOpen(false)}
      />
    </>
  );
};
