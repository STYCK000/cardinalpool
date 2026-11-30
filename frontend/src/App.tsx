import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Compass, History, MapPin, Plus, Search, Ticket, X } from 'lucide-react';
import { useAuth } from './context/AuthContext';
import { Navbar, ActiveTab } from './components/Navbar';
import { AuthView } from './components/AuthView';
import { TripCard } from './components/TripCard';
import { BookingCard } from './components/BookingCard';
import { CreateTripModal } from './components/CreateTripModal';
import { RatingModal } from './components/RatingModal';
import { LiveTripMap } from './components/LiveTripMap';
import { WalletDashboard } from './components/WalletDashboard';
import { AdminDispensingView } from './components/AdminDispensingView';
import { ProfileSettings } from './components/ProfileSettings';
import { BrandMark, CrimsonTrails, EmptyState, Skeleton, Toast, btn, cardCls } from './components/ui';
import { TicketColor, TICKET_TIERS } from './config/ticketTiers';
import { Trip, TripBookingItem } from './types';
import { apiRequest } from './services/api';

type Banner = { type: 'success' | 'error'; text: string } | null;

const TripCardSkeleton: React.FC = () => (
  <div className={`${cardCls} space-y-5 p-6`} aria-hidden>
    <div className="flex items-start justify-between gap-4">
      <div className="flex-1 space-y-2.5">
        <Skeleton className="h-5 w-24 rounded-full" />
        <Skeleton className="h-6 w-2/3" />
        <Skeleton className="h-4 w-1/3" />
      </div>
      <Skeleton className="h-14 w-16" />
    </div>
    <Skeleton className="h-24 w-full rounded-2xl" />
    <div className="space-y-2">
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-10 w-full" />
    </div>
    <Skeleton className="h-10 w-full rounded-full" />
  </div>
);

const PageHeading: React.FC<{
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
}> = ({ title, children, action }) => (
  <div className="flex flex-wrap items-end justify-between gap-4">
    <div className="max-w-2xl">
      <h2 className="text-[28px] font-bold tracking-[-0.03em] text-slate-900 sm:text-[32px]">
        {title}
      </h2>
      {children && <p className="mt-1.5 text-[14px] leading-relaxed text-slate-500">{children}</p>}
    </div>
    {action}
  </div>
);

