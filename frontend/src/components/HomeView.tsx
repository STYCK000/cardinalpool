import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  Car,
  ChevronRight,
  Compass,
  KeyRound,
  MapPin,
  MessageSquare,
  Plus,
  Radio,
  Search,
  ShieldCheck,
  Star,
  Ticket,
  Wallet,
} from 'lucide-react';
import { Trip, TripBookingItem, TripDirection, UserProfile } from '../types';
import { getTicketTierByColor } from '../config/ticketTiers';
import { formatDepartureCountdown, getTripHeadline } from '../config/tripPolicies';
import { ActiveTab } from './Navbar';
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
  onPostTrip: () => void;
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
}) => {
  const [query, setQuery] = useState('');
  const [heroDirection, setHeroDirection] = useState<TripDirection>('TO_CAMPUS');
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

  // Personalized corridor chips from past bookings, topped up with Manila defaults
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

  const quickActions = [
    {
      label: 'Find a ride',
      hint: 'Browse verified Manila routes to Intramuros',
      Icon: Compass,
      accentCls:
        'bg-gradient-to-br from-[#B5252D] to-[#E2562A] text-[#FDFCF9] shadow-[0_6px_16px_rgba(158,27,34,0.28)]',
      onClick: () => onNavigate('explore'),
    },
    {
      label: user.can_drive ? 'Post a trip' : 'Drive & earn',
      hint: user.can_drive ? 'Share open seats along your drive' : 'Add your vehicle in Profile',
      Icon: Plus,
      accentCls:
        'bg-gradient-to-br from-[#F5B841] to-[#E2792A] text-[#121010] shadow-[0_6px_16px_rgba(245,184,65,0.24)]',
      onClick: onPostTrip,
    },
    {
      label: liveBooking || liveDriven ? 'Live ride' : 'Activity',
      hint:
        liveBooking || liveDriven
          ? 'Driver en route · open live GPS'
          : `${activeBookings.length + activeDrivenTrips.length} active & upcoming`,
      Icon: liveBooking || liveDriven ? Radio : Car,
      accentCls:
        liveBooking || liveDriven
          ? 'bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-[0_6px_16px_rgba(16,185,129,0.24)]'
          : 'bg-gradient-to-br from-[#6E1624] to-[#9E1B22] text-[#FDFCF9]',
      live: Boolean(liveBooking || liveDriven),
      onClick: () => onNavigate('activity'),
    },
    {
      label: 'Wallet',
      hint: `${user.ticket_balance} Cardinal Tickets available`,
      Icon: Wallet,
      accentCls: 'bg-surface-3 text-slate-900 border border-slate-200',
      onClick: () => onNavigate('wallet'),
    },
  ];

  const needsVerification = !user.email_verified || !user.campus_id_verified;

  return (
    <div className="space-y-7">
      {/* Row 1: Full-Width Signature Cardinal-Ember Command Hero */}
      <section className="relative overflow-hidden rounded-[28px] border border-black/10 bg-[#5B1427] p-6 text-[#FDFCF9] shadow-lift dark:border-[#EDE8E0]/[0.11] dark:bg-[#0E0B0B] dark:text-[#EDE8E0] sm:p-8">
        <CrimsonTrails variant="hero" />

        <div className="relative grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
          {/* Left Wing: Greeting, Search Bar, and 1-Click Corridor Glass Chips */}
          <div className="space-y-5 lg:col-span-7">
            <div className="space-y-3">
              <div className="inline-flex rounded-full border border-white/25 bg-black/20 p-1 text-xs font-semibold backdrop-blur-md dark:border-[#EDE8E0]/15">
                <button
                  type="button"
                  onClick={() => setHeroDirection('TO_CAMPUS')}
                  className={`rounded-full px-3.5 py-1 transition ${
                    heroDirection === 'TO_CAMPUS'
                      ? 'bg-[#EDE8E0] text-[#0A0909] shadow-sm'
                      : 'text-[#FDFCF9]/80 hover:text-white'
                  }`}
                >
                  To Mapúa
                </button>
                <button
                  type="button"
                  onClick={() => setHeroDirection('FROM_CAMPUS')}
                  className={`rounded-full px-3.5 py-1 transition ${
                    heroDirection === 'FROM_CAMPUS'
                      ? 'bg-[#EDE8E0] text-[#0A0909] shadow-sm'
                      : 'text-[#FDFCF9]/80 hover:text-white'
                  }`}
                >
                  Going Home
                </button>
              </div>

              <div>
                <h1 className="font-display text-[30px] font-bold leading-[1.04] tracking-[-0.035em] text-[#FDFCF9] dark:text-[#EDE8E0] sm:text-[40px]">
                  {greeting}, {firstName}
                </h1>
                <p className="mt-1.5 text-[14px] text-[#FDFCF9]/85 dark:text-[#B8AFA6]">
                  {heroDirection === 'FROM_CAMPUS'
                    ? 'Leaving Mapúa University Intramuros? Find a carpool heading toward your home corridor.'
                    : 'Heading to Mapúa University Intramuros? Reserve a seat at least 12 hours ahead.'}
                </p>
              </div>
            </div>

            <form onSubmit={handleSearchSubmit} className="relative flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#FDFCF9]/70 dark:text-[#A8A097]" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={
                    heroDirection === 'FROM_CAMPUS'
                      ? 'Where are you heading home to? (e.g. SM North, Taft, Alabang)'
                      : 'Where are you coming from? (e.g. Quezon Ave, Taft)'
                  }
                  aria-label="Search pick-up area or corridor"
                  className="w-full rounded-full border border-white/25 bg-black/25 py-3 pl-11 pr-4 text-sm text-[#FDFCF9] placeholder:text-[#FDFCF9]/70 backdrop-blur-md transition focus:border-[#F5B841] focus:outline-none focus:ring-2 focus:ring-[#F5B841]/30 dark:border-[#EDE8E0]/15 dark:bg-[#191616]/90 dark:text-[#EDE8E0] dark:placeholder:text-[#A8A097]"
                />
              </div>
              <button type="submit" className={`${btn('light')} shrink-0 py-3`}>
                Find
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>

            {/* 1-Click Quick Corridor Glass Chips */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-medium text-[#FDFCF9]/70 dark:text-[#A8A097]">
                Popular corridors:
              </span>
              {corridorShortcuts.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => onSearchCorridor(item.query, heroDirection)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-medium text-[#FDFCF9] backdrop-blur-md transition hover:border-white/40 hover:bg-white/20 dark:border-[#EDE8E0]/12 dark:bg-white/[0.06] dark:text-[#EDE8E0] dark:hover:bg-white/[0.12]"
                >
                  <MapPin className="h-3 w-3 text-[#F5B841]" />
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Right Wing: Integrated Frosted-Glass KPI Tiles + Verification Status */}
          <div className="flex flex-col gap-3 lg:col-span-5">
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onNavigate('wallet')}
                className="group flex flex-col justify-between rounded-2xl border border-white/20 bg-white/12 p-4 text-left backdrop-blur-md transition hover:border-white/35 hover:bg-white/18 dark:border-[#EDE8E0]/12 dark:bg-white/[0.05] dark:hover:bg-white/[0.09]"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[#FDFCF9]/80 dark:text-[#B8AFA6]">
                  <span className="inline-flex items-center gap-1.5">
                    <Ticket className="h-3.5 w-3.5 text-[#F5B841]" />
                    Cardinal Tickets
                  </span>
                  <ChevronRight className="h-3.5 w-3.5 opacity-70 transition group-hover:translate-x-0.5" />
                </div>
                <div className="mt-2 font-display text-3xl font-bold tabular-nums tracking-tight text-[#FDFCF9] dark:text-[#EDE8E0]">
                  {user.ticket_balance}
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('activity')}
                className="group flex flex-col justify-between rounded-2xl border border-white/20 bg-white/12 p-4 text-left backdrop-blur-md transition hover:border-white/35 hover:bg-white/18 dark:border-[#EDE8E0]/12 dark:bg-white/[0.05] dark:hover:bg-white/[0.09]"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[#FDFCF9]/80 dark:text-[#B8AFA6]">
                  <span className="inline-flex items-center gap-1.5">
                    <Car className="h-3.5 w-3.5 text-[#FDE68A]" />
                    Active &amp; Upcoming
                  </span>
                  <ChevronRight className="h-3.5 w-3.5 opacity-70 transition group-hover:translate-x-0.5" />
                </div>
                <div className="mt-2 font-display text-3xl font-bold tabular-nums tracking-tight text-[#FDFCF9] dark:text-[#EDE8E0]">
                  {activeBookings.length + activeDrivenTrips.length}
                </div>
              </button>
            </div>

            {needsVerification && (
              <button
                type="button"
                onClick={() => onNavigate('profile')}
                className="flex items-center justify-between gap-3 rounded-2xl border border-[#F5B841]/35 bg-black/20 px-4 py-3 text-left backdrop-blur-md transition hover:bg-black/30 dark:border-[#F5B841]/25 dark:bg-white/[0.04]"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-[#F5B841]" />
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-[#FDFCF9] dark:text-[#EDE8E0]">
                      Complete your Mapúa verification
                    </div>
                    <div className="truncate text-[11px] text-[#FDFCF9]/75 dark:text-[#A8A097]">
                      {!user.email_verified
                        ? 'Finish 6-digit email verification in Profile'
                        : 'Verify your Mapúa ID or Driver License for trusted badges'}
                    </div>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#FDFCF9]/75" />
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Row 2: Matched-Height Desktop Bento (Quick Actions + Signature Gradient Spotlight) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
        {/* Left: 2x2 Quick Actions */}
        <section aria-labelledby="home-actions-heading" className="flex flex-col space-y-3 lg:col-span-7">
          <h2
            id="home-actions-heading"
            className="font-display text-base font-bold tracking-[-0.02em] text-slate-900"
          >
            Quick actions
          </h2>
          <div className="grid flex-1 grid-cols-2 gap-3.5">
            {quickActions.map(({ label, hint, Icon, accentCls, live, onClick }) => (
              <button
                key={label}
                type="button"
                onClick={onClick}
                className={`${cardCls} group relative flex flex-col justify-between gap-4 overflow-hidden p-5 text-left transition duration-200 hover:border-[#9E1B22]/35 hover:shadow-lift active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9E1B22]`}
              >
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#9E1B22]/[0.04] via-transparent to-[#F5B841]/[0.06] opacity-0 transition-opacity duration-200 group-hover:opacity-100 dark:from-[#9E1B22]/[0.14] dark:to-[#F5B841]/[0.05]"
                />
                <div className="relative flex items-center justify-between">
                  <span className={`relative flex h-11 w-11 items-center justify-center rounded-2xl ${accentCls}`}>
                    <Icon className="h-5 w-5" strokeWidth={2} />
                    {live && (
                      <span className="live-dot absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400" />
                    )}
                  </span>
                  <ChevronRight className="h-4 w-4 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-accent" />
                </div>
                <div className="relative min-w-0">
                  <div className="truncate font-display text-[15px] font-bold text-slate-900 group-hover:text-accent">
                    {label}
                  </div>
                  <div className="mt-0.5 line-clamp-1 text-xs text-slate-500">{hint}</div>
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* Right: Signature Cardinal-Ember Active / Next Ride Spotlight (No Harsh Black Box) */}
        <section className="flex flex-col space-y-3 lg:col-span-5">
          <h2 className="font-display text-base font-bold tracking-[-0.02em] text-slate-900">
            {nextBooking || nextDriven ? 'Your next trip' : 'Get started'}
          </h2>

          {nextBooking ? (
            <div className="relative flex flex-1 flex-col justify-between overflow-hidden rounded-[24px] border border-black/10 bg-[#581224] p-6 text-[#FDFCF9] shadow-lift dark:border-[#9E1B22]/35 dark:bg-[#130C0D] dark:text-[#EDE8E0]">
              <CrimsonTrails variant="spotlight" />

              <div className="relative space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-3 py-1 text-[11px] font-semibold text-[#FDFCF9] backdrop-blur-md">
                    {nextBooking.trip_status === 'IN_PROGRESS' && (
                      <span className="live-dot h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    )}
                    {nextBooking.trip_status === 'IN_PROGRESS' ? 'Live now' : 'Reserved seat'}
                  </span>
                  <TicketBadge color={nextBooking.ticket_color} />
                </div>

                <div>
                  <h3 className="font-display text-xl font-bold leading-snug tracking-[-0.025em] text-[#FDFCF9] dark:text-[#EDE8E0]">
                    {nextBooking.trip_direction === 'FROM_CAMPUS'
                      ? `Mapúa Intramuros → ${nextBooking.pickup_label}`
                      : `${nextBooking.pickup_label} → Mapúa Intramuros`}
                  </h3>
                  <p className="mt-1.5 text-xs text-[#FDFCF9]/80 dark:text-[#B8AFA6]">
                    Driver {nextBooking.driver_name}
                    {nextBooking.vehicle_plate_number ? (
                      <>
                        {' · '}
                        <span className="rounded bg-white/15 px-1.5 py-0.5 font-mono text-[11px] text-[#FDFCF9]">
                          {nextBooking.vehicle_plate_number}
                        </span>
                      </>
                    ) : null}
                  </p>
                  {(() => {
                    const dep = formatDepartureCountdown(nextBooking.departure_time, nextBooking.trip_status);
                    return (
                      <div className="mt-2.5 inline-flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-display text-sm font-bold tabular-nums text-[#FDFCF9]">
                          {dep.timeLabel}
                        </span>
                        <span className="text-[#FDFCF9]/80">· {dep.dateLabel}</span>
                        {dep.countdownLabel && (
                          <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#FDE68A]">
                            {dep.countdownLabel}
                          </span>
                        )}
                      </div>
                    );
                  })()}
                </div>
              </div>

              <div className="relative mt-6 flex flex-wrap items-center justify-between gap-2.5 border-t border-white/15 pt-4">
                {nextBooking.completion_pin ? (
                  <div className="inline-flex items-center gap-2 rounded-full border border-[#F5B841]/45 bg-black/25 px-3 py-1.5 text-xs backdrop-blur-md">
                    <KeyRound className="h-3.5 w-3.5 text-[#F5B841]" />
                    <span className="text-[#FDFCF9]/75">PIN</span>
                    <span className="font-mono font-bold tracking-[0.2em] text-[#FDE68A]">
                      {nextBooking.completion_pin}
                    </span>
                  </div>
                ) : (
                  <span className="text-xs text-[#FDFCF9]/80">Ready for pick-up</span>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenChat(nextBooking.trip_id)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/12 px-3 py-2 text-xs font-semibold text-[#FDFCF9] backdrop-blur-md transition hover:bg-white/20"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    Chat
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenTripWorkspace(nextBooking.trip_id)}
                    className={btn('light', 'sm')}
                  >
                    <MapPin className="h-3.5 w-3.5 text-[#9E1B22]" />
                    {nextBooking.trip_status === 'IN_PROGRESS' ? 'Track live' : 'View route'}
                  </button>
                </div>
              </div>
            </div>
          ) : nextDriven ? (
            <div className="relative flex flex-1 flex-col justify-between overflow-hidden rounded-[24px] border border-black/10 bg-[#581224] p-6 text-[#FDFCF9] shadow-lift dark:border-[#9E1B22]/35 dark:bg-[#130C0D] dark:text-[#EDE8E0]">
              <CrimsonTrails variant="spotlight" />

              <div className="relative space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-3 py-1 text-[11px] font-semibold text-[#FDFCF9] backdrop-blur-md">
                    {nextDriven.status === 'IN_PROGRESS' && (
                      <span className="live-dot h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    )}
                    {nextDriven.status === 'IN_PROGRESS' ? 'Live now' : 'Scheduled'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {nextDriven.trip_direction === 'FROM_CAMPUS' && (
                      <span className="rounded-full border border-sky-300/40 bg-sky-400/20 px-2.5 py-0.5 text-[11px] font-semibold text-sky-100">
                        Going Home
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#F5B841]/40 bg-[#F5B841]/20 px-2.5 py-0.5 text-[11px] font-semibold text-[#FEF3C7]">
                      Driving
                    </span>
                  </div>
                </div>

                <div>
                  <h3 className="font-display text-xl font-bold leading-snug tracking-[-0.025em] text-[#FDFCF9] dark:text-[#EDE8E0]">
                    {nextDriven.trip_direction === 'FROM_CAMPUS'
                      ? `Mapúa Intramuros → ${nextDriven.destination_name}`
                      : `${nextDriven.origin_name} → Mapúa Intramuros`}
                  </h3>
                  {(() => {
                    const dep = formatDepartureCountdown(nextDriven.departure_time, nextDriven.status);
                    return (
                      <div className="mt-2 inline-flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-display text-sm font-bold tabular-nums text-[#FDFCF9]">
                          {dep.timeLabel}
                        </span>
                        <span className="text-[#FDFCF9]/80">· {dep.dateLabel}</span>
                        {dep.countdownLabel && (
                          <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#FDE68A]">
                            {dep.countdownLabel}
                          </span>
                        )}
                      </div>
                    );
                  })()}
                </div>

                {/* Seat fill dots */}
                <div className="flex items-center gap-2.5">
                  <div className="flex items-center gap-1.5" aria-hidden>
                    {Array.from({ length: nextDriven.total_seats }).map((_, i) => {
                      const filled = i < nextDriven.total_seats - nextDriven.available_seats;
                      return (
                        <span
                          key={i}
                          className={`h-2.5 w-2.5 rounded-full ${
                            filled ? 'bg-[#F5B841]' : 'border border-white/45 bg-transparent'
                          }`}
                        />
                      );
                    })}
                  </div>
                  <span className="text-xs font-medium tabular-nums text-[#FDFCF9]/85">
                    {nextDriven.total_seats - nextDriven.available_seats} of {nextDriven.total_seats} seats booked
                  </span>
                </div>
              </div>

              <div className="relative mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-white/15 pt-4">
                <button
                  type="button"
                  onClick={() => onOpenChat(nextDriven.id)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/12 px-3 py-2 text-xs font-semibold text-[#FDFCF9] backdrop-blur-md transition hover:bg-white/20"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  Trip chat
                </button>
                <button
                  type="button"
                  onClick={() => onOpenTripWorkspace(nextDriven.id)}
                  className={btn('light', 'sm')}
                >
                  <MapPin className="h-3.5 w-3.5 text-[#9E1B22]" />
                  Open live workspace
                </button>
              </div>
            </div>
          ) : (
            <div className="relative flex flex-1 flex-col justify-between overflow-hidden rounded-[24px] border border-black/10 bg-[#581224] p-6 text-[#FDFCF9] shadow-lift dark:border-[#9E1B22]/35 dark:bg-[#130C0D] dark:text-[#EDE8E0]">
              <CrimsonTrails variant="spotlight" />
              <div className="relative space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-lg font-bold tracking-[-0.02em] text-[#FDFCF9]">
                    No upcoming ride yet
                  </h3>
                  <span className="rounded-full border border-white/25 bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold">
                    12h rule
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-[#FDFCF9]/85 dark:text-[#B8AFA6]">
                  Reserve a seat along any Manila corridor to Mapúa Intramuros, or switch to Driver mode to share empty seats and collect tickets.
                </p>
              </div>
              <div className="relative mt-5 flex flex-wrap gap-2 border-t border-white/15 pt-4">
                <button type="button" onClick={() => onNavigate('explore')} className={btn('light', 'sm')}>
                  Browse rides
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('about')}
                  className="inline-flex items-center justify-center rounded-full border border-white/25 bg-white/10 px-3.5 py-2 text-[13px] font-semibold text-[#FDFCF9] backdrop-blur-md transition hover:bg-white/20"
                >
                  How it works
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Row 3: Leaving Soon for Mapúa Intramuros */}
      <section aria-labelledby="home-upcoming-heading" className="space-y-3.5">
        <div className="flex items-center justify-between gap-3">
          <h2
            id="home-upcoming-heading"
            className="font-display text-lg font-bold tracking-[-0.025em] text-slate-900"
          >
            Leaving soon for Mapúa Intramuros
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('explore')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-accent transition hover:underline"
          >
            See all rides
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Skeleton className="h-44 rounded-[20px]" />
            <Skeleton className="h-44 rounded-[20px]" />
            <Skeleton className="h-44 rounded-[20px]" />
          </div>
        ) : upcomingOpenTrips.length === 0 ? (
          <div className={`${cardCls} flex flex-wrap items-center justify-between gap-4 p-5`}>
            <p className="text-sm text-slate-500">
              No scheduled rides to Intramuros right now. Post the first corridor!
            </p>
            <button type="button" onClick={onPostTrip} className={btn('primary', 'sm')}>
              <Plus className="h-4 w-4" />
              Post a trip
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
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
                  className={`${cardCls} group relative flex cursor-pointer flex-col justify-between gap-4 overflow-hidden p-5 transition duration-200 hover:border-[#9E1B22]/35 hover:shadow-lift`}
                >
                  <div
                    aria-hidden
                    className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#F5B841]/[0.08] via-transparent to-[#9E1B22]/[0.05] dark:from-[#9E1B22]/[0.14] dark:via-transparent dark:to-[#F5B841]/[0.04]"
                  />

                  <div className="relative space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <StatusPill status={trip.status} />
                        {headline.isGoingHome && <Pill tone="sky">Going Home</Pill>}
                      </div>
                      <TicketBadge color={tier.color} />
                    </div>
                    <div>
                      <h3 className="truncate font-display text-base font-bold tracking-[-0.02em] text-slate-900 group-hover:text-accent">
                        {headline.primary}
                      </h3>
                      <p className="text-[11px] text-slate-500">{headline.secondary}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <span className="inline-flex items-center gap-1.5 font-display text-sm font-bold tabular-nums text-slate-900">
                        <CalendarClock className="h-3.5 w-3.5 text-accent" />
                        {dep.timeLabel}
                      </span>
                      <span className="text-xs text-slate-500">{dep.dateLabel}</span>
                      {dep.countdownLabel && (
                        <Pill tone={dep.tone}>{dep.countdownLabel}</Pill>
                      )}
                    </div>
                  </div>

                  <div className="relative flex items-center justify-between border-t border-slate-200/80 pt-3 text-xs">
                    <span className="inline-flex items-center gap-1.5 truncate font-semibold text-slate-900">
                      <span className="truncate">{trip.driver_name}</span>
                      {trip.driver_verified && (
                        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      )}
                      {trip.driver_avg_rating != null && (
                        <span className="inline-flex items-center gap-0.5 text-amber-700 dark:text-amber-300">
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
                              i < seatsTaken ? 'bg-[#9E1B22]' : 'border border-slate-400 bg-transparent'
                            }`}
                          />
                        ))}
                      </span>
                      <span className="tabular-nums font-semibold text-slate-600">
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
    </div>
  );
};
