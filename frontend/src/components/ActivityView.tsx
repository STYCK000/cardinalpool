import React, { useEffect, useState } from 'react';
import { Car, CheckCircle2, Compass, History, MapPin, Plus, Radio, Ticket } from 'lucide-react';
import { Trip, TripBookingItem, UserProfile } from '../types';
import { BookingCard } from './BookingCard';
import { LiveTripMap } from './LiveTripMap';
import { TripCard } from './TripCard';
import { EmptyState, Pill, SelectMenu, Skeleton, btn, cardCls } from './ui';

export type ActivitySubTab = 'live' | 'upcoming' | 'history';

interface ActivityViewProps {
  user: UserProfile;
  loading: boolean;
  refreshSignal?: number;
  allTrips: Trip[];
  myDrivenTrips: Trip[];
  myBookings: TripBookingItem[];
  selectedTripId: string | null;
  subTab: ActivitySubTab;
  onSubTabChange: (tab: ActivitySubTab) => void;
  onSelectTrip: (tripId: string) => void;
  onOpenTripWorkspace?: (tripId: string) => void;
  onPostTrip: () => void;
  onGoExplore: () => void;
  onRefresh: () => Promise<void>;
  onBook: (tripId: string, pickupPointId: string, seatsBooked?: number) => Promise<void>;
  onOpenChat: (tripId: string) => void;
  onEditTrip: (trip: Trip) => void;
  onStartTrip: (tripId: string) => Promise<void>;
  onCompleteTrip: (tripId: string, pins?: Record<string, string>) => Promise<void>;
  onCancelTrip: (tripId: string) => Promise<void>;
  onMarkBoarded: (bookingId: string) => Promise<void>;
  onCancelBooking: (bookingId: string, reason?: string) => Promise<void>;
  onConfirmArrival: (bookingId: string) => Promise<void>;
  onRateRider: (booking: TripBookingItem, originName: string) => void;
  onRateDriver: (booking: TripBookingItem) => void;
}

