import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  Car,
  ChevronRight,
  Clock,
  Compass,
  KeyRound,
  Lock,
  MapPin,
  MessageSquare,
  Navigation,
  Play,
  Plus,
  Radio,
  Search,
  ShieldCheck,
  Star,
  Ticket,
  Wallet,
} from 'lucide-react';
import { Trip, TripBookingItem, TripDirection, UserProfile } from '../types';
import { useDemoMode } from '../context/DemoModeContext';
import { getTicketTierByColor } from '../config/ticketTiers';
import {
  evaluateClientTripStartWindow,
  formatDepartureCountdown,
  getTripHeadline,
} from '../config/tripPolicies';
import { ActiveTab } from './Navbar';
import { CommuteCalendar } from './CommuteCalendar';
import { TicketBadge } from './TicketBadge';
import { CrimsonTrails, Pill, Skeleton, StatusPill, btn, cardCls } from './ui';

interface HomeViewProps {
  user: UserProfile;
  trips: Trip[];
  myDrivenTrips: Trip[];
  myBookings: TripBookingItem[];
  loading: boolean;
  onSearchCorridor: (query: string, direction?: 'ALL' | TripDirection) => void;
  onNavigate: (tab: ActiveTab) => void;
  onOpenTripWorkspace: (tripId: string) => void;
  onOpenChat: (tripId: string) => void;
  onPostTrip: (initialDate?: Date) => void;
  onStartTrip?: (tripId: string) => Promise<void>;
  onOpenActiveDrive?: () => void;
}

