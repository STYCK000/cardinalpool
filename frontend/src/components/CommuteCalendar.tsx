import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Lock,
  MapPin,
  Navigation,
  Play,
  Plus,
} from 'lucide-react';
import { Trip, TripBookingItem } from '../types';
import { evaluateClientTripStartWindow } from '../config/tripPolicies';
import { Pill, StatusPill, btn, cardCls } from './ui';

interface CommuteCalendarProps {
  isDriverMode: boolean;
  allTrips: Trip[];
  myDrivenTrips: Trip[];
  myBookings: TripBookingItem[];
  onPostForDate: (date: Date) => void;
  onBrowseDate: (date: Date) => void;
  onOpenTripWorkspace: (tripId: string) => void;
  onStartTrip?: (tripId: string) => Promise<void>;
  onOpenActiveDrive?: () => void;
}

const WEEKDAY_SHORT = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

function dateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function endOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
}

function formatTimeLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--';
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

export const CommuteCalendar: React.FC<CommuteCalendarProps> = ({
  isDriverMode,
  allTrips,
  myDrivenTrips,
  myBookings,
  onPostForDate,
  onBrowseDate,
  onOpenTripWorkspace,
  onStartTrip,
  onOpenActiveDrive,
}) => {
  const today = useMemo(() => startOfDay(new Date()), []);
  const [viewMode, setViewMode] = useState<'week' | 'month'>('week');
  const [selectedDate, setSelectedDate] = useState<Date>(() => today);
  const [monthCursor, setMonthCursor] = useState<Date>(
    () => new Date(today.getFullYear(), today.getMonth(), 1)
  );
  const [startingId, setStartingId] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    const t = window.setInterval(() => setNowTick(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  // Next 7 days starting today
  const weekDays = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const d = new Date(today);
        d.setDate(today.getDate() + i);
        return d;
      }),
    [today]
  );

  // Full month calendar cells (leading blanks + days of month)
  const monthGrid = useMemo(() => {
    const year = monthCursor.getFullYear();
    const month = monthCursor.getMonth();
    const firstDow = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<Date | null> = [];
    for (let i = 0; i < firstDow; i++) cells.push(null);
    for (let day = 1; day <= daysInMonth; day++) {
      cells.push(new Date(year, month, day));
    }
    return cells;
  }, [monthCursor]);

  // Index trips & bookings by YYYY-MM-DD
  const activityByDay = useMemo(() => {
    const map: Record<
      string,
      {
        driven: Trip[];
        booked: TripBookingItem[];
        openToBook: Trip[];
      }
    > = {};

    const ensure = (k: string) => {
      if (!map[k]) map[k] = { driven: [], booked: [], openToBook: [] };
      return map[k];
    };

    for (const t of myDrivenTrips) {
      if (t.status === 'CANCELLED') continue;
      const d = new Date(t.departure_time);
      if (!Number.isNaN(d.getTime())) ensure(dateKey(d)).driven.push(t);
    }

    for (const b of myBookings) {
      if (b.status !== 'CONFIRMED' && b.status !== 'BOARDED') continue;
      if (b.trip_status === 'CANCELLED' || b.trip_status === 'COMPLETED') continue;
      const d = new Date(b.departure_time || b.booked_at);
      if (!Number.isNaN(d.getTime())) ensure(dateKey(d)).booked.push(b);
    }

    for (const t of allTrips) {
      if (t.status !== 'SCHEDULED' || t.available_seats <= 0) continue;
      const d = new Date(t.departure_time);
      if (!Number.isNaN(d.getTime())) ensure(dateKey(d)).openToBook.push(t);
    }

    return map;
  }, [allTrips, myDrivenTrips, myBookings]);

  const minAdvanceMs = Date.now() + 12 * 60 * 60 * 1000;
  const selectedKey = dateKey(selectedDate);
  const selectedEntry = activityByDay[selectedKey] || { driven: [], booked: [], openToBook: [] };
  const selectedCanSchedule = endOfDay(selectedDate).getTime() >= minAdvanceMs;

  const selectedDayLabel =
    selectedKey === dateKey(today)
      ? 'Today'
      : selectedDate.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

  const monthHeading = monthCursor.toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });

  const getDayDots = (d: Date) => {
    const k = dateKey(d);
    const entry = activityByDay[k];
    if (!entry) return { hasConfirmed: false, hasAvailable: false };
    if (isDriverMode) {
      const hasLiveOrBooked = entry.driven.some(
        (t) =>
          t.status === 'IN_PROGRESS' ||
          (t.status === 'SCHEDULED' && t.total_seats - t.available_seats > 0)
      );
      const hasScheduled = entry.driven.some((t) => t.status === 'SCHEDULED');
      return { hasConfirmed: hasLiveOrBooked, hasAvailable: hasScheduled && !hasLiveOrBooked };
    }
    return {
      hasConfirmed: entry.booked.length > 0,
      hasAvailable: entry.openToBook.length > 0,
    };
  };

  const primaryDrivenTrip =
    selectedEntry.driven.find((t) => t.status === 'IN_PROGRESS') ??
    selectedEntry.driven.find((t) => t.status === 'SCHEDULED') ??
    selectedEntry.driven[0] ??
    null;

  const primaryBooking =
    selectedEntry.booked.find((b) => b.trip_status === 'IN_PROGRESS') ??
    selectedEntry.booked[0] ??
    null;

  const handleSelectDay = (d: Date) => {
    setSelectedDate(d);
  };

  return (
    <section aria-labelledby="home-calendar-heading" className="flex flex-col space-y-3">
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 id="home-calendar-heading" className="hig-headline text-hig-label">
            {viewMode === 'week' ? 'Commute Schedule' : monthHeading}
          </h2>
          {viewMode === 'week' && (
            <span className="text-[12px] font-medium text-slate-500">
              {today.toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {viewMode === 'month' && (
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                aria-label="Previous month"
                onClick={() =>
                  setMonthCursor((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))
                }
                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-slate-500 transition hover:bg-surface-2 hover:text-hig-label"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Next month"
                onClick={() =>
                  setMonthCursor((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))
                }
                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-slate-500 transition hover:bg-surface-2 hover:text-hig-label"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              const next = viewMode === 'week' ? 'month' : 'week';
              setViewMode(next);
              if (next === 'month') {
                setMonthCursor(new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1));
              }
            }}
            className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full border border-[var(--hig-separator)] bg-hig-elevated px-3 text-[12.5px] font-semibold text-hig-label shadow-sm transition hover:bg-surface-2 active:scale-[0.97]"
          >
            {viewMode === 'week' ? (
              <>
                <Calendar className="h-3.5 w-3.5 text-hig-accent" />
                Month
              </>
            ) : (
              <>
                <CalendarDays className="h-3.5 w-3.5 text-hig-accent" />
                7 Days
              </>
            )}
          </button>
        </div>
      </div>

      {/* Calendar Card */}
      <div className={`${cardCls} overflow-hidden rounded-[22px]`}>
        {/* Week Strip or Full Month Grid */}
        <div className="p-3 sm:p-4">
          {viewMode === 'week' ? (
            <div className="grid grid-cols-7 gap-1 sm:gap-1.5" role="listbox" aria-label="Upcoming 7 days">
              {weekDays.map((d) => {
                const k = dateKey(d);
                const isSelected = k === selectedKey;
                const isToday = k === dateKey(today);
                const { hasConfirmed, hasAvailable } = getDayDots(d);
                const dayClosed = endOfDay(d).getTime() < minAdvanceMs && !hasConfirmed && !hasAvailable;

                return (
                  <button
                    key={k}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => handleSelectDay(d)}
                    className={`flex min-h-[64px] cursor-pointer flex-col items-center justify-center gap-1 rounded-[16px] px-1 py-2 transition duration-150 active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hig-accent ${
                      isSelected
                        ? 'bg-hig-accent-fill text-white shadow-[0_6px_16px_rgba(185,28,28,0.28)]'
                        : isToday
                          ? 'bg-hig-accent-tint/70 text-hig-label ring-1 ring-inset ring-hig-accent/35 hover:bg-hig-accent-tint'
                          : dayClosed
                            ? 'text-slate-400 hover:bg-surface-2/60'
                            : 'text-hig-label hover:bg-surface-2'
                    }`}
                  >
                    <span
                      className={`text-[10.5px] font-semibold uppercase tracking-[0.02em] ${
                        isSelected ? 'text-white/85' : 'text-slate-500'
                      }`}
                    >
                      {WEEKDAY_SHORT[d.getDay()]}
                    </span>
                    <span className="font-display text-[17px] font-bold leading-none tabular-nums">
                      {d.getDate()}
                    </span>
                    <span className="flex h-1.5 items-center gap-1" aria-hidden>
                      {hasConfirmed && (
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            isSelected ? 'bg-[#FFD60A]' : 'bg-emerald-500'
                          }`}
                        />
                      )}
                      {hasAvailable && (
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            isSelected ? 'bg-white/90' : 'bg-hig-accent-fill'
                          }`}
                        />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="space-y-2 animate-fade-in">
              <div className="grid grid-cols-7 text-center text-[11px] font-semibold uppercase tracking-[0.03em] text-slate-400">
                {WEEKDAY_SHORT.map((w) => (
                  <div key={w} className="py-1">
                    {w}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {monthGrid.map((d, idx) => {
                  if (!d) return <div key={`blank-${idx}`} className="h-11" />;
                  const k = dateKey(d);
                  const isSelected = k === selectedKey;
                  const isToday = k === dateKey(today);
                  const isPast = startOfDay(d).getTime() < today.getTime();
                  const { hasConfirmed, hasAvailable } = getDayDots(d);

                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() => handleSelectDay(d)}
                      className={`flex h-11 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-[12px] text-[13.5px] font-semibold tabular-nums transition active:scale-95 ${
                        isSelected
                          ? 'bg-hig-accent-fill font-bold text-white shadow-sm'
                          : isToday
                            ? 'bg-hig-accent-tint text-hig-accent ring-1 ring-inset ring-hig-accent/40'
                            : isPast
                              ? 'text-slate-400 hover:bg-surface-2/50'
                              : 'text-hig-label hover:bg-surface-2'
                      }`}
                    >
                      <span>{d.getDate()}</span>
                      <span className="flex h-1 items-center gap-0.5" aria-hidden>
                        {hasConfirmed && (
                          <span
                            className={`h-1 w-1 rounded-full ${
                              isSelected ? 'bg-[#FFD60A]' : 'bg-emerald-500'
                            }`}
                          />
                        )}
                        {hasAvailable && (
                          <span
                            className={`h-1 w-1 rounded-full ${
                              isSelected ? 'bg-white/90' : 'bg-hig-accent-fill'
                            }`}
                          />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Compact Legend */}
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-[11px] font-medium text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              {isDriverMode ? 'Active / booked drive' : 'Your reserved ride'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-hig-accent-fill" />
              {isDriverMode ? 'Open posted drive' : 'Open carpools'}
            </span>
          </div>
        </div>

        {/* Contextual Selected Day Detail Strip */}
        <div className="border-t border-[var(--hig-separator)] bg-surface-2/60 px-4 py-3.5">
          {isDriverMode ? (
            primaryDrivenTrip ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-display text-[14px] font-bold tabular-nums text-hig-label">
                      {selectedDayLabel} · {formatTimeLabel(primaryDrivenTrip.departure_time)}
                    </span>
                    <StatusPill status={primaryDrivenTrip.status} />
                  </div>
                  <div className="truncate text-[13px] text-slate-500">
                    {primaryDrivenTrip.origin_name} → Mapúa ·{' '}
                    <span className="font-semibold tabular-nums text-hig-label">
                      {primaryDrivenTrip.total_seats - primaryDrivenTrip.available_seats}/
                      {primaryDrivenTrip.total_seats} booked
                    </span>
                  </div>
                  {selectedEntry.driven.length > 1 && (
                    <div className="text-[11.5px] font-medium text-slate-500">
                      +{selectedEntry.driven.length - 1} more drive on this day
                    </div>
                  )}
                </div>

                {primaryDrivenTrip.status === 'IN_PROGRESS' ? (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenActiveDrive
                        ? onOpenActiveDrive()
                        : onOpenTripWorkspace(primaryDrivenTrip.id)
                    }
                    className={`${btn('success', 'sm')} min-h-[44px] shrink-0`}
                  >
                    <Navigation className="h-3.5 w-3.5" />
                    Resume Drive
                  </button>
                ) : primaryDrivenTrip.status === 'SCHEDULED' && onStartTrip ? (
                  (() => {
                    const startWindow = evaluateClientTripStartWindow(
                      primaryDrivenTrip.departure_time,
                      new Date(nowTick)
                    );
                    if (!startWindow.allowed) {
                      return (
                        <button
                          type="button"
                          disabled
                          title={startWindow.hint}
                          className={`${btn('secondary', 'sm')} min-h-[44px] shrink-0`}
                        >
                          <Lock className="h-3.5 w-3.5 text-slate-400" />
                          <span>{startWindow.buttonLabel}</span>
                        </button>
                      );
                    }
                    return (
                      <button
                        type="button"
                        disabled={startingId === primaryDrivenTrip.id}
                        onClick={async () => {
                          setStartingId(primaryDrivenTrip.id);
                          try {
                            await onStartTrip(primaryDrivenTrip.id);
                          } finally {
                            setStartingId(null);
                          }
                        }}
                        className={`${btn('primary', 'sm')} min-h-[44px] shrink-0`}
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                        {startingId === primaryDrivenTrip.id ? 'Starting…' : 'Start Trip'}
                      </button>
                    );
                  })()
                ) : (
                  <button
                    type="button"
                    onClick={() => onOpenTripWorkspace(primaryDrivenTrip.id)}
                    className={`${btn('secondary', 'sm')} min-h-[44px] shrink-0`}
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    View
                  </button>
                )}
              </div>
            ) : selectedCanSchedule ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-[13.5px] font-semibold text-hig-label">
                    No drive posted for {selectedDayLabel}
                  </div>
                  <p className="text-[12px] text-slate-500">
                    Share your commute to Mapúa Intramuros on this day.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onPostForDate(selectedDate)}
                  className={`${btn('primary', 'sm')} min-h-[44px] shrink-0`}
                >
                  <Plus className="h-4 w-4" />
                  Post for {selectedDayLabel}
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2.5 text-[12.5px] text-slate-500">
                <Clock className="h-4 w-4 shrink-0 text-hig-gold" />
                <span>
                  12-hour advance window closed for new drives on {selectedDayLabel}. Tap tomorrow or a later date to schedule.
                </span>
              </div>
            )
          ) : primaryBooking ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-display text-[14px] font-bold tabular-nums text-hig-label">
                    {selectedDayLabel} ·{' '}
                    {formatTimeLabel(primaryBooking.departure_time || primaryBooking.booked_at)}
                  </span>
                  <Pill tone={primaryBooking.trip_status === 'IN_PROGRESS' ? 'green' : 'cardinal'} live={primaryBooking.trip_status === 'IN_PROGRESS'}>
                    {primaryBooking.trip_status === 'IN_PROGRESS' ? 'Live Now' : 'Reserved'}
                  </Pill>
                </div>
                <div className="truncate text-[13px] text-slate-500">
                  {primaryBooking.pickup_label} → Mapúa · Driver {primaryBooking.driver_name}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onOpenTripWorkspace(primaryBooking.trip_id)}
                className={`${btn('primary', 'sm')} min-h-[44px] shrink-0`}
              >
                <MapPin className="h-3.5 w-3.5" />
                {primaryBooking.trip_status === 'IN_PROGRESS' ? 'Track Live' : 'View Route'}
              </button>
            </div>
          ) : selectedEntry.openToBook.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="text-[13.5px] font-semibold text-hig-label">
                  {selectedEntry.openToBook.length} carpool
                  {selectedEntry.openToBook.length > 1 ? 's' : ''} open on {selectedDayLabel}
                </div>
                <p className="truncate text-[12px] text-slate-500">
                  {selectedEntry.openToBook
                    .slice(0, 2)
                    .map((t) => `${t.origin_name} (${formatTimeLabel(t.departure_time)})`)
                    .join(' · ')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onBrowseDate(selectedDate)}
                className={`${btn('primary', 'sm')} min-h-[44px] shrink-0`}
              >
                <Compass className="h-3.5 w-3.5" />
                Find Rides
              </button>
            </div>
          ) : selectedCanSchedule ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="text-[13.5px] font-semibold text-hig-label">
                  No rides booked for {selectedDayLabel}
                </div>
                <p className="text-[12px] text-slate-500">
                  Explore upcoming routes heading into Mapúa Intramuros.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onBrowseDate(selectedDate)}
                className={`${btn('secondary', 'sm')} min-h-[44px] shrink-0`}
              >
                <Compass className="h-3.5 w-3.5" />
                Explore
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2.5 text-[12.5px] text-slate-500">
              <Clock className="h-4 w-4 shrink-0 text-hig-gold" />
              <span>
                12-hour booking window closed for {selectedDayLabel}. Select tomorrow or a later date to reserve a seat.
              </span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