export const ActivityView: React.FC<ActivityViewProps> = ({
  user,
  loading,
  refreshSignal = 0,
  allTrips,
  myDrivenTrips,
  myBookings,
  selectedTripId,
  subTab,
  onSubTabChange,
  onSelectTrip,
  onOpenTripWorkspace,
  onPostTrip,
  onGoExplore,
  onRefresh,
  onBook,
  onOpenChat,
  onEditTrip,
  onStartTrip,
  onCompleteTrip,
  onCancelTrip,
  onMarkBoarded,
  onCancelBooking,
  onConfirmArrival,
  onRateRider,
  onRateDriver,
}) => {
  const [driverSectionView, setDriverSectionView] = useState<'all' | 'driving' | 'booked'>('all');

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

  const activeDrivenTrips = myDrivenTrips.filter(
    (t) => t.status === 'SCHEDULED' || t.status === 'IN_PROGRESS'
  );
  const pastDrivenTrips = myDrivenTrips
    .filter((t) => t.status === 'COMPLETED' || t.status === 'CANCELLED')
    .sort((a, b) => new Date(b.departure_time).getTime() - new Date(a.departure_time).getTime());

  // Trips involved with the user (either driving or booked)
  const myInvolvedTripIds = new Set([
    ...activeDrivenTrips.map((t) => t.id),
    ...activeBookings.map((b) => b.trip_id),
  ]);
  const liveInvolvedTrips = allTrips.filter(
    (t) => myInvolvedTripIds.has(t.id) && t.status === 'IN_PROGRESS'
  );

  const selectableTrips = allTrips.filter((t) => t.status === 'SCHEDULED' || t.status === 'IN_PROGRESS');
  const mySelectableTrips = selectableTrips.filter((t) => myInvolvedTripIds.has(t.id));
  const activeMapTrip =
    (selectedTripId ? selectableTrips.find((t) => t.id === selectedTripId) : null) ??
    liveInvolvedTrips[0] ??
    mySelectableTrips[0] ??
    null;

  const activeBookingForMap = activeMapTrip
    ? activeBookings.find((b) => b.trip_id === activeMapTrip.id)
    : null;

  useEffect(() => {
    if (!selectedTripId && activeMapTrip) {
      onSelectTrip(activeMapTrip.id);
    }
  }, [selectedTripId, activeMapTrip?.id]);

  // Grab-style journey steps for the active trip
  const renderJourneyStepper = (trip: Trip) => {
    const isBoarded = activeBookingForMap?.status === 'BOARDED';
    const isCompleted = trip.status === 'COMPLETED';
    const isLive = trip.status === 'IN_PROGRESS';

    const steps = [
      { label: 'Scheduled', done: true, active: trip.status === 'SCHEDULED' },
      { label: 'Driver en route', done: isLive || isCompleted, active: isLive && !isBoarded },
      { label: 'Picked up', done: isBoarded || isCompleted, active: isLive && isBoarded },
      { label: 'At Mapúa', done: isCompleted, active: isCompleted },
    ];

    const activeIdx = Math.max(
      0,
      steps.findIndex((s) => s.active)
    );
    const activeStep = steps[activeIdx] ?? steps[0];

    return (
      <div className={`${cardCls} px-4 py-3`}>
        <div className="flex items-center justify-between gap-2 sm:grid sm:grid-cols-4">
          {steps.map((s, idx) => (
            <div key={s.label} className="flex items-center gap-2">
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                  s.done
                    ? 'bg-emerald-600 text-white'
                    : s.active
                      ? 'bg-[#9E1B22] text-white'
                      : 'border border-slate-300 bg-surface-2 text-slate-400'
                }`}
              >
                {s.done ? <CheckCircle2 className="h-3.5 w-3.5" /> : idx + 1}
              </span>
              <span
                className={`hidden truncate text-xs font-semibold sm:inline ${
                  s.active ? 'text-slate-900' : s.done ? 'text-emerald-700' : 'text-slate-400'
                }`}
              >
                {s.label}
              </span>
            </div>
          ))}
        </div>
        <div className="mt-2 flex items-center justify-between text-xs sm:hidden">
          <span className="font-semibold text-slate-900">{activeStep.label}</span>
          <span className="font-mono text-[11px] text-slate-500">
            Step {activeIdx + 1} of {steps.length}
          </span>
        </div>
      </div>
    );
  };

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="hig-large-title text-[28px] text-hig-label sm:text-[34px]">
            Activity
          </h1>
          <p className="mt-1 text-[15px] text-slate-500">
            Follow live pick-ups, manage upcoming rides, and view past trips.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {user.active_mode === 'DRIVER' && (
            <button type="button" onClick={onPostTrip} className={btn('primary', 'sm')}>
              <Plus className="h-4 w-4" />
              Post a Trip
            </button>
          )}
        </div>
      </div>

      {/* Activity Sub-Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="no-scrollbar inline-flex max-w-full overflow-x-auto rounded-full border border-slate-200 bg-surface-2 p-1 text-[11.5px] font-semibold sm:text-xs">
          <button
            type="button"
            onClick={() => onSubTabChange('live')}
            className={`inline-flex min-h-[38px] shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1.5 transition sm:gap-1.5 sm:px-4 ${
              subTab === 'live'
                ? 'bg-thumb text-slate-900 shadow-thumb'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            <Radio
              className={`h-3.5 w-3.5 ${liveInvolvedTrips.length > 0 ? 'text-emerald-500' : 'text-slate-400'}`}
            />
            <span>
              Live<span className="hidden sm:inline"> tracker</span>
            </span>
            {liveInvolvedTrips.length > 0 && (
              <Pill tone="green" live>
                {liveInvolvedTrips.length}
              </Pill>
            )}
          </button>
          <button
            type="button"
            onClick={() => onSubTabChange('upcoming')}
            className={`inline-flex min-h-[38px] shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1.5 tabular-nums transition sm:gap-1.5 sm:px-4 ${
              subTab === 'upcoming'
                ? 'bg-thumb text-slate-900 shadow-thumb'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            <Car className="hidden h-3.5 w-3.5 min-[410px]:inline-block" />
            Upcoming Rides ({activeBookings.length + activeDrivenTrips.length})
          </button>
          <button
            type="button"
            onClick={() => onSubTabChange('history')}
            className={`inline-flex min-h-[38px] shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1.5 tabular-nums transition sm:gap-1.5 sm:px-4 ${
              subTab === 'history'
                ? 'bg-thumb text-slate-900 shadow-thumb'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            <History className="hidden h-3.5 w-3.5 min-[410px]:inline-block" />
            Past Rides ({pastBookings.length + pastDrivenTrips.length})
          </button>
        </div>

        {subTab === 'live' && selectableTrips.length > 1 && activeMapTrip && (
          <SelectMenu
            variant="pill"
            ariaLabel="Switch active or previewed trip"
            value={activeMapTrip.id}
            onChange={onSelectTrip}
            className="max-w-[20rem]"
            menuClassName="w-80"
            options={selectableTrips.map((t) => {
              const tag = myInvolvedTripIds.has(t.id)
                ? t.driver_id === user.id
                  ? 'Driving'
                  : 'Booked'
                : 'Preview';
              return {
                value: t.id,
                label: t.origin_name,
                description: `${tag} · ${t.driver_name} · ${t.status === 'IN_PROGRESS' ? 'Live now' : 'Scheduled'}`,
              };
            })}
          />
        )}
      </div>

      {/* Tab Content */}
      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-24 rounded-[20px]" />
          <Skeleton className="h-[440px] rounded-[20px]" />
        </div>
      ) : subTab === 'live' ? (
        activeMapTrip ? (
          <div className="space-y-4">
            {renderJourneyStepper(activeMapTrip)}
            <LiveTripMap
              key={activeMapTrip.id}
              tripId={activeMapTrip.id}
              refreshSignal={refreshSignal}
              onTripUpdated={onRefresh}
            />
          </div>
        ) : (
          <EmptyState
            icon={<MapPin className="h-6 w-6" />}
            title="No active rides to track"
            action={
              user.active_mode === 'DRIVER' ? (
                <button type="button" onClick={onPostTrip} className={btn('primary')}>
                  <Plus className="h-4 w-4" />
                  Post a Trip
                </button>
              ) : (
                <button type="button" onClick={onGoExplore} className={btn('primary')}>
                  Explore rides
                </button>
              )
            }
          >
            {user.active_mode === 'DRIVER'
              ? 'Post a drive to share live GPS tracking, ETAs, and trip chat with your riders.'
              : 'Book a ride to watch live driver GPS, ETAs, and trip chat here.'}
          </EmptyState>
        )
      ) : subTab === 'upcoming' ? (
        <div className="space-y-6">
          {activeBookings.length > 0 && activeDrivenTrips.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: `All (${activeBookings.length + activeDrivenTrips.length})` },
                  { id: 'booked', label: `My bookings (${activeBookings.length})` },
                  { id: 'driving', label: `Driving (${activeDrivenTrips.length})` },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setDriverSectionView(f.id)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                    driverSectionView === f.id
                      ? 'bg-slate-900 text-paper'
                      : 'border border-slate-200 bg-surface text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          )}

          {activeBookings.length === 0 && activeDrivenTrips.length === 0 ? (
            <EmptyState
              icon={<Ticket className="h-6 w-6" />}
              title={user.active_mode === 'DRIVER' ? 'No upcoming drives yet' : 'No upcoming rides yet'}
              action={
                user.active_mode === 'DRIVER' ? (
                  <button type="button" onClick={onPostTrip} className={btn('primary')}>
                    <Plus className="h-4 w-4" />
                    Post a Trip
                  </button>
                ) : (
                  <button type="button" onClick={onGoExplore} className={btn('primary')}>
                    Find a ride
                  </button>
                )
              }
            >
              {user.active_mode === 'DRIVER'
                ? 'Post your next drive to Mapúa Intramuros so fellow Mapúans can reserve open seats.'
                : 'Reserve a seat on an upcoming carpool to Mapúa Intramuros.'}
            </EmptyState>
          ) : (
            <>
              {(driverSectionView === 'all' || driverSectionView === 'booked') && activeBookings.length > 0 && (
                <section className="space-y-3">
                  <h3 className="text-sm font-bold tracking-[-0.015em] text-slate-700">
                    Your reserved seats ({activeBookings.length})
                  </h3>
                  <div className="space-y-3">
                    {activeBookings.map((b) => (
                      <BookingCard
                        key={b.id}
                        booking={b}
                        onTrack={(tripId) => {
                          onSelectTrip(tripId);
                          onSubTabChange('live');
                        }}
                        onChat={onOpenChat}
                        onCancel={onCancelBooking}
                        onConfirmArrival={onConfirmArrival}
                        onRateDriver={onRateDriver}
                      />
                    ))}
                  </div>
                </section>
              )}

              {(driverSectionView === 'all' || driverSectionView === 'driving') && activeDrivenTrips.length > 0 && (
                <section className="space-y-3">
                  <h3 className="text-sm font-bold tracking-[-0.015em] text-slate-700">
                    Trips you are driving ({activeDrivenTrips.length})
                  </h3>
                  <div className="grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-2 [&>*]:min-w-0">
                    {activeDrivenTrips.map((trip) => (
                      <TripCard
                        key={trip.id}
                        trip={trip}
                        isOwnTrip
                        riderTicketBalance={user.ticket_balance}
                        onBook={onBook}
                        onOpenMap={(tripId) => {
                          if (onOpenTripWorkspace) {
                            onOpenTripWorkspace(tripId);
                          } else {
                            onSelectTrip(tripId);
                            onSubTabChange('live');
                          }
                        }}
                        onChat={onOpenChat}
                        onEditTrip={onEditTrip}
                        onStartTrip={onStartTrip}
                        onCompleteTrip={onCompleteTrip}
                        onCancelTrip={onCancelTrip}
                        onMarkBoarded={onMarkBoarded}
                        onRateRider={onRateRider}
                      />
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      ) : pastBookings.length === 0 && pastDrivenTrips.length === 0 ? (
        <EmptyState
          icon={<Compass className="h-6 w-6" />}
          title="No past rides yet"
          action={
            user.active_mode === 'DRIVER' ? (
              <button type="button" onClick={onPostTrip} className={btn('primary', 'sm')}>
                <Plus className="h-4 w-4" />
                Post a Trip
              </button>
            ) : (
              <button type="button" onClick={onGoExplore} className={btn('secondary', 'sm')}>
                Explore rides
              </button>
            )
          }
        >
          Completed or cancelled rides will appear here for history review and two-way ratings.
        </EmptyState>
      ) : (
        <div className="space-y-6">
          {pastBookings.length > 0 && (
            <section className="space-y-3">
              <h3 className="text-sm font-bold tracking-[-0.015em] text-slate-700">
                Past bookings ({pastBookings.length})
              </h3>
              <div className="space-y-3">
                {pastBookings.map((b) => (
                  <BookingCard
                    key={b.id}
                    booking={b}
                    onTrack={(tripId) => {
                      onSelectTrip(tripId);
                      onSubTabChange('live');
                    }}
                    onCancel={onCancelBooking}
                    onRateDriver={onRateDriver}
                  />
                ))}
              </div>
            </section>
          )}

          {pastDrivenTrips.length > 0 && (
            <section className="space-y-3">
              <h3 className="text-sm font-bold tracking-[-0.015em] text-slate-700">
                Past trips driven ({pastDrivenTrips.length})
              </h3>
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                {pastDrivenTrips.map((trip) => (
                  <TripCard
                    key={trip.id}
                    trip={trip}
                    isOwnTrip
                    riderTicketBalance={user.ticket_balance}
                    onBook={onBook}
                    onOpenMap={(tripId) => {
                      onSelectTrip(tripId);
                      onSubTabChange('live');
                    }}
                    onRateRider={onRateRider}
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