const TripSelector: React.FC<{
  trips: Trip[];
  selectedId: string;
  onSelect: (id: string) => void;
}> = ({ trips, selectedId, onSelect }) => {
  const [open, setOpen] = useState(false);
  const [alignRight, setAlignRight] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const selectedTrip = trips.find((t) => t.id === selectedId) ?? trips[0];

  const handleToggle = () => {
    if (!open && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      // Only anchor to the right edge when the trigger sits on the right half with room for a 384px menu
      setAlignRight(rect.right >= 400 && window.innerWidth - rect.left < 400);
    }
    setOpen((v) => !v);
  };

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (!selectedTrip) return null;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        id="map-trip"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Choose a trip to follow"
        onClick={handleToggle}
        className={`inline-flex max-w-[21rem] items-center gap-2.5 rounded-full border bg-surface py-2 pl-3.5 pr-3 text-sm font-medium text-slate-900 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D62818] ${
          open
            ? 'border-[#D62818] ring-2 ring-[#D62818]/20'
            : 'border-slate-200 hover:border-slate-300'
        }`}
      >
        <span
          className={`h-2 w-2 shrink-0 rounded-full ${
            selectedTrip.status === 'IN_PROGRESS' ? 'live-dot bg-emerald-400' : 'bg-slate-400'
          }`}
          aria-hidden
        />
        <span className="truncate">
          {selectedTrip.origin_name} · {selectedTrip.driver_name}
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 ${
            open ? 'rotate-180 text-slate-900' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Active trips"
          className={`absolute z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-slate-200 bg-surface p-1.5 shadow-lift animate-fade-in sm:w-96 ${
            alignRight ? 'right-0' : 'left-0'
          }`}
        >
          {trips.map((t) => {
            const active = t.id === selectedTrip.id;
            const live = t.status === 'IN_PROGRESS';
            return (
              <button
                key={t.id}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => {
                  onSelect(t.id);
                  setOpen(false);
                }}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                  active
                    ? 'bg-cardinal-50 text-slate-900'
                    : 'text-slate-700 hover:bg-surface-2 hover:text-slate-900'
                }`}
              >
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    live ? 'bg-emerald-400' : 'bg-slate-400'
                  }`}
                  aria-hidden
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-slate-900">
                    {t.origin_name}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-slate-500">
                    <span>{t.driver_name}</span>
                    <span>·</span>
                    <span>{live ? 'Live now' : 'Scheduled'}</span>
                    {t.distance_km ? (
                      <>
                        <span>·</span>
                        <span className="tabular-nums">{Number(t.distance_km).toFixed(1)} km</span>
                      </>
                    ) : null}
                  </div>
                </div>
                {active && <Check className="h-4 w-4 shrink-0 text-[#D62818]" strokeWidth={2.4} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default function App() {
  const { user, loading, refreshUser } = useAuth();
  const [activeTab, setActiveTab] = useState<ActiveTab>('browse');
  const [ridesView, setRidesView] = useState<'upcoming' | 'past'>('upcoming');
  const [trips, setTrips] = useState<Trip[]>([]);
  const [myDrivenTripsList, setMyDrivenTripsList] = useState<Trip[]>([]);
  const [tripsLoading, setTripsLoading] = useState(true);
  const [myBookings, setMyBookings] = useState<TripBookingItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [tierFilter, setTierFilter] = useState<'ALL' | TicketColor>('ALL');
  const [ratingTarget, setRatingTarget] = useState<{
    bookingId: string;
    targetName: string;
    targetRole: 'DRIVER' | 'RIDER';
    tripSummary: string;
  } | null>(null);
  const [selectedMapTripId, setSelectedMapTripId] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [banner, setBanner] = useState<Banner>(null);

  const loadTripsAndBookings = useCallback(async () => {
    if (!user) return;
    try {
      const [tripsRes, myTripsRes, bookingsRes] = await Promise.all([
        apiRequest<{ trips: Trip[] }>('/trips'),
        apiRequest<{ trips: Trip[] }>('/trips?mine=true'),
        apiRequest<{ bookings: TripBookingItem[] }>('/bookings/me'),
      ]);
      setTrips(tripsRes.trips);
      setMyDrivenTripsList(myTripsRes.trips);
      setMyBookings(bookingsRes.bookings);
      const activeOnly = tripsRes.trips.filter((t) => t.status === 'SCHEDULED' || t.status === 'IN_PROGRESS');
      setSelectedMapTripId((current) =>
        current && activeOnly.some((t) => t.id === current) ? current : activeOnly[0]?.id ?? null
      );
    } catch (err) {
      setBanner({ type: 'error', text: (err as Error).message });
    } finally {
      setTripsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadTripsAndBookings();
  }, [loadTripsAndBookings]);

  useEffect(() => {
    if (!banner) return;
    const timer = window.setTimeout(() => setBanner(null), banner.type === 'error' ? 8000 : 5000);
    return () => window.clearTimeout(timer);
  }, [banner]);

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-paper">
        <div className="animate-pulse">
          <BrandMark size="lg" />
        </div>
        <p className="text-sm text-slate-500">Loading CardiRide</p>
      </div>
    );
  }

  if (!user) {
    return <AuthView />;
  }

  const handleBookSeat = async (tripId: string, pickupPointId: string) => {
    setBanner(null);
    try {
      const res = await apiRequest<{ message: string }>('/bookings', {
        method: 'POST',
        body: JSON.stringify({ tripId, pickupPointId, seatsBooked: 1 }),
      });
      setBanner({ type: 'success', text: res.message });
      await Promise.all([loadTripsAndBookings(), refreshUser()]);
    } catch (err) {
      setBanner({ type: 'error', text: (err as Error).message });
    }
  };

  const handleStartTrip = async (tripId: string) => {
    setBanner(null);
    try {
      await apiRequest(`/trips/${tripId}/start`, { method: 'POST' });
      setBanner({ type: 'success', text: 'Trip started. Open the live map to share your GPS.' });
      setSelectedMapTripId(tripId);
      setActiveTab('map');
      await loadTripsAndBookings();
    } catch (err) {
      setBanner({ type: 'error', text: (err as Error).message });
    }
  };

  const handleCompleteTrip = async (tripId: string, pins?: Record<string, string>) => {
    setBanner(null);
    try {
      const res = await apiRequest<{ message: string }>(`/trips/${tripId}/complete`, {
        method: 'POST',
        body: JSON.stringify({ pins: pins || {} }),
      });
      setBanner({ type: 'success', text: res.message });
      await Promise.all([loadTripsAndBookings(), refreshUser()]);
    } catch (err) {
      setBanner({ type: 'error', text: (err as Error).message });
    }
  };

  const handleMarkBoarded = async (bookingId: string) => {
    setBanner(null);
    try {
      const res = await apiRequest<{ message: string }>(`/bookings/${bookingId}/board`, {
        method: 'POST',
      });
      setBanner({ type: 'success', text: res.message });
      await loadTripsAndBookings();
    } catch (err) {
      setBanner({ type: 'error', text: (err as Error).message });
    }
  };

  const handleConfirmArrival = async (bookingId: string) => {
    setBanner(null);
    try {
      const res = await apiRequest<{ message: string }>(`/bookings/${bookingId}/confirm-completion`, {
        method: 'POST',
      });
      setBanner({ type: 'success', text: res.message });
      await loadTripsAndBookings();
    } catch (err) {
      setBanner({ type: 'error', text: (err as Error).message });
    }
  };

  const handleCancelBooking = async (bookingId: string) => {
    setBanner(null);
    try {
      const res = await apiRequest<{ message: string }>(`/bookings/${bookingId}/cancel`, {
        method: 'POST',
      });
      setBanner({ type: 'success', text: res.message });
      await Promise.all([loadTripsAndBookings(), refreshUser()]);
    } catch (err) {
      setBanner({ type: 'error', text: (err as Error).message });
    }
  };

  const openMapFor = (id: string) => {
    setSelectedMapTripId(id);
    setActiveTab('map');
  };

  const activeTrips = trips.filter((t) => t.status === 'SCHEDULED' || t.status === 'IN_PROGRESS');
  const filteredBrowseTrips = activeTrips.filter((t) => {
    if (tierFilter !== 'ALL' && t.ticket_color !== tierFilter) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    const haystack = [
      t.origin_name,
      t.driver_name,
      t.driver_department,
      ...t.pickup_points.map((p) => `${p.label} ${p.address}`),
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });

  const activeDrivenTrips = myDrivenTripsList.filter(
    (t) => t.status === 'SCHEDULED' || t.status === 'IN_PROGRESS'
  );
  const pastDrivenTrips = myDrivenTripsList
    .filter((t) => t.status === 'COMPLETED' || t.status === 'CANCELLED')
    .sort((a, b) => new Date(b.departure_time).getTime() - new Date(a.departure_time).getTime());

  const activeBookings = myBookings.filter(
    (b) =>
      (b.status === 'CONFIRMED' || b.status === 'BOARDED') &&
      b.trip_status !== 'COMPLETED' &&
      b.trip_status !== 'CANCELLED'
  );
  const pastBookings = myBookings.filter(
    (b) =>
      b.status === 'COMPLETED' ||
      b.status === 'CANCELLED' ||
      b.status === 'REFUNDED' ||
      b.trip_status === 'COMPLETED' ||
      b.trip_status === 'CANCELLED'
  );
  const isDriverMode = user.active_mode === 'DRIVER';
  const isAdmin = Boolean(user.is_admin || user.university_role === 'FACULTY');
  const seatsOpen = activeTrips.reduce((sum, t) => sum + t.available_seats, 0);

  const postTripButton = (
    <button type="button" onClick={() => setShowCreateModal(true)} className={btn('primary')}>
      <Plus className="h-4 w-4" />
      Post a trip
    </button>
  );

  const tripGrid = (list: Trip[], own: boolean) => (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      {list.map((trip) => (
        <TripCard
          key={trip.id}
          trip={trip}
          isOwnTrip={own || trip.driver_id === user.id}
          riderTicketBalance={user.ticket_balance}
          onBook={handleBookSeat}
          onOpenMap={openMapFor}
          onStartTrip={handleStartTrip}
          onCompleteTrip={handleCompleteTrip}
          onMarkBoarded={handleMarkBoarded}
          onRateRider={(b, originName) =>
            setRatingTarget({
              bookingId: b.id,
              targetName: b.rider_name || 'Rider',
              targetRole: 'RIDER',
              tripSummary: `${originName} → Mapúa Intramuros`,
            })
          }
        />
      ))}
    </div>
  );

  return (
    <div className="flex min-h-screen flex-col bg-paper">
      <Navbar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onModeError={(msg) => setBanner({ type: 'error', text: msg })}
      />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-28 pt-7 sm:px-6 md:pb-16 lg:px-8">
        <div key={activeTab} className="animate-fade-in space-y-7">
          {activeTab === 'browse' && (
            <>
              {/* Editorial dispatch hero — warm sunset-cardinal in Daylight, obsidian + crimson trails in Dark */}
              <section className="relative overflow-hidden rounded-[26px] border border-black/10 bg-[#5B1427] text-[#FDFCF9] shadow-lift dark:border-[#EDE8E0]/[0.10] dark:bg-[#0A0909] dark:text-[#EDE8E0]">
                <CrimsonTrails variant="hero" />

                <div className="relative flex flex-col justify-between gap-8 p-7 sm:p-10 lg:flex-row lg:items-end">
                  <div className="max-w-xl">
                    <h1 className="font-display text-[34px] font-bold leading-[1.02] tracking-[-0.038em] text-[#FDFCF9] dark:text-[#EDE8E0] sm:text-5xl">
                      Rides to Mapúa Intramuros
                    </h1>
                    <p className="mt-3.5 max-w-lg text-[14px] leading-relaxed text-[#FDFCF9]/85 dark:text-[#A8A097] sm:text-[15px]">
                      Pick an along-the-way stop, preview your color-coded distance ticket, and reserve a seat at least 24 hours before departure.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-end gap-x-8 gap-y-4">
                    {!tripsLoading && activeTrips.length > 0 && (
                      <dl className="flex gap-8">
                        <div>
                          <dd className="font-display text-3xl font-bold tracking-tight tabular-nums text-[#FDFCF9] dark:text-[#EDE8E0] sm:text-4xl">
                            {activeTrips.length}
                          </dd>
                          <dt className="text-xs font-medium text-[#FDFCF9]/95 dark:text-[#A8A097]">upcoming rides</dt>
                        </div>
                        <div>
                          <dd className="font-display text-3xl font-bold tracking-tight tabular-nums text-[#FDFCF9] dark:text-[#F5B841] sm:text-4xl">
                            {seatsOpen}
                          </dd>
                          <dt className="text-xs font-medium text-[#FDFCF9]/95 dark:text-[#A8A097]">open seats</dt>
                        </div>
                      </dl>
                    )}
                    {isDriverMode && (
                      <button
                        type="button"
                        onClick={() => setShowCreateModal(true)}
                        className={btn('light')}
                      >
                        <Plus className="h-4 w-4" />
                        Post a trip
                      </button>
                    )}
                  </div>
                </div>
              </section>

              {/* Corridor search & distance-tier filter strip */}
              {!tripsLoading && activeTrips.length > 0 && (
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="relative max-w-md flex-1">
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search origin, pick-up stop, or driver..."
                      aria-label="Filter rides by origin, stop, or driver"
                      className="w-full rounded-full border border-slate-200 bg-surface py-2 pl-10 pr-9 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-[#D62818] focus:outline-none focus:ring-2 focus:ring-[#D62818]/25"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="Clear search"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:text-slate-900"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by ticket tier">
                    <button
                      type="button"
                      onClick={() => setTierFilter('ALL')}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                        tierFilter === 'ALL'
                          ? 'bg-slate-900 text-paper'
                          : 'border border-slate-200 bg-surface text-slate-500 hover:text-slate-900'
                      }`}
                    >
                      All corridors
                    </button>
                    {TICKET_TIERS.map((tier) => {
                      const active = tierFilter === tier.color;
                      return (
                        <button
                          key={tier.color}
                          type="button"
                          onClick={() => setTierFilter(active ? 'ALL' : tier.color)}
                          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                            active
                              ? `${tier.badgeClass}`
                              : 'border border-slate-200 bg-surface text-slate-500 hover:text-slate-900'
                          }`}
                        >
                          <span className={`h-2 w-2 rounded-full ${tier.dotClass}`} aria-hidden />
                          {tier.name.replace(' Ticket', '')} ({tier.distanceBracket})
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {tripsLoading ? (
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                  <TripCardSkeleton />
                  <TripCardSkeleton />
                </div>
              ) : activeTrips.length === 0 ? (
                <EmptyState
                  icon={<Compass className="h-6 w-6" />}
                  title="No rides scheduled yet"
                  action={isDriverMode ? postTripButton : undefined}
                >
                  {isDriverMode
                    ? 'Be the first to post a ride to Intramuros.'
                    : 'Switch to Driver mode to post the first ride to Intramuros.'}
                </EmptyState>
              ) : filteredBrowseTrips.length === 0 ? (
                <EmptyState
                  icon={<Search className="h-5 w-5" />}
                  title="No matching corridors"
                  action={
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setTierFilter('ALL');
                      }}
                      className={btn('secondary', 'sm')}
                    >
                      Reset filters
                    </button>
                  }
                >
                  Try clearing your corridor search or ticket tier filter to view all scheduled rides.
                </EmptyState>
              ) : (
                tripGrid(filteredBrowseTrips, false)
              )}
            </>
          )}

          {activeTab === 'my-trips' && (
            <>
              {isDriverMode ? (
                <>
                  <PageHeading title="My trips" action={postTripButton}>
                    Manage your upcoming carpools or review completed rides, ticket payouts, and passenger ratings.
                  </PageHeading>

                  <div className="inline-flex rounded-full border border-slate-200 bg-surface-2 p-1 text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => setRidesView('upcoming')}
                      className={`rounded-full px-4 py-1.5 transition ${
                        ridesView === 'upcoming'
                          ? 'bg-thumb text-slate-900 shadow-thumb'
                          : 'text-slate-500 hover:text-slate-900'
                      }`}
                    >
                      Upcoming ({activeDrivenTrips.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setRidesView('past')}
                      className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 transition ${
                        ridesView === 'past'
                          ? 'bg-thumb text-slate-900 shadow-thumb'
                          : 'text-slate-500 hover:text-slate-900'
                      }`}
                    >
                      <History className="h-3.5 w-3.5" />
                      Past rides ({pastDrivenTrips.length})
                    </button>
                  </div>

                  {tripsLoading ? (
                    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                      <TripCardSkeleton />
                    </div>
                  ) : ridesView === 'upcoming' ? (
                    activeDrivenTrips.length === 0 ? (
                      <EmptyState
                        icon={<Compass className="h-6 w-6" />}
                        title="No active or upcoming trips"
                        action={postTripButton}
                      >
                        Completed trips automatically move to Past rides. Post a new trip to Intramuros anytime.
                      </EmptyState>
                    ) : (
                      tripGrid(activeDrivenTrips, true)
                    )
                  ) : pastDrivenTrips.length === 0 ? (
                    <EmptyState icon={<History className="h-6 w-6" />} title="No past trips yet">
                      Once you complete a trip at Mapúa Intramuros, it will appear here so you can review ticket payouts and rate riders.
                    </EmptyState>
                  ) : (
                    tripGrid(pastDrivenTrips, true)
                  )}
                </>
              ) : (
                <>
                  <PageHeading title="My bookings">
                    Track your upcoming reserved seats, view your 4-digit completion PIN, confirm arrival, or rate your drivers.
                  </PageHeading>

                  <div className="inline-flex rounded-full border border-slate-200 bg-surface-2 p-1 text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => setRidesView('upcoming')}
                      className={`rounded-full px-4 py-1.5 transition ${
                        ridesView === 'upcoming'
                          ? 'bg-thumb text-slate-900 shadow-thumb'
                          : 'text-slate-500 hover:text-slate-900'
                      }`}
                    >
                      Upcoming ({activeBookings.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setRidesView('past')}
                      className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 transition ${
                        ridesView === 'past'
                          ? 'bg-thumb text-slate-900 shadow-thumb'
                          : 'text-slate-500 hover:text-slate-900'
                      }`}
                    >
                      <History className="h-3.5 w-3.5" />
                      Past rides ({pastBookings.length})
                    </button>
                  </div>

                  {tripsLoading ? (
                    <div className="space-y-3">
                      <Skeleton className="h-28 w-full rounded-2xl" />
                      <Skeleton className="h-28 w-full rounded-2xl" />
                    </div>
                  ) : ridesView === 'upcoming' ? (
                    activeBookings.length === 0 ? (
                      <EmptyState
                        icon={<Ticket className="h-6 w-6" />}
                        title="No upcoming bookings"
                        action={
                          <button type="button" onClick={() => setActiveTab('browse')} className={btn('primary')}>
                            Find a ride
                          </button>
                        }
                      >
                        Completed rides automatically move to Past rides. Browse upcoming trips to reserve a seat.
                      </EmptyState>
                    ) : (
                      <div className="space-y-3">
                        {activeBookings.map((b) => (
                          <BookingCard
                            key={b.id}
                            booking={b}
                            onTrack={openMapFor}
                            onCancel={handleCancelBooking}
                            onConfirmArrival={handleConfirmArrival}
                            onRateDriver={(booking) =>
                              setRatingTarget({
                                bookingId: booking.id,
                                targetName: booking.driver_name || 'Driver',
                                targetRole: 'DRIVER',
                                tripSummary: `${booking.pickup_label} → Mapúa Intramuros`,
                              })
                            }
                          />
                        ))}
                      </div>
                    )
                  ) : pastBookings.length === 0 ? (
                    <EmptyState icon={<History className="h-6 w-6" />} title="No past rides yet">
                      Completed or cancelled rides will appear here so you can review your history and rate drivers.
                    </EmptyState>
                  ) : (
                    <div className="space-y-3">
                      {pastBookings.map((b) => (
                        <BookingCard
                          key={b.id}
                          booking={b}
                          onTrack={openMapFor}
                          onCancel={handleCancelBooking}
                          onRateDriver={(booking) =>
                            setRatingTarget({
                              bookingId: booking.id,
                              targetName: booking.driver_name || 'Driver',
                              targetRole: 'DRIVER',
                              tripSummary: `${booking.pickup_label} → Mapúa Intramuros`,
                            })
                          }
                        />
                      ))}
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {activeTab === 'map' && (
            <>
              <PageHeading
                title="Live map"
                action={
                  activeTrips.length > 0 ? (
                    <TripSelector
                      trips={activeTrips}
                      selectedId={selectedMapTripId || activeTrips[0].id}
                      onSelect={setSelectedMapTripId}
                    />
                  ) : undefined
                }
              >
                Follow the driver in real time, inspect each pick-up stop, coordinate in trip chat, and watch the ETA to Mapúa Intramuros update.
              </PageHeading>

              {selectedMapTripId ? (
                <LiveTripMap key={selectedMapTripId} tripId={selectedMapTripId} />
              ) : (
                <EmptyState icon={<MapPin className="h-6 w-6" />} title="No trip selected">
                  Book a ride or post a trip to open the live map.
                </EmptyState>
              )}
            </>
          )}

          {activeTab === 'wallet' && <WalletDashboard />}
          {activeTab === 'admin' && isAdmin && <AdminDispensingView />}
          {activeTab === 'profile' && <ProfileSettings />}
        </div>
      </main>

      {ratingTarget && (
        <RatingModal
          bookingId={ratingTarget.bookingId}
          targetName={ratingTarget.targetName}
          targetRole={ratingTarget.targetRole}
          tripSummary={ratingTarget.tripSummary}
          onClose={() => setRatingTarget(null)}
          onSubmitted={async (msg) => {
            setBanner({ type: 'success', text: msg });
            await loadTripsAndBookings();
          }}
        />
      )}

      {showCreateModal && (
        <CreateTripModal
          onClose={() => setShowCreateModal(false)}
          onCreated={loadTripsAndBookings}
        />
      )}

      {banner && (
        <Toast
          key={banner.text}
          type={banner.type}
          text={banner.text}
          onClose={() => setBanner(null)}
        />
      )}
    </div>
  );
}
