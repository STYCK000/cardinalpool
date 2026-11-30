import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  Car,
  ChevronRight,
  Compass,
  KeyRound,
  MapPin,
  Plus,
  Radio,
  Search,
  ShieldCheck,
  Star,
  Ticket,
  Wallet,
} from 'lucide-react';
import { Trip, TripBookingItem, UserProfile } from '../types';
import { getTicketTierByColor } from '../config/ticketTiers';
import { ActiveTab } from './Navbar';
import { TicketBadge } from './TicketBadge';
import { CrimsonTrails, Pill, Skeleton, StatusPill, btn, cardCls } from './ui';

interface HomeViewProps {
  user: UserProfile;
  trips: Trip[];
  myDrivenTrips: Trip[];
  myBookings: TripBookingItem[];
  loading: boolean;
  onSearchCorridor: (query: string) => void;
  onNavigate: (tab: ActiveTab) => void;
  onOpenTripWorkspace: (tripId: string) => void;
  onPostTrip: () => void;
}

const DEFAULT_CORRIDORS = [
  { label: 'SM City North EDSA', subtitle: 'Quezon Ave · España Blvd → Mapúa Intramuros', query: 'SM' },
  { label: 'Welcome Rotonda', subtitle: 'España Blvd · UST → Mapúa Intramuros', query: 'Welcome Rotonda' },
  { label: 'Ayala / Taft Ave', subtitle: 'Makati · Gil Puyat · Vito Cruz → Mapúa Intramuros', query: 'Taft' },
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
  onPostTrip,
}) => {
  const [query, setQuery] = useState('');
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

  // Build personalized corridor shortcuts from user's past stops, topped up with Manila defaults
  const corridorShortcuts = useMemo(() => {
    const seen = new Set<string>();
    const items: Array<{ label: string; subtitle: string; query: string }> = [];

    for (const b of myBookings) {
      if (b.pickup_label && !seen.has(b.pickup_label.toLowerCase())) {
        seen.add(b.pickup_label.toLowerCase());
        items.push({
          label: b.pickup_label,
          subtitle: b.pickup_address || 'Recent pick-up stop',
          query: b.pickup_label,
        });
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
    onSearchCorridor(query.trim());
  };

  const quickActions = [
    {
      label: 'Find a ride',
      hint: 'Browse routes',
      Icon: Compass,
      accentCls: 'bg-[#D62818]/15 text-accent',
      onClick: () => onNavigate('explore'),
    },
    {
      label: user.can_drive ? 'Post a trip' : 'Drive & earn',
      hint: user.can_drive ? 'Share seats' : 'Add vehicle',
      Icon: Plus,
      accentCls: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
      onClick: onPostTrip,
    },
    {
      label: liveBooking || liveDriven ? 'Live ride' : 'Activity',
      hint:
        liveBooking || liveDriven
          ? 'Driver en route'
          : `${activeBookings.length + activeDrivenTrips.length} upcoming`,
      Icon: liveBooking || liveDriven ? Radio : Car,
      accentCls:
        liveBooking || liveDriven
          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
          : 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
      live: Boolean(liveBooking || liveDriven),
      onClick: () => onNavigate('activity'),
    },
    {
      label: 'Wallet',
      hint: `${user.ticket_balance} tickets`,
      Icon: Wallet,
      accentCls: 'bg-surface-3 text-slate-900',
      onClick: () => onNavigate('wallet'),
    },
  ];

  return (
    <div className="space-y-8">
      {/* Top 12-Column Dashboard Stage (Desktop Split / Mobile Stack) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left Column: Greeting, Uber-style Commute Search, Quick Actions, Corridors */}
        <div className="space-y-6 lg:col-span-7">
          {/* Editorial Greeting + Commute Search Bar */}
          <section className="relative overflow-hidden rounded-[26px] border border-black/10 bg-[#5B1427] p-6 text-[#FDFCF9] shadow-lift dark:border-[#EDE8E0]/[0.11] dark:bg-[#0A0909] dark:text-[#EDE8E0] sm:p-8">
            <CrimsonTrails variant="hero" />

            <div className="relative space-y-5">
              <div>
                <h1 className="font-display text-[30px] font-bold leading-[1.04] tracking-[-0.035em] text-[#FDFCF9] dark:text-[#EDE8E0] sm:text-[38px]">
                  {greeting}, {firstName}
                </h1>
                <p className="mt-1.5 text-[14px] text-[#FDFCF9]/85 dark:text-[#A8A097]">
                  Heading to Mapúa University Intramuros? Reserve a seat at least 12 hours ahead.
                </p>
              </div>

              {/* Uber-inspired "Where are you coming from?" pill search */}
              <form onSubmit={handleSearchSubmit} className="relative flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A8A097]" />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Where are you coming from? (e.g. Quezon Ave, Taft)"
                    aria-label="Search pick-up area or corridor to Mapúa Intramuros"
                    className="w-full rounded-full border border-white/20 bg-black/35 py-3 pl-11 pr-4 text-sm text-[#FDFCF9] placeholder:text-[#FDFCF9]/65 backdrop-blur-md transition focus:border-[#F5B841] focus:outline-none focus:ring-2 focus:ring-[#F5B841]/30 dark:border-[#EDE8E0]/15 dark:bg-[#191616] dark:text-[#EDE8E0] dark:placeholder:text-[#A8A097]"
                  />
                </div>
                <button type="submit" className={`${btn('light')} shrink-0 py-3`}>
                  Find
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>
            </div>
          </section>

          {/* Grab / Uber Quick Action Tiles */}
          <section aria-labelledby="home-actions-heading" className="space-y-3">
            <h2
              id="home-actions-heading"
              className="font-display text-base font-bold tracking-[-0.02em] text-slate-900"
            >
              Quick actions
            </h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {quickActions.map(({ label, hint, Icon, accentCls, live, onClick }) => (
                <button
                  key={label}
                  type="button"
                  onClick={onClick}
                  className={`${cardCls} group flex flex-col items-start gap-3 p-4 text-left transition duration-150 hover:border-slate-300 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D62818]`}
                >
                  <span className={`relative flex h-10 w-10 items-center justify-center rounded-2xl ${accentCls}`}>
                    <Icon className="h-5 w-5" strokeWidth={2} />
                    {live && (
                      <span className="live-dot absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold text-slate-900 group-hover:text-accent">
                      {label}
                    </div>
                    <div className="truncate text-[11px] text-slate-500">{hint}</div>
                  </div>
                </button>
              ))}
            </div>
          </section>

          {/* Uber-style Quick Corridor Shortcuts */}
          <section aria-labelledby="home-corridors-heading" className="space-y-3">
            <h2
              id="home-corridors-heading"
              className="font-display text-base font-bold tracking-[-0.02em] text-slate-900"
            >
              Quick corridors to Intramuros
            </h2>
            <div className={`${cardCls} divide-y divide-slate-200/80 overflow-hidden`}>
              {corridorShortcuts.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => onSearchCorridor(item.query)}
                  className="flex w-full items-center gap-3.5 px-4 py-3.5 text-left transition hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#D62818]"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-surface-2 text-accent">
                    <MapPin className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-slate-900">{item.label}</div>
                    <div className="truncate text-xs text-slate-500">{item.subtitle}</div>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                </button>
              ))}
            </div>
          </section>
        </div>

        {/* Right Column: Grab-style Wallet Balance Strip + Active / Next Ride Spotlight */}
        <div className="space-y-5 lg:col-span-5">
          {/* Grab-inspired 2-Part Balance & Activity Strip */}
          <div className={`${cardCls} grid grid-cols-2 divide-x divide-slate-200/80 overflow-hidden`}>
            <button
              type="button"
              onClick={() => onNavigate('wallet')}
              className="flex items-center justify-between gap-2 p-4 text-left transition hover:bg-surface-2"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                  <Ticket className="h-3.5 w-3.5 text-gold-400" />
                  Cardinal Tickets
                </div>
                <div className="mt-1 font-display text-2xl font-bold tabular-nums tracking-tight text-slate-900">
                  {user.ticket_balance}
                </div>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('activity')}
              className="flex items-center justify-between gap-2 p-4 text-left transition hover:bg-surface-2"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                  <Car className="h-3.5 w-3.5 text-accent" />
                  Active &amp; Upcoming
                </div>
                <div className="mt-1 font-display text-2xl font-bold tabular-nums tracking-tight text-slate-900">
                  {activeBookings.length + activeDrivenTrips.length}
                </div>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
            </button>
          </div>

          {/* Live / Next Ride Spotlight Card */}
          {nextBooking ? (
            <section className="rounded-[22px] border border-[#D62818]/40 bg-[#0A0909] p-5 text-[#EDE8E0] shadow-card">
              <div className="flex items-center justify-between gap-2">
                <StatusPill status={nextBooking.trip_status === 'IN_PROGRESS' ? 'IN_PROGRESS' : nextBooking.status} />
                <TicketBadge color={nextBooking.ticket_color} />
              </div>

              <h2 className="mt-3 font-display text-lg font-bold tracking-[-0.02em] text-[#EDE8E0]">
                {nextBooking.pickup_label} → Mapúa Intramuros
              </h2>
              <p className="mt-1 text-xs text-[#A8A097]">
                Driver {nextBooking.driver_name}
                {nextBooking.vehicle_plate_number ? (
                  <>
                    {' · '}
                    <span className="font-mono text-[#EDE8E0]">{nextBooking.vehicle_plate_number}</span>
                  </>
                ) : null}
              </p>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3.5">
                {nextBooking.completion_pin ? (
                  <div className="inline-flex items-center gap-2 rounded-full border border-[#F5B841]/35 bg-[#F5B841]/10 px-3 py-1 text-xs">
                    <KeyRound className="h-3.5 w-3.5 text-[#F5B841]" />
                    <span className="text-[#A8A097]">PIN</span>
                    <span className="font-mono font-bold tracking-[0.2em] text-[#F5B841]">
                      {nextBooking.completion_pin}
                    </span>
                  </div>
                ) : (
                  <span className="text-xs text-[#A8A097]">Reserved seat</span>
                )}

                <button
                  type="button"
                  onClick={() => onOpenTripWorkspace(nextBooking.trip_id)}
                  className={btn('primary', 'sm')}
                >
                  <MapPin className="h-3.5 w-3.5" />
                  {nextBooking.trip_status === 'IN_PROGRESS' ? 'Track live' : 'View route'}
                </button>
              </div>
            </section>
          ) : nextDriven ? (
            <section className="rounded-[22px] border border-[#D62818]/40 bg-[#0A0909] p-5 text-[#EDE8E0] shadow-card">
              <div className="flex items-center justify-between gap-2">
                <StatusPill status={nextDriven.status} />
                <Pill tone="amber">Driving</Pill>
              </div>
              <h2 className="mt-3 font-display text-lg font-bold tracking-[-0.02em] text-[#EDE8E0]">
                {nextDriven.origin_name} → Mapúa Intramuros
              </h2>
              <p className="mt-1 text-xs tabular-nums text-[#A8A097]">
                {nextDriven.total_seats - nextDriven.available_seats} of {nextDriven.total_seats} seats booked ·{' '}
                {new Date(nextDriven.departure_time).toLocaleString(undefined, {
                  weekday: 'short',
                  month: 'short',
                  day: 'numeric',
                  hour: 'numeric',
                  minute: '2-digit',
                })}
              </p>
              <div className="mt-4 flex justify-end border-t border-white/10 pt-3.5">
                <button
                  type="button"
                  onClick={() => onOpenTripWorkspace(nextDriven.id)}
                  className={btn('primary', 'sm')}
                >
                  <MapPin className="h-3.5 w-3.5" />
                  Open live workspace
                </button>
              </div>
            </section>
          ) : (
            <section className={`${cardCls} space-y-3 p-5`}>
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold tracking-[-0.02em] text-slate-900">
                  No upcoming ride yet
                </h2>
                <Pill>12h rule</Pill>
              </div>
              <p className="text-xs leading-relaxed text-slate-500">
                Reserve a seat along any Manila corridor to Mapúa Intramuros, or switch to Driver mode to share empty seats and collect tickets.
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <button type="button" onClick={() => onNavigate('explore')} className={btn('primary', 'sm')}>
                  Browse rides
                </button>
                <button type="button" onClick={() => onNavigate('about')} className={btn('secondary', 'sm')}>
                  How it works
                </button>
              </div>
            </section>
          )}

          {/* Account verification prompt if email/ID still unverified */}
          {(!user.email_verified || !user.campus_id_verified) && (
            <button
              type="button"
              onClick={() => onNavigate('profile')}
              className={`${cardCls} flex w-full items-center justify-between gap-3 p-4 text-left transition hover:border-slate-300`}
            >
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300">
                  <ShieldCheck className="h-4 w-4" />
                </span>
                <div>
                  <div className="text-xs font-bold text-slate-900">Complete your Mapúa verification</div>
                  <div className="text-[11px] text-slate-500">
                    {!user.email_verified
                      ? 'Finish 6-digit email verification in Profile'
                      : 'Verify your Mapúa ID or Driver License for trusted badges'}
                  </div>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
            </button>
          )}
        </div>
      </div>

      {/* Bottom Discovery Strip: Leaving Soon for Mapúa Intramuros */}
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
            <Skeleton className="h-40 rounded-[20px]" />
            <Skeleton className="h-40 rounded-[20px]" />
            <Skeleton className="h-40 rounded-[20px]" />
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
              const dep = new Date(trip.departure_time);
              const tier = getTicketTierByColor(trip.ticket_color);
              return (
                <article
                  key={trip.id}
                  onClick={() => onSearchCorridor(trip.origin_name)}
                  className={`${cardCls} flex cursor-pointer flex-col justify-between gap-4 p-4 transition duration-150 hover:border-slate-300`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <StatusPill status={trip.status} />
                      <TicketBadge color={tier.color} />
                    </div>
                    <h3 className="truncate font-display text-base font-bold tracking-[-0.02em] text-slate-900">
                      {trip.origin_name}
                    </h3>
                    <div className="flex items-center gap-1.5 text-xs text-slate-500">
                      <CalendarClock className="h-3.5 w-3.5 text-accent" />
                      <span>
                        {dep.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })},{' '}
                        {dep.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-slate-200/80 pt-3 text-xs">
                    <span className="inline-flex items-center gap-1.5 truncate font-semibold text-slate-900">
                      <span className="truncate">{trip.driver_name}</span>
                      {trip.driver_avg_rating != null && (
                        <span className="inline-flex items-center gap-0.5 text-amber-700">
                          <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                          {trip.driver_avg_rating.toFixed(1)}
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 tabular-nums font-semibold text-slate-600">
                      {trip.available_seats}/{trip.total_seats} open
                    </span>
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