const DEFAULT_CORRIDORS = [
  { label: 'SM City North EDSA', query: 'SM' },
  { label: 'Welcome Rotonda', query: 'Welcome Rotonda' },
  { label: 'Ayala / Taft Ave', query: 'Taft' },
];

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export const HomeView: React.FC<HomeViewProps> = ({
  user,
  trips,
  myDrivenTrips,
  myBookings,
  loading,
  onSearchCorridor,
  onNavigate,
  onOpenTripWorkspace,
  onOpenChat,
  onPostTrip,
  onStartTrip,
  onOpenActiveDrive,
}) => {
  const { demoEnabled } = useDemoMode();
  const [query, setQuery] = useState('');
  const [startingDriveId, setStartingDriveId] = useState<string | null>(null);
  const heroDirection: TripDirection = 'TO_CAMPUS';
  const [goingHomeNote, setGoingHomeNote] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  const isDriverMode = user.active_mode === 'DRIVER';
  const firstName = user.full_name.trim().split(/\s+/)[0] || 'Mapúan';
  const greeting = getTimeGreeting();

  const activeBookings = useMemo(
    () =>
      myBookings.filter(
        (b) =>
          (b.status === 'CONFIRMED' || b.status === 'BOARDED') &&
          b.trip_status !== 'COMPLETED' &&
          b.trip_status !== 'CANCELLED'
      ),
    [myBookings]
  );

  const activeDrivenTrips = useMemo(
    () => myDrivenTrips.filter((t) => t.status === 'SCHEDULED' || t.status === 'IN_PROGRESS'),
    [myDrivenTrips]
  );

  const liveBooking = activeBookings.find((b) => b.trip_status === 'IN_PROGRESS') ?? null;
  const liveDriven = activeDrivenTrips.find((t) => t.status === 'IN_PROGRESS') ?? null;
  const nextBooking = liveBooking ?? activeBookings[0] ?? null;
  const nextDriven = liveDriven ?? activeDrivenTrips[0] ?? null;

  const upcomingOpenTrips = useMemo(
    () =>
      trips
        .filter((t) => t.status === 'SCHEDULED' || t.status === 'IN_PROGRESS')
        .sort((a, b) => new Date(a.departure_time).getTime() - new Date(b.departure_time).getTime())
        .slice(0, 3),
    [trips]
  );

  const corridorShortcuts = useMemo(() => {
    const seen = new Set<string>();
    const items: Array<{ label: string; query: string }> = [];

    for (const b of myBookings) {
      if (b.pickup_label && !seen.has(b.pickup_label.toLowerCase())) {
        seen.add(b.pickup_label.toLowerCase());
        items.push({ label: b.pickup_label, query: b.pickup_label });
      }
      if (items.length >= 2) break;
    }

    for (const def of DEFAULT_CORRIDORS) {
      if (items.length >= 3) break;
      if (!seen.has(def.label.toLowerCase())) {
        seen.add(def.label.toLowerCase());
        items.push(def);
      }
    }
    return items;
  }, [myBookings]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSearchCorridor(query.trim(), heroDirection);
  };

  const iconSurfaceBase =
    'text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_4px_10px_rgba(0,0,0,0.20)] ring-1 ring-inset ring-black/10 dark:ring-white/15';

  const riderQuickActions = [
    {
      label: 'Find Rides',
      hint: 'Browse Manila routes to Intramuros',
      Icon: Compass,
      accentCls: `bg-gradient-to-b from-[#9E1B22] to-[#6E1117] ${iconSurfaceBase}`,
      tileWashCls:
        'from-[#8F161D]/[0.13] via-[#8F161D]/[0.03] to-transparent dark:from-[#9E1B22]/[0.14] dark:via-transparent',
      tileBorderCls: 'sm:border-[#8F161D]/20 dark:sm:border-[var(--hig-separator)]',
      live: false,
      onClick: () => onNavigate('explore'),
    },
    {
      label: liveBooking ? 'Live Ride' : 'Activity',
      hint: liveBooking
        ? 'Follow your live route and arrival time'
        : `${activeBookings.length} upcoming ride${activeBookings.length === 1 ? '' : 's'}`,
      Icon: liveBooking ? Radio : Car,
      accentCls: liveBooking
        ? `bg-gradient-to-b from-[#34C759] to-[#1F8A3B] ${iconSurfaceBase}`
        : `bg-gradient-to-b from-[#0A84FF] to-[#0066D6] ${iconSurfaceBase}`,
      tileWashCls: liveBooking
        ? 'from-[#248A3D]/[0.14] via-[#248A3D]/[0.03] to-transparent dark:from-[#30D158]/[0.12] dark:via-transparent'
        : 'from-[#007AFF]/[0.12] via-[#007AFF]/[0.03] to-transparent dark:from-[#0A84FF]/[0.11] dark:via-transparent',
      tileBorderCls: liveBooking
        ? 'sm:border-[#248A3D]/25 dark:sm:border-[var(--hig-separator)]'
        : 'sm:border-[#007AFF]/20 dark:sm:border-[var(--hig-separator)]',
      live: Boolean(liveBooking),
      onClick: () => onNavigate('activity'),
    },
    {
      label: 'Wallet',
      hint: `${user.ticket_balance} tickets available`,
      Icon: Wallet,
      accentCls: `bg-gradient-to-b from-[#E59400] to-[#B45309] ${iconSurfaceBase}`,
      tileWashCls:
        'from-[#F59E0B]/[0.15] via-[#F59E0B]/[0.04] to-transparent dark:from-[#FFD60A]/[0.09] dark:via-transparent',
      tileBorderCls: 'sm:border-[#C98204]/25 dark:sm:border-[var(--hig-separator)]',
      live: false,
      onClick: () => onNavigate('wallet'),
    },
  ];

  const needsDriverVerification = isDriverMode && !user.driver_verified && !demoEnabled;
  const needsVerification = !user.email_verified || !user.campus_id_verified || needsDriverVerification;

  const accountSummaryBlock = (
    <div className="space-y-3 pt-1">
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => onNavigate('wallet')}
          className={`${cardCls} hig-card-interactive group relative flex min-h-[86px] cursor-pointer flex-col justify-between overflow-hidden rounded-[18px] border-[#C98204]/25 px-3 py-3.5 text-left active:scale-[0.98] dark:border-[var(--hig-separator)] sm:p-4`}
        >
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#F59E0B]/[0.15] via-[#F59E0B]/[0.04] to-transparent dark:from-[#FFD60A]/[0.08] dark:via-transparent"
          />
          <div className="relative flex items-center justify-between gap-1 text-[12px] font-medium text-slate-600 dark:text-slate-400 sm:gap-2 sm:text-[13px]">
            <span className="inline-flex min-w-0 items-center gap-1 sm:gap-1.5">
              <Ticket className="h-3.5 w-3.5 shrink-0 text-hig-gold sm:h-4 sm:w-4" />
              <span className="whitespace-nowrap">Tickets</span>
            </span>
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400 transition group-hover:translate-x-0.5 sm:h-4 sm:w-4" />
          </div>
          <div className="relative font-display text-[26px] font-bold tabular-nums leading-none tracking-[-0.025em] text-hig-label">
            {user.ticket_balance}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('activity')}
          className={`${cardCls} hig-card-interactive group relative flex min-h-[86px] cursor-pointer flex-col justify-between overflow-hidden rounded-[18px] border-[#8F161D]/20 px-3 py-3.5 text-left active:scale-[0.98] dark:border-[var(--hig-separator)] sm:p-4`}
        >
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#8F161D]/[0.13] via-[#8F161D]/[0.03] to-transparent dark:from-[#9E1B22]/[0.13] dark:via-transparent"
          />
          <div className="relative flex items-center justify-between gap-1 text-[12px] font-medium text-slate-600 dark:text-slate-400 sm:gap-2 sm:text-[13px]">
            <span className="inline-flex min-w-0 items-center gap-1 sm:gap-1.5">
              <Car className="h-3.5 w-3.5 shrink-0 text-hig-accent sm:h-4 sm:w-4" />
              <span className="whitespace-nowrap">
                {isDriverMode ? 'Upcoming Drives' : 'Upcoming Rides'}
              </span>
            </span>
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400 transition group-hover:translate-x-0.5 sm:h-4 sm:w-4" />
          </div>
          <div className="relative font-display text-[26px] font-bold tabular-nums leading-none tracking-[-0.025em] text-hig-label">
            {isDriverMode ? activeDrivenTrips.length : activeBookings.length}
          </div>
        </button>
      </div>

      {needsVerification && (
        <button
          type="button"
          onClick={() => onNavigate('profile')}
          className={`${cardCls} hig-card-interactive group relative flex w-full cursor-pointer items-center justify-between gap-3 overflow-hidden rounded-[18px] border-[#C98204]/25 px-4 py-3.5 text-left active:scale-[0.99] dark:border-[var(--hig-separator)]`}
        >
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#F59E0B]/[0.14] via-[#F59E0B]/[0.03] to-transparent dark:from-[#FFD60A]/[0.08] dark:via-transparent"
          />
          <div className="relative flex min-w-0 items-center gap-3">
            <span
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-gradient-to-b from-[#E59400] to-[#B45309] ${iconSurfaceBase}`}
            >
              <ShieldCheck className="h-[19px] w-[19px]" strokeWidth={2} />
            </span>
            <div className="min-w-0">
              <div className="truncate text-[14px] font-semibold text-hig-label">
                {needsDriverVerification ? "Verify Driver's License to Post Trips" : 'Verify Your Mapúa Account'}
              </div>
              <div className="truncate text-[13px] text-slate-500">
                {!user.email_verified
                  ? 'Confirm your Mapúa email in Profile.'
                  : needsDriverVerification
                    ? 'Upload your LTO license photo in Profile → Verification Center.'
                    : "Add your Campus ID or Driver's License for verified badges."}
              </div>
            </div>
          </div>
          <ChevronRight className="relative h-4 w-4 shrink-0 text-slate-400 transition group-hover:translate-x-0.5" />
        </button>
      )}
    </div>
  );

  const driverNextTripBlock = (
    <section className="flex flex-col space-y-3">
      <h2 className="hig-headline text-hig-label">
        {nextDriven ? 'Next Trip' : 'Get Started'}
      </h2>

      {nextDriven ? (
        <div className={`${cardCls} relative flex flex-1 flex-col justify-between overflow-hidden rounded-[22px] border-[#8F161D]/25 bg-gradient-to-br from-hig-elevated via-hig-elevated to-[#8F161D]/[0.08] p-5 dark:border-[#9E1B22]/30 dark:to-[#8F161D]/[0.20]`}>
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <StatusPill status={nextDriven.status} />
              <TicketBadge color={nextDriven.ticket_color} size="sm" />
            </div>

            <div>
              <h3 className="hig-title-3 text-hig-label">
                {nextDriven.trip_direction === 'FROM_CAMPUS'
                  ? `Mapúa Intramuros → ${nextDriven.destination_name}`
                  : `${nextDriven.origin_name} → Mapúa Intramuros`}
              </h3>
              {(() => {
                const dep = formatDepartureCountdown(nextDriven.departure_time, nextDriven.status);
                return (
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px]">
                    <span className="font-display text-[15px] font-bold tabular-nums text-hig-label">
                      {dep.timeLabel}
                    </span>
                    <span className="text-slate-500">· {dep.dateLabel}</span>
                    {dep.countdownLabel && <Pill tone={dep.tone}>{dep.countdownLabel}</Pill>}
                  </div>
                );
              })()}
            </div>

            {/* Pick-Up Stops & Destination Route Timeline */}
            {nextDriven.pickup_points.length > 0 && (
              <div className="relative space-y-2.5">
                <span
                  aria-hidden
                  className="pointer-events-none absolute bottom-[10px] left-[9.25px] top-[10px] w-[1.5px] rounded-full bg-gradient-to-b from-[#F59E0B]/55 via-[var(--hig-separator)] to-[#8F161D]/65"
                />
                {nextDriven.pickup_points.slice(0, 3).map((stop) => {
                  const waitingSeats = (nextDriven.bookings || [])
                    .filter((b) => b.pickup_point_id === stop.id && b.status === 'CONFIRMED')
                    .reduce((sum, b) => sum + b.seats_booked, 0);
                  return (
                    <div key={stop.id} className="relative flex items-center gap-3 text-[13px]">
                      <span className="relative z-10 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-gold-400 font-mono text-[10.5px] font-bold leading-none text-[#121010] ring-[3px] ring-hig-elevated">
                        {stop.sequence_order}
                      </span>
                      <span className="min-w-0 flex-1 truncate font-semibold text-hig-label">
                        {stop.label}
                      </span>
                      <span className="shrink-0 text-[12px] font-semibold tabular-nums text-slate-500">
                        {waitingSeats > 0 ? `${waitingSeats} waiting` : `+${stop.estimated_offset_minutes}m`}
                      </span>
                    </div>
                  );
                })}
                <div className="relative flex items-center gap-3 text-[12.5px]">
                  <span className="relative z-10 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-hig-accent-fill text-white ring-[3px] ring-hig-elevated">
                    <Navigation className="h-2.5 w-2.5" strokeWidth={2.4} />
                  </span>
                  <span className="min-w-0 flex-1 truncate font-medium text-slate-500">
                    Mapúa University Intramuros
                  </span>
                  {nextDriven.distance_km ? (
                    <span className="shrink-0 tabular-nums text-slate-500">{nextDriven.distance_km} km</span>
                  ) : null}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 rounded-[14px] border border-[var(--hig-separator)] bg-surface-2/80 px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1" aria-hidden>
                  {Array.from({ length: nextDriven.total_seats }).map((_, i) => {
                    const filled = i < nextDriven.total_seats - nextDriven.available_seats;
                    return (
                      <span
                        key={i}
                        className={`h-2.5 w-2.5 rounded-full ${
                          filled ? 'bg-hig-accent-fill' : 'border border-slate-400 bg-transparent'
                        }`}
                      />
                    );
                  })}
                </div>
                <span className="text-[12.5px] font-semibold tabular-nums text-hig-label">
                  {nextDriven.total_seats - nextDriven.available_seats}/{nextDriven.total_seats} booked
                </span>
              </div>
              {(() => {
                const escrowPhp = (nextDriven.bookings || [])
                  .filter((b) => b.status === 'CONFIRMED' || b.status === 'BOARDED')
                  .reduce((s, b) => s + (b.payout_php || 0), 0);
                return escrowPhp > 0 ? (
                  <span className="text-[12.5px] font-bold tabular-nums text-emerald-700 dark:text-[#30D158]">
                    ₱{escrowPhp.toLocaleString()} held
                  </span>
                ) : null;
              })()}
            </div>
          </div>

          {(() => {
            const startWindow = evaluateClientTripStartWindow(
              nextDriven.departure_time,
              new Date(nowTick)
            );
            return (
              <div className="mt-5 space-y-2 border-t border-[var(--hig-separator)] pt-4">
                <div className="flex flex-wrap items-center gap-2">
                  {nextDriven.status === 'IN_PROGRESS' ? (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenActiveDrive ? onOpenActiveDrive() : onOpenTripWorkspace(nextDriven.id)
                      }
                      className={`${btn('success')} min-h-[48px] flex-1`}
                    >
                      <Navigation className="h-4 w-4" />
                      Resume Active Drive
                    </button>
                  ) : onStartTrip ? (
                    startWindow.allowed ? (
                      <button
                        type="button"
                        disabled={startingDriveId === nextDriven.id}
                        onClick={async () => {
                          setStartingDriveId(nextDriven.id);
                          try {
                            await onStartTrip(nextDriven.id);
                          } finally {
                            setStartingDriveId(null);
                          }
                        }}
                        className={`${btn('primary')} min-h-[48px] flex-1`}
                      >
                        <Play className="h-4 w-4 fill-current" />
                        {startingDriveId === nextDriven.id ? 'Starting…' : 'Start Live Trip'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled
                        title={startWindow.hint}
                        className={`${btn('secondary')} min-h-[48px] flex-1`}
                      >
                        <Lock className="h-4 w-4 shrink-0 text-slate-400" />
                        <span className="truncate">{startWindow.buttonLabel}</span>
                      </button>
                    )
                  ) : (
                    <button
                      type="button"
                      onClick={() => onOpenTripWorkspace(nextDriven.id)}
                      className={`${btn('primary')} min-h-[48px] flex-1`}
                    >
                      <MapPin className="h-4 w-4" />
                      Open Live View
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onOpenChat(nextDriven.id)}
                    className={`${btn('secondary')} min-h-[48px]`}
                  >
                    <MessageSquare className="h-4 w-4" />
                    Chat
                  </button>
                </div>

                {nextDriven.status === 'SCHEDULED' && onStartTrip && !startWindow.allowed && (
                  <p className="flex items-center gap-1.5 text-[12px] text-slate-500">
                    <Clock className="h-3.5 w-3.5 shrink-0 text-hig-gold" />
                    <span>{startWindow.hint}</span>
                  </p>
                )}
              </div>
            );
          })()}
        </div>
      ) : (
        <div className={`${cardCls} relative flex flex-1 flex-col justify-between overflow-hidden rounded-[22px] border-[#8F161D]/25 bg-gradient-to-br from-hig-elevated via-hig-elevated to-[#8F161D]/[0.08] p-5 dark:border-[#9E1B22]/30 dark:to-[#8F161D]/[0.20]`}>
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="hig-headline text-hig-label">No Scheduled Drives</h3>
              <Pill tone="cardinal">12h Window</Pill>
            </div>
            <p className="text-[14px] leading-relaxed text-slate-500">
              Post a carpool route to Mapúa Intramuros at least 12 hours ahead so fellow Mapúans can reserve seats.
            </p>
          </div>
          <div className="mt-5 flex flex-wrap gap-2 border-t border-[var(--hig-separator)] pt-4">
            <button type="button" onClick={() => onPostTrip()} className={btn('primary', 'sm')}>
              <Plus className="h-4 w-4" />
              Post a Trip
            </button>
            <button type="button" onClick={() => onNavigate('about')} className={btn('secondary', 'sm')}>
              How It Works
            </button>
          </div>
        </div>
      )}
    </section>
  );

  return (
    <div className="space-y-5 sm:space-y-7">
      {/* Signature Mapúa Cardinal-Ember Gradient Hero + Search */}
      <section className="space-y-3.5">
        <div className="relative overflow-hidden rounded-[24px] border border-black/10 bg-[#5B1427] p-5 text-[#FDFCF9] shadow-hig-sheet dark:border-white/[0.12] dark:bg-[#0E0B0B] dark:text-[#F5F5F7] sm:rounded-[28px] sm:p-7">
          <CrimsonTrails variant="hero" />

          <div className="relative space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h1 className="hig-large-title text-[28px] text-[#FDFCF9] dark:text-[#F5F5F7] sm:text-[36px]">
                  {greeting}, {firstName}
                </h1>
                <p className="mt-1 text-[14px] text-[#FDFCF9]/85 dark:text-[#AEAEB2] sm:text-[15px]">
                  {isDriverMode
                    ? 'Post your drive to Mapúa Intramuros at least 12 hours ahead and share open seats.'
                    : 'Reserve a ride to Mapúa Intramuros at least 12 hours ahead.'}
                </p>
              </div>

              {!isDriverMode && (
                <div
                  role="tablist"
                  aria-label="Trip direction"
                  className="inline-flex self-start rounded-full border border-white/20 bg-black/25 p-1 text-[13px] font-semibold sm:self-auto"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected="true"
                    onClick={() => setGoingHomeNote(false)}
                    className="min-h-[34px] cursor-pointer rounded-full bg-white px-3.5 py-1 text-[#1D1D1F] shadow-sm transition"
                  >
                    To Mapúa
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected="false"
                    aria-disabled="true"
                    onClick={() => setGoingHomeNote(true)}
                    className="inline-flex min-h-[34px] cursor-not-allowed items-center gap-1.5 rounded-full px-3 py-1 text-white/75 transition hover:text-white"
                  >
                    <span>Going Home</span>
                    <span className="rounded-full bg-[#FFD60A]/25 px-1.5 py-0.5 text-[10px] font-semibold text-[#FDE68A]">
                      Soon
                    </span>
                  </button>
                </div>
              )}
            </div>

            {isDriverMode ? (
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => onPostTrip()}
                  className={`${btn('light')} shadow-[0_6px_18px_rgba(0,0,0,0.22)]`}
                >
                  <Plus className="h-4 w-4 text-[#8F161D]" strokeWidth={2.4} />
                  Post a Trip
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('activity')}
                  className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full border border-white/20 bg-black/20 px-4 py-2 text-[14px] font-semibold text-white transition duration-150 hover:bg-black/30 active:scale-[0.97]"
                >
                  <Car className="h-4 w-4 text-[#FFD60A]" />
                  Manage Drives
                </button>
              </div>
            ) : (
              <>
                {goingHomeNote && (
                  <p
                    role="status"
                    className="rounded-[12px] border border-[#FFD60A]/35 bg-black/35 px-3.5 py-2.5 text-[13px] font-medium text-[#FDE68A] animate-fade-in"
                  >
                    Going Home trips are coming soon. Rides to Mapúa Intramuros are available now.
                  </p>
                )}

                <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5C5C61] dark:text-[#AEAEB2]" />
                    <input
                      type="search"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Search pick-up area"
                      aria-label="Search pick-up area"
                      className="min-h-[44px] w-full rounded-full border-[1.5px] border-white/20 bg-white/95 py-2.5 pl-10 pr-4 text-[16px] text-[#1D1D1F] placeholder:text-[#5C5C61] shadow-sm transition duration-150 focus:border-[#FFD60A] focus:bg-white focus:outline-none focus:ring-[3px] focus:ring-[#FFD60A]/30 dark:border-white/15 dark:bg-[#1C1C1E]/95 dark:text-[#F5F5F7] dark:placeholder:text-[#AEAEB2] dark:focus:bg-[#1C1C1E] sm:text-[15px]"
                    />
                  </div>
                  <button
                    type="submit"
                    aria-label="Find rides"
                    className={`${btn('light')} shrink-0 shadow-[0_6px_18px_rgba(0,0,0,0.22)]`}
                  >
                    <span>
                      Find<span className="hidden sm:inline"> Rides</span>
                    </span>
                    <ArrowRight className="h-4 w-4 text-[#8F161D]" />
                  </button>
                </form>

                <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible">
                  <span className="shrink-0 text-[12px] font-medium text-white/75">Popular</span>
                  {corridorShortcuts.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => onSearchCorridor(item.query, heroDirection)}
                      className="inline-flex min-h-[34px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-white/20 bg-black/20 px-3 py-1 text-[12.5px] font-medium text-white transition duration-150 hover:bg-black/30 active:scale-[0.97]"
                    >
                      <MapPin className="h-3.5 w-3.5 text-[#FFD60A]" />
                      {item.label}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </section>

      {/* Row 2: Driver = Next Trip up top + Commute Schedule | Rider = Quick Actions + Next Trip */}
      {isDriverMode ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          {/* Driver Primary Focus: Next Trip first, followed by Account Summary */}
          <div className="flex flex-col space-y-4 lg:col-span-6">
            {driverNextTripBlock}
            {accountSummaryBlock}
          </div>

          {/* Driver Commute Calendar (switched below Next Trip on mobile, beside on desktop) */}
          <div className="flex flex-col lg:col-span-6">
            <CommuteCalendar
              isDriverMode
              allTrips={trips}
              myDrivenTrips={myDrivenTrips}
              myBookings={myBookings}
              onPostForDate={(date) => onPostTrip(date)}
              onBrowseDate={() => onNavigate('explore')}
              onOpenTripWorkspace={onOpenTripWorkspace}
              onStartTrip={onStartTrip}
              onOpenActiveDrive={onOpenActiveDrive}
            />
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
          <section aria-labelledby="home-actions-heading" className="flex flex-col space-y-3 lg:col-span-7">
            <h2 id="home-actions-heading" className="hig-headline text-hig-label">
              Quick Actions
            </h2>
            <div className="relative grid flex-1 grid-cols-3 gap-1 overflow-hidden rounded-[20px] border border-[var(--hig-tile-border,var(--hig-separator))] bg-[image:var(--hig-tile-surface)] bg-hig-elevated p-3 shadow-hig-card sm:grid-cols-3 sm:gap-3 sm:overflow-visible sm:rounded-none sm:border-0 sm:bg-none sm:bg-transparent sm:p-0 sm:shadow-none">
              <div
                aria-hidden
                className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#8F161D]/[0.11] via-transparent to-[#F59E0B]/[0.12] dark:from-[#9E1B22]/[0.14] dark:via-transparent dark:to-[#FFD60A]/[0.07] sm:hidden"
              />
              {riderQuickActions.map(({ label, hint, Icon, accentCls, tileWashCls, tileBorderCls, live, onClick }) => (
                <button
                  key={label}
                  type="button"
                  onClick={onClick}
                  className={`group relative flex min-h-[76px] cursor-pointer flex-col items-center justify-center gap-2 rounded-[14px] px-1 py-1.5 text-center transition duration-150 ease-hig-snappy hover:bg-black/[0.03] active:bg-black/[0.06] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--hig-accent-ring)] dark:hover:bg-surface-2/60 dark:active:bg-surface-2 sm:min-h-[96px] sm:items-stretch sm:justify-between sm:gap-3.5 sm:overflow-hidden sm:rounded-[18px] sm:border sm:bg-[image:var(--hig-tile-surface)] sm:bg-hig-elevated sm:p-4 sm:text-left sm:shadow-hig-card sm:transition sm:duration-200 sm:ease-hig-spring sm:hover:-translate-y-0.5 sm:hover:shadow-hig-card-hover sm:active:scale-[0.98] ${tileBorderCls}`}
                >
                  <div
                    aria-hidden
                    className={`pointer-events-none absolute inset-0 hidden bg-gradient-to-br sm:block ${tileWashCls}`}
                  />
                  <div className="relative flex items-center justify-center sm:justify-between">
                    <span
                      className={`relative flex h-12 w-12 items-center justify-center rounded-[14px] transition-transform duration-150 ease-hig-snappy group-active:scale-[0.93] sm:h-11 sm:w-11 sm:rounded-[12px] sm:group-active:scale-100 ${accentCls}`}
                    >
                      <Icon className="h-[21px] w-[21px] sm:h-5 sm:w-5" strokeWidth={2} />
                      {live && (
                        <span className="live-dot absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-hig-elevated" />
                      )}
                    </span>
                    <ChevronRight className="hidden h-4 w-4 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-hig-accent sm:block" />
                  </div>
                  <div className="relative w-full min-w-0">
                    <div className="truncate text-[12px] font-medium tracking-[-0.005em] text-hig-label/90 sm:text-[15px] sm:font-semibold sm:text-hig-label">
                      {label}
                    </div>
                    <div className="mt-0.5 hidden line-clamp-1 text-[13px] text-slate-500 sm:block">{hint}</div>
                  </div>
                </button>
              ))}
            </div>

            {accountSummaryBlock}
          </section>

          <section className="flex flex-col space-y-3 lg:col-span-5">
            <h2 className="hig-headline text-hig-label">
              {nextBooking ? 'Next Trip' : 'Get Started'}
            </h2>

            {nextBooking ? (
              <div className={`${cardCls} relative flex flex-1 flex-col justify-between overflow-hidden rounded-[22px] border-[#8F161D]/25 bg-gradient-to-br from-hig-elevated via-hig-elevated to-[#8F161D]/[0.08] p-5 dark:border-[#9E1B22]/30 dark:to-[#8F161D]/[0.20]`}>
                <div className="space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Pill tone={nextBooking.trip_status === 'IN_PROGRESS' ? 'green' : 'cardinal'} live={nextBooking.trip_status === 'IN_PROGRESS'}>
                      {nextBooking.trip_status === 'IN_PROGRESS' ? 'Live Now' : 'Reserved Seat'}
                    </Pill>
                    <TicketBadge color={nextBooking.ticket_color} />
                  </div>

                  <div>
                    <h3 className="hig-title-3 text-hig-label">
                      {nextBooking.trip_direction === 'FROM_CAMPUS'
                        ? `Mapúa Intramuros → ${nextBooking.pickup_label}`
                        : `${nextBooking.pickup_label} → Mapúa Intramuros`}
                    </h3>
                    <p className="mt-1 text-[13px] text-slate-500">
                      Driver {nextBooking.driver_name}
                      {nextBooking.vehicle_plate_number ? (
                        <>
                          {' · '}
                          <span className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[12px] text-hig-label">
                            {nextBooking.vehicle_plate_number}
                          </span>
                        </>
                      ) : null}
                    </p>
                    {(() => {
                      const dep = formatDepartureCountdown(nextBooking.departure_time, nextBooking.trip_status);
                      return (
                        <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[13px]">
                          <span className="font-display text-[15px] font-bold tabular-nums text-hig-label">
                            {dep.timeLabel}
                          </span>
                          <span className="text-slate-500">· {dep.dateLabel}</span>
                          {dep.countdownLabel && <Pill tone={dep.tone}>{dep.countdownLabel}</Pill>}
                        </div>
                      );
                    })()}
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-2.5 border-t border-[var(--hig-separator)] pt-4">
                  {nextBooking.completion_pin ? (
                    <div className="inline-flex items-center gap-2 rounded-full bg-surface-2 px-3 py-1.5 text-[12px]">
                      <KeyRound className="h-3.5 w-3.5 text-hig-gold" />
                      <span className="text-slate-500">PIN</span>
                      <span className="font-mono font-bold tracking-[0.18em] text-hig-label">
                        {nextBooking.completion_pin}
                      </span>
                    </div>
                  ) : (
                    <span className="text-[13px] text-slate-500">Ready for pick-up</span>
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenChat(nextBooking.trip_id)}
                      className={btn('secondary', 'sm')}
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      Message
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenTripWorkspace(nextBooking.trip_id)}
                      className={btn('primary', 'sm')}
                    >
                      <MapPin className="h-3.5 w-3.5" />
                      {nextBooking.trip_status === 'IN_PROGRESS' ? 'Track Live' : 'View Route'}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className={`${cardCls} relative flex flex-1 flex-col justify-between overflow-hidden rounded-[22px] border-[#8F161D]/25 bg-gradient-to-br from-hig-elevated via-hig-elevated to-[#8F161D]/[0.08] p-5 dark:border-[#9E1B22]/30 dark:to-[#8F161D]/[0.20]`}>
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="hig-headline text-hig-label">No Upcoming Rides</h3>
                    <Pill tone="cardinal">12h Window</Pill>
                  </div>
                  <p className="text-[14px] leading-relaxed text-slate-500">
                    Reserve a seat on an upcoming route to Mapúa Intramuros.
                  </p>
                </div>
                <div className="mt-5 flex flex-wrap gap-2 border-t border-[var(--hig-separator)] pt-4">
                  <button type="button" onClick={() => onNavigate('explore')} className={btn('primary', 'sm')}>
                    Explore Rides
                  </button>
                  <button type="button" onClick={() => onNavigate('about')} className={btn('secondary', 'sm')}>
                    How It Works
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Row 3: Rider = Leaving Soon (Explore feed) | Driver = Your Scheduled Drives */}
      {!isDriverMode ? (
        <section aria-labelledby="home-upcoming-heading" className="space-y-3.5">
          <div className="flex items-center justify-between gap-3">
            <h2 id="home-upcoming-heading" className="hig-headline text-hig-label">
              Leaving Soon
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('explore')}
              className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 text-[14px] font-semibold text-hig-accent transition hover:underline"
            >
              See All
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
              <Skeleton className="h-44 rounded-[16px]" />
              <Skeleton className="h-44 rounded-[16px]" />
              <Skeleton className="h-44 rounded-[16px]" />
            </div>
          ) : upcomingOpenTrips.length === 0 ? (
            <div className={`${cardCls} flex flex-wrap items-center justify-between gap-4 p-5`}>
              <p className="text-[14px] text-slate-500">
                No rides scheduled right now. Check back soon or browse corridors in Explore.
              </p>
              <button type="button" onClick={() => onNavigate('explore')} className={btn('primary', 'sm')}>
                <Compass className="h-4 w-4" />
                Explore Rides
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
              {upcomingOpenTrips.map((trip) => {
                const dep = formatDepartureCountdown(trip.departure_time, trip.status);
                const headline = getTripHeadline(trip);
                const tier = getTicketTierByColor(trip.ticket_color);
                const seatsTaken = trip.total_seats - trip.available_seats;
                return (
                  <article
                    key={trip.id}
                    onClick={() =>
                      onSearchCorridor(
                        headline.primary,
                        headline.isGoingHome ? 'FROM_CAMPUS' : 'TO_CAMPUS'
                      )
                    }
                    className={`${cardCls} hig-card-interactive group relative flex cursor-pointer flex-col justify-between gap-4 overflow-hidden p-4 transition duration-150 active:scale-[0.99]`}
                  >
                    <div
                      aria-hidden
                      className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#F59E0B]/[0.11] via-transparent to-[#8F161D]/[0.09] dark:from-[#8F161D]/[0.14] dark:via-transparent dark:to-[#FFD60A]/[0.05]"
                    />
                    <div className="relative space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <StatusPill status={trip.status} />
                        <TicketBadge color={tier.color} />
                      </div>
                      <div>
                        <h3 className="truncate font-display text-[17px] font-semibold tracking-[-0.01em] text-hig-label group-hover:text-hig-accent">
                          {headline.primary}
                        </h3>
                        <p className="text-[13px] text-slate-500">{headline.secondary}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <span className="inline-flex items-center gap-1.5 font-display text-[15px] font-semibold tabular-nums text-hig-label">
                          <CalendarClock className="h-3.5 w-3.5 text-hig-accent" />
                          {dep.timeLabel}
                        </span>
                        <span className="text-[13px] text-slate-500">{dep.dateLabel}</span>
                        {dep.countdownLabel && <Pill tone={dep.tone}>{dep.countdownLabel}</Pill>}
                      </div>
                    </div>

                    <div className="relative flex items-center justify-between border-t border-[var(--hig-separator)] pt-3 text-[13px]">
                      <span className="inline-flex items-center gap-1.5 truncate font-medium text-hig-label">
                        <span className="truncate">{trip.driver_name}</span>
                        {trip.driver_verified && (
                          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        )}
                        {trip.driver_avg_rating != null && (
                          <span className="inline-flex items-center gap-0.5 tabular-nums text-amber-700 dark:text-amber-300">
                            <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                            {trip.driver_avg_rating.toFixed(1)}
                          </span>
                        )}
                      </span>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="flex items-center gap-1" aria-hidden>
                          {Array.from({ length: trip.total_seats }).map((_, i) => (
                            <span
                              key={i}
                              className={`h-2 w-2 rounded-full ${
                                i < seatsTaken ? 'bg-hig-accent-fill' : 'border border-slate-400 bg-transparent'
                              }`}
                            />
                          ))}
                        </span>
                        <span className="font-mono text-[13px] font-semibold tabular-nums text-slate-500">
                          {trip.available_seats}/{trip.total_seats}
                        </span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        <section aria-labelledby="home-driver-trips-heading" className="space-y-3.5">
          <div className="flex items-center justify-between gap-3">
            <h2 id="home-driver-trips-heading" className="hig-headline text-hig-label">
              Your Scheduled Drives
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('activity')}
              className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 text-[14px] font-semibold text-hig-accent transition hover:underline"
            >
              Manage All
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
              <Skeleton className="h-40 rounded-[16px]" />
              <Skeleton className="h-40 rounded-[16px]" />
            </div>
          ) : activeDrivenTrips.length === 0 ? (
            <div className={`${cardCls} flex flex-wrap items-center justify-between gap-4 p-5`}>
              <p className="text-[14px] text-slate-500">
                You have no scheduled drives yet. Post your next route to Mapúa Intramuros.
              </p>
              <button type="button" onClick={() => onPostTrip()} className={btn('primary', 'sm')}>
                <Plus className="h-4 w-4" />
                Post a Trip
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
              {activeDrivenTrips.slice(0, 3).map((trip) => {
                const dep = formatDepartureCountdown(trip.departure_time, trip.status);
                const headline = getTripHeadline(trip);
                const tier = getTicketTierByColor(trip.ticket_color);
                const seatsTaken = trip.total_seats - trip.available_seats;
                return (
                  <article
                    key={trip.id}
                    onClick={() => onOpenTripWorkspace(trip.id)}
                    className={`${cardCls} hig-card-interactive group relative flex cursor-pointer flex-col justify-between gap-4 overflow-hidden p-4 transition duration-150 active:scale-[0.99]`}
                  >
                    <div
                      aria-hidden
                      className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#F59E0B]/[0.11] via-transparent to-[#8F161D]/[0.09] dark:from-[#8F161D]/[0.14] dark:via-transparent dark:to-[#FFD60A]/[0.05]"
                    />
                    <div className="relative space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <StatusPill status={trip.status} />
                        <TicketBadge color={tier.color} />
                      </div>
                      <div>
                        <h3 className="truncate font-display text-[17px] font-semibold tracking-[-0.01em] text-hig-label group-hover:text-hig-accent">
                          {headline.primary}
                        </h3>
                        <p className="text-[13px] text-slate-500">{headline.secondary}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <span className="inline-flex items-center gap-1.5 font-display text-[15px] font-semibold tabular-nums text-hig-label">
                          <CalendarClock className="h-3.5 w-3.5 text-hig-accent" />
                          {dep.timeLabel}
                        </span>
                        <span className="text-[13px] text-slate-500">{dep.dateLabel}</span>
                        {dep.countdownLabel && <Pill tone={dep.tone}>{dep.countdownLabel}</Pill>}
                      </div>
                    </div>

                    <div className="relative flex items-center justify-between border-t border-[var(--hig-separator)] pt-3 text-[13px]">
                      <span className="font-medium text-slate-500">
                        {seatsTaken} of {trip.total_seats} seats booked
                      </span>
                      <span className="inline-flex items-center gap-1 font-semibold text-hig-accent">
                        Open
                        <ChevronRight className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
