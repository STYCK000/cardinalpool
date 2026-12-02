import React, { useEffect } from 'react';
import {
  Car,
  CheckCircle2,
  FlaskConical,
  MapPin,
  MessageSquare,
  Play,
  RotateCcw,
  Send,
  Server,
  Square,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { UserMode } from '../types';
import { useAuth } from '../context/AuthContext';
import { useDemoMode } from '../context/DemoModeContext';
import { DemoSimEvent } from '../services/demoEngine';
import { Pill, SheetHandle, btn } from './ui';

interface DemoControlDrawerProps {
  open: boolean;
  activeTripId: string | null;
  onClose: () => void;
  onSwitchRole: (mode: UserMode) => Promise<void>;
  onNotice: (message: string) => void;
  onRefreshData: () => Promise<void>;
}

export const DemoControlDrawer: React.FC<DemoControlDrawerProps> = ({
  open,
  activeTripId,
  onClose,
  onSwitchRole,
  onNotice,
  onRefreshData,
}) => {
  const { user, enterDemoMode, exitDemoMode } = useAuth();
  const {
    demoEnabled,
    simState,
    startDriveSim,
    stopDriveSim,
    setSimSpeed,
    runSimEvent,
    resetDemo,
  } = useDemoMode();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const isDriver = user?.active_mode === 'DRIVER';

  const fireEvent = async (event: DemoSimEvent) => {
    const msg = runSimEvent(event);
    onNotice(msg);
    await onRefreshData();
  };

  const driverEvents: Array<{
    event: DemoSimEvent;
    label: string;
    hint: string;
    Icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      event: 'NEW_BOOKING',
      label: 'New Rider Booking',
      hint: 'Adds a passenger + pulsing green pin',
      Icon: UserPlus,
    },
    {
      event: 'RIDER_MESSAGE',
      label: 'Incoming Rider Chat',
      hint: 'Triggers unread badge in Active Drive',
      Icon: MessageSquare,
    },
    {
      event: 'RIDER_WALK_CURB',
      label: 'Move Rider Pin',
      hint: 'Walks Juan closer to Stop 1 curb',
      Icon: MapPin,
    },
    {
      event: 'RIDER_CONFIRM_ARRIVAL',
      label: 'Rider Confirm Arrival',
      hint: 'Skips 4-digit PIN check for rider',
      Icon: CheckCircle2,
    },
  ];

  const riderEvents: Array<{
    event: DemoSimEvent;
    label: string;
    hint: string;
    Icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      event: 'DRIVER_START_TRIP',
      label: 'Driver Start Trip',
      hint: 'Launches live car & Activity orb',
      Icon: Play,
    },
    {
      event: 'DRIVER_QUICK_REPLY',
      label: 'Driver Quick-Reply',
      hint: 'Sends "5 mins away" to Trip Chat',
      Icon: Send,
    },
    {
      event: 'DRIVER_MARK_BOARDED',
      label: 'Driver Mark Picked Up',
      hint: 'Updates your seat to Picked Up',
      Icon: UserCheck,
    },
    {
      event: 'DRIVER_COMPLETE_TRIP',
      label: 'Driver Complete Trip',
      hint: 'Arrives at Mapúa Intramuros',
      Icon: CheckCircle2,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/60 backdrop-blur-sm animate-overlay-in sm:items-center sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Interactive Dual-Side Demo Controls"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-[28px] border border-[var(--hig-separator)] bg-hig-elevated shadow-hig-sheet animate-sheet-in sm:rounded-[24px]">
        <SheetHandle />

        <div className="flex items-center justify-between gap-3 border-b border-[var(--hig-separator)] px-5 pb-3 pt-1">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-amber-500/15 text-amber-700 dark:text-[#FFD60A]">
              <FlaskConical className="h-[18px] w-[18px]" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="hig-title-3 text-hig-label">Interactive Demo</h2>
                <Pill tone={demoEnabled ? 'amber' : 'green'}>
                  {demoEnabled ? 'Sandbox' : 'Live API'}
                </Pill>
              </div>
              <p className="text-[12px] text-slate-500">
                Test both Driver &amp; Rider sides on one shared live world.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close demo controls"
            className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-slate-500 hover:bg-surface-2 hover:text-hig-label"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* Data Source Switch: Demo Sandbox vs Live Server */}
          <div className="space-y-2">
            <div className="text-[12px] font-semibold text-slate-500">Data Source</div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  enterDemoMode(user?.active_mode || 'DRIVER');
                  void onRefreshData();
                }}
                className={`min-h-[60px] cursor-pointer rounded-[16px] border p-3 text-left transition ${
                  demoEnabled
                    ? 'border-hig-accent bg-hig-accent-tint'
                    : 'border-[var(--hig-separator)] bg-surface-2 hover:bg-surface-3'
                }`}
              >
                <div className="flex items-center gap-1.5 text-[13.5px] font-bold text-hig-label">
                  <FlaskConical className="h-4 w-4 text-hig-gold" />
                  Demo Sandbox
                </div>
                <div className="mt-0.5 text-[11.5px] text-slate-500">Shared Driver + Rider</div>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  exitDemoMode();
                }}
                className={`min-h-[60px] cursor-pointer rounded-[16px] border p-3 text-left transition ${
                  !demoEnabled
                    ? 'border-hig-accent bg-hig-accent-tint'
                    : 'border-[var(--hig-separator)] bg-surface-2 hover:bg-surface-3'
                }`}
              >
                <div className="flex items-center gap-1.5 text-[13.5px] font-bold text-hig-label">
                  <Server className="h-4 w-4 text-emerald-500" />
                  Live Server
                </div>
                <div className="mt-0.5 text-[11.5px] text-slate-500">Live CardiRide API</div>
              </button>
            </div>
          </div>

          {demoEnabled && (
            <>
              {/* 1-Tap Perspective Switch (Driver <-> Rider on Shared Trips) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-semibold text-slate-500">
                    Active Demo Perspective
                  </span>
                  <span className="text-[11.5px] text-slate-500">Shared trips &amp; chat</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await onSwitchRole('DRIVER');
                      onClose();
                    }}
                    className={`min-h-[64px] cursor-pointer rounded-[16px] border p-3 text-left transition active:scale-[0.98] ${
                      isDriver
                        ? 'border-hig-accent bg-hig-accent-tint'
                        : 'border-[var(--hig-separator)] bg-surface-2 hover:bg-surface-3'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-[14px] font-bold text-hig-label">
                      <Car className="h-4 w-4 text-hig-accent" />
                      Driver Side
                    </div>
                    <div className="mt-0.5 truncate text-[11.5px] text-slate-500">
                      Brian De la Cruz · RAV4
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={async () => {
                      await onSwitchRole('RIDER');
                      onClose();
                    }}
                    className={`min-h-[64px] cursor-pointer rounded-[16px] border p-3 text-left transition active:scale-[0.98] ${
                      !isDriver
                        ? 'border-hig-accent bg-hig-accent-tint'
                        : 'border-[var(--hig-separator)] bg-surface-2 hover:bg-surface-3'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-[14px] font-bold text-hig-label">
                      <Users className="h-4 w-4 text-emerald-500" />
                      Rider Side
                    </div>
                    <div className="mt-0.5 truncate text-[11.5px] text-slate-500">
                      Juan Dela Cruz · PIN 4821
                    </div>
                  </button>
                </div>
              </div>

              {/* Drive Simulation Playback Control */}
              {activeTripId && (
                <div className="flex items-center justify-between gap-2 rounded-[16px] border border-[var(--hig-separator)] bg-surface-2 px-3.5 py-3">
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-bold text-hig-label">Live Route Simulation</div>
                    <div className="text-[11.5px] text-slate-500">
                      {simState.running
                        ? `Car gliding along Manila roads (${simState.speed}×)`
                        : 'Moves the driver vehicle & updates live ETAs'}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {simState.running && (
                      <button
                        type="button"
                        onClick={() => setSimSpeed(simState.speed === 1 ? 2 : 1)}
                        className="min-h-[40px] cursor-pointer rounded-full border border-[var(--hig-separator)] bg-hig-elevated px-3 font-mono text-[12px] font-bold text-hig-label"
                      >
                        {simState.speed}×
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (simState.running) stopDriveSim();
                        else void startDriveSim(activeTripId);
                      }}
                      className={btn(simState.running ? 'secondary' : 'success', 'sm')}
                    >
                      {simState.running ? (
                        <>
                          <Square className="h-3.5 w-3.5" />
                          Pause
                        </>
                      ) : (
                        <>
                          <Play className="h-3.5 w-3.5" />
                          Drive
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {/* Context-aware Interactive Event Triggers */}
              <div className="space-y-2.5">
                <div className="text-[12px] font-semibold text-slate-500">
                  {isDriver ? 'Simulate Incoming Rider Activity' : 'Simulate Driver Actions'}
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {(isDriver ? driverEvents : riderEvents).map(({ event, label, hint, Icon }) => (
                    <button
                      key={event}
                      type="button"
                      onClick={() => void fireEvent(event)}
                      className="flex min-h-[56px] cursor-pointer items-start gap-2.5 rounded-[14px] border border-[var(--hig-separator)] bg-surface-2 p-3 text-left transition hover:border-hig-accent/40 hover:bg-surface-3 active:scale-[0.98]"
                    >
                      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-hig-accent-tint text-hig-accent">
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[13px] font-bold text-hig-label">{label}</div>
                        <div className="text-[11.5px] leading-snug text-slate-500">{hint}</div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Reset Demo Data */}
              <div className="border-t border-[var(--hig-separator)] pt-3">
                <button
                  type="button"
                  onClick={async () => {
                    resetDemo();
                    onNotice('Demo world reset to fresh Manila trips, riders & balances.');
                    await onRefreshData();
                    onClose();
                  }}
                  className={`${btn('secondary')} min-h-[46px] w-full`}
                >
                  <RotateCcw className="h-4 w-4" />
                  Reset Demo World
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
