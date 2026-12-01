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
  const heroDirection: TripDirection = 'TO_CAMPUS';
  const [goingHomeNote, setGoingHomeNote] = useState(false);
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

  const quickActions = [
    {
      label: 'Find Rides',
      hint: 'Browse Manila routes to Intramuros',
      Icon: Compass,
      accentCls:
        'bg-gradient-to-br from-[#D42F2F] via-[#B91C1C] to-[#E2562A] text-white shadow-[0_6px_14px_rgba(185,28,28,0.28)]',
      onClick: () => onNavigate('explore'),
    },
    {
      label: user.can_drive ? 'Post Trip' : 'Drive',
      hint: user.can_drive ? 'Share open seats on your commute' : 'Add your vehicle in Profile',
      Icon: Plus,
      accentCls:
        'bg-gradient-to-br from-[#FBBF24] via-[#F59E0B] to-[#D97706] text-[#1D1D1F] shadow-[0_6px_14px_rgba(245,158,11,0.26)]',
      onClick: onPostTrip,
    },
    {
      label: liveBooking || liveDriven ? 'Live Ride' : 'Activity',
      hint:
        liveBooking || liveDriven
          ? 'Follow your live route and arrival time'
          : `${activeBookings.length + activeDrivenTrips.length} active or upcoming`,
      Icon: liveBooking || liveDriven ? Radio : Car,
      accentCls:
        liveBooking || liveDriven
          ? 'bg-gradient-to-br from-[#34C759] to-[#0D9488] text-white shadow-[0_6px_14px_rgba(16,185,129,0.28)]'
          : 'bg-gradient-to-br from-[#7F1D1D] via-[#B91C1C] to-[#991B1B] text-white shadow-[0_6px_14px_rgba(153,27,27,0.24)]',
      live: Boolean(liveBooking || liveDriven),
      onClick: () => onNavigate('activity'),
    },
    {
      label: 'Wallet',
      hint: `${user.ticket_balance} tickets available`,
      Icon: Wallet,
      accentCls:
        'bg-gradient-to-br from-[#3A3A3C] to-[#1C1C1E] text-[#FFD60A] shadow-[0_6px_14px_rgba(0,0,0,0.22)]',
      onClick: () => onNavigate('wallet'),
    },
  ];

  const needsVerification = !user.email_verified || !user.campus_id_verified;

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
                  Reserve a ride to Mapúa Intramuros at least 12 hours ahead.
                </p>
              </div>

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
            </div>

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
                  className="min-h-[44px] w-full rounded-full border-[1.5px] border-white/20 bg-white/95 py-2.5 pl-10 pr-4 text-[15px] text-[#1D1D1F] placeholder:text-[#5C5C61] shadow-sm transition duration-150 focus:border-[#FFD60A] focus:bg-white focus:outline-none focus:ring-[3px] focus:ring-[#FFD60A]/30 dark:border-white/15 dark:bg-[#1C1C1E]/95 dark:text-[#F5F5F7] dark:placeholder:text-[#AEAEB2] dark:focus:bg-[#1C1C1E]"
                />
              </div>
              <button
                type="submit"
                className={`${btn('light')} shrink-0 shadow-[0_6px_18px_rgba(0,0,0,0.22)]`}
              >
                Find
                <ArrowRight className="h-4 w-4 text-[#B91C1C]" />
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
          </div>
        </div>
      </section>

      {/* Row 2: Quick Actions First (Top Priority) + Next Trip */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
        <section aria-labelledby="home-actions-heading" className="flex flex-col space-y-3 lg:col-span-7">
          <h2 id="home-actions-heading" className="hig-headline text-hig-label">
            Quick Actions
          </h2>
          <div className="grid flex-1 grid-cols-4 gap-2 sm:grid-cols-2 sm:gap-3">
            {quickActions.map(({ label, hint, Icon, accentCls, live, onClick }) => (
              <button
                key={label}
                type="button"
                onClick={onClick}
                className={`${cardCls} hig-card-interactive group flex min-h-[88px] cursor-pointer flex-col items-center justify-center gap-2 rounded-[16px] px-2 py-3 text-center active:scale-[0.97] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--hig-accent-ring)] sm:items-stretch sm:justify-between sm:gap-3.5 sm:p-4 sm:text-left`}
              >
                <div className="flex items-center justify-center sm:justify-between">
                  <span className={`relative flex h-11 w-11 items-center justify-center rounded-[12px] ${accentCls}`}>
                    <Icon className="h-5 w-5" strokeWidth={2.1} />
                    {live && (
                      <span className="live-dot absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-hig-elevated" />
                    )}
                  </span>
                  <ChevronRight className="hidden h-4 w-4 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-hig-accent sm:block" />
                </div>
                <div className="min-w-0">
                  <div className="truncate text-[12px] font-semibold text-hig-label sm:text-[15px]">
                    {label}
                  </div>
                  <div className="mt-0.5 hidden line-clamp-1 text-[13px] text-slate-500 sm:block">{hint}</div>
                </div>
              </button>
            ))}
          </div>

          {/* Account Summary (Tickets, Upcoming & Verification) below Quick Actions */}
          <div className="space-y-3 pt-1">
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onNavigate('wallet')}
                className={`${cardCls} hig-card-interactive group relative flex min-h-[86px] cursor-pointer flex-col justify-between overflow-hidden rounded-[18px] p-4 text-left active:scale-[0.98]`}
              >
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#F59E0B]/[0.07] via-transparent to-transparent dark:from-[#FFD60A]/[0.08]"
                />
                <div className="relative flex items-center justify-between gap-2 text-[13px] font-medium text-slate-500">
                  <span className="inline-flex items-center gap-1.5">
                    <Ticket className="h-4 w-4 text-hig-gold" />
                    Tickets
                  </span>
                  <ChevronRight className="h-4 w-4 text-slate-400 transition group-hover:translate-x-0.5" />
                </div>
                <div className="relative font-display text-[26px] font-bold tabular-nums leading-none tracking-[-0.025em] text-hig-label">
                  {user.ticket_balance}
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('activity')}
                className={`${cardCls} hig-card-interactive group relative flex min-h-[86px] cursor-pointer flex-col justify-between overflow-hidden rounded-[18px] p-4 text-left active:scale-[0.98]`}
              >
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#B91C1C]/[0.07] via-transparent to-transparent dark:from-[#E5484D]/[0.10]"
                />
                <div className="relative flex items-center justify-between gap-2 text-[13px] font-medium text-slate-500">
                  <span className="inline-flex items-center gap-1.5">
                    <Car className="h-4 w-4 text-hig-accent" />
                    Upcoming
                  </span>
                  <ChevronRight className="h-4 w-4 text-slate-400 transition group-hover:translate-x-0.5" />
                </div>
                <div className="relative font-display text-[26px] font-bold tabular-nums leading-none tracking-[-0.025em] text-hig-label">
                  {activeBookings.length + activeDrivenTrips.length}
                </div>
              </button>
            </div>

            {needsVerification && (
              <button
                type="button"
                onClick={() => onNavigate('profile')}
                className={`${cardCls} flex w-full cursor-pointer items-center justify-between gap-3 rounded-[16px] px-4 py-3 text-left transition hover:bg-surface-2/60 active:scale-[0.99]`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-gradient-to-br from-[#FBBF24] to-[#D97706] text-[#1D1D1F] shadow-sm">
                    <ShieldCheck className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-[14px] font-semibold text-hig-label">
                      Verify Your Mapúa Account
                    </div>
                    <div className="truncate text-[13px] text-slate-500">
                      {!user.email_verified
                        ? 'Confirm your Mapúa email in Profile.'
                        : "Add your Campus ID or Driver's License for verified badges."}
                    </div>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
              </button>
            )}
          </div>
        </section>

        <section className="flex flex-col space-y-3 lg:col-span-5">
          <h2 className="hig-headline text-hig-label">
            {nextBooking || nextDriven ? 'Next Trip' : 'Get Started'}
          </h2>

          {nextBooking ? (
            <div className={`${cardCls} relative flex flex-1 flex-col justify-between overflow-hidden rounded-[22px] border-[#B91C1C]/20 bg-gradient-to-br from-hig-elevated via-hig-elevated to-[#B91C1C]/[0.07] p-5 dark:border-[#E5484D]/25 dark:to-[#B91C1C]/[0.18]`}>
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
          ) : nextDriven ? (
            <div className={`${cardCls} relative flex flex-1 flex-col justify-between overflow-hidden rounded-[22px] border-[#B91C1C]/20 bg-gradient-to-br from-hig-elevated via-hig-elevated to-[#B91C1C]/[0.07] p-5 dark:border-[#E5484D]/25 dark:to-[#B91C1C]/[0.18]`}>
              <div className="space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <StatusPill status={nextDriven.status} />
                  <Pill tone="amber">Driving</Pill>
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

                <div className="flex items-center gap-2.5">
                  <div className="flex items-center gap-1.5" aria-hidden>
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
                  <span className="text-[13px] font-medium tabular-nums text-slate-500">
                    {nextDriven.total_seats - nextDriven.available_seats} of {nextDriven.total_seats} seats reserved
                  </span>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--hig-separator)] pt-4">
                <button
                  type="button"
                  onClick={() => onOpenChat(nextDriven.id)}
                  className={btn('secondary', 'sm')}
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  Messages
                </button>
                <button
                  type="button"
                  onClick={() => onOpenTripWorkspace(nextDriven.id)}
                  className={btn('primary', 'sm')}
                >
                  <MapPin className="h-3.5 w-3.5" />
                  Open Live View
                </button>
              </div>
            </div>
          ) : (
            <div className={`${cardCls} relative flex flex-1 flex-col justify-between overflow-hidden rounded-[22px] border-[#B91C1C]/20 bg-gradient-to-br from-hig-elevated via-hig-elevated to-[#B91C1C]/[0.07] p-5 dark:border-[#E5484D]/25 dark:to-[#B91C1C]/[0.18]`}>
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="hig-headline text-hig-label">No Upcoming Rides</h3>
                  <Pill tone="cardinal">12h Window</Pill>
                </div>
                <p className="text-[14px] leading-relaxed text-slate-500">
                  Reserve a seat on a route to Mapúa Intramuros, or switch to Driver mode to share open seats.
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

      {/* Row 3: Leaving Soon */}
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
              No rides scheduled right now. Post the first route to Intramuros.
            </p>
            <button type="button" onClick={onPostTrip} className={btn('primary', 'sm')}>
              <Plus className="h-4 w-4" />
              Post a Trip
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
                    className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#F59E0B]/[0.05] via-transparent to-[#B91C1C]/[0.04] dark:from-[#B91C1C]/[0.12] dark:via-transparent dark:to-[#FFD60A]/[0.04]"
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
    </div>
  );
};
