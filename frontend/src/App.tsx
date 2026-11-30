import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from './context/AuthContext';
import { Navbar, ActiveTab } from './components/Navbar';
import { AuthView } from './components/AuthView';
import { RideExploreView } from './components/RideExploreView';
import { ActivitySubTab, ActivityView } from './components/ActivityView';
import { LiveRidePopup } from './components/LiveRidePopup';
import { CreateTripModal } from './components/CreateTripModal';
import { RatingModal } from './components/RatingModal';
import { WalletDashboard } from './components/WalletDashboard';
import { AdminDispensingView } from './components/AdminDispensingView';
import { ProfileSettings } from './components/ProfileSettings';
import { BrandMark, Toast } from './components/ui';
import { Trip, TripBookingItem } from './types';
import { apiRequest } from './services/api';
import { getTrackingSocket } from './services/socket';

type Banner = { type: 'success' | 'error'; text: string } | null;

const VALID_TABS: readonly ActiveTab[] = ['explore', 'activity', 'wallet', 'admin', 'profile'];

function parseHashRoute(): { tab: ActiveTab; subTab: ActivitySubTab; tripId: string | null } {
  const raw = window.location.hash.replace(/^#\/?/, '');
  const [seg1, seg2, seg3] = raw.split('/');
  const mappedTab: ActiveTab =
    seg1 === 'browse'
      ? 'explore'
      : seg1 === 'my-trips' || seg1 === 'map'
        ? 'activity'
        : VALID_TABS.includes(seg1 as ActiveTab)
          ? (seg1 as ActiveTab)
          : 'explore';
  const subTab: ActivitySubTab =
    seg1 === 'map'
      ? 'live'
      : seg2 === 'live' || seg2 === 'upcoming' || seg2 === 'history'
        ? seg2
        : 'upcoming';
  const tripId = seg3 || null;
  return { tab: mappedTab, subTab, tripId };
}

export default function App() {
  const { user, loading, refreshUser } = useAuth();
  const initialRoute = parseHashRoute();
  const [activeTab, setActiveTab] = useState<ActiveTab>(initialRoute.tab);
  const [activitySubTab, setActivitySubTab] = useState<ActivitySubTab>(initialRoute.subTab);
  const [selectedTripId, setSelectedTripId] = useState<string | null>(initialRoute.tripId);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [myDrivenTripsList, setMyDrivenTripsList] = useState<Trip[]>([]);
  const [tripsLoading, setTripsLoading] = useState(true);
  const [myBookings, setMyBookings] = useState<TripBookingItem[]>([]);
  const [ratingTarget, setRatingTarget] = useState<{
    bookingId: string;
    targetName: string;
    targetRole: 'DRIVER' | 'RIDER';
    tripSummary: string;
  } | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [banner, setBanner] = useState<Banner>(null);

  // Sync route state to URL hash so page refresh & browser Back/Forward work
  useEffect(() => {
    const nextHash =
      activeTab === 'activity'
        ? activitySubTab === 'live' && selectedTripId
          ? `#activity/live/${selectedTripId}`
          : `#activity/${activitySubTab}`
        : `#${activeTab}`;
    if (window.location.hash !== nextHash) {
      window.history.replaceState(null, '', nextHash);
    }
  }, [activeTab, activitySubTab, selectedTripId]);

  useEffect(() => {
    const onHashChange = () => {
      const parsed = parseHashRoute();
      setActiveTab(parsed.tab);
      setActivitySubTab(parsed.subTab);
      if (parsed.tripId) setSelectedTripId(parsed.tripId);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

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
      const activeOnly = tripsRes.trips.filter(
        (t) => t.status === 'SCHEDULED' || t.status === 'IN_PROGRESS'
      );
      setSelectedTripId((current) =>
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

  // Listen for real-time trip & booking updates across tabs
  useEffect(() => {
    if (!user) return;
    const socket = getTrackingSocket();

    const onTripStatus = (payload: { tripId: string; status: string; originName?: string }) => {
      void loadTripsAndBookings();
      void refreshUser();
      if (payload.status === 'IN_PROGRESS') {
        setBanner({
          type: 'success',
          text: `${payload.originName || 'Your carpool'} just went live! Open Live popup or Activity to track.`,
        });
      } else if (payload.status === 'COMPLETED') {
        setBanner({
          type: 'success',
          text: `${payload.originName || 'Trip'} arrived at Mapúa Intramuros and completed!`,
        });
      } else if (payload.status === 'CANCELLED') {
        setBanner({
          type: 'error',
          text: `${payload.originName || 'A scheduled trip'} was cancelled. Any held tickets were refunded.`,
        });
      }
    };

    const onBookingUpdated = () => {
      void loadTripsAndBookings();
      void refreshUser();
    };

    socket.on('trip:status', onTripStatus);
    socket.on('booking:updated', onBookingUpdated);
    return () => {
      socket.off('trip:status', onTripStatus);
      socket.off('booking:updated', onBookingUpdated);
    };
  }, [user, loadTripsAndBookings, refreshUser]);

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

  const handleBookSeat = async (tripId: string, pickupPointId: string, seatsBooked = 1) => {
    setBanner(null);
    try {
      const res = await apiRequest<{ message: string }>('/bookings', {
        method: 'POST',
        body: JSON.stringify({ tripId, pickupPointId, seatsBooked }),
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
      setBanner({ type: 'success', text: 'Trip started! Riders can now track your GPS live.' });
      setSelectedTripId(tripId);
      setActivitySubTab('live');
      setActiveTab('activity');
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

  const handleCancelTrip = async (tripId: string) => {
    setBanner(null);
    try {
      const res = await apiRequest<{ message: string }>(`/trips/${tripId}/cancel`, {
        method: 'POST',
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

  const openTripWorkspace = (tripId: string) => {
    setSelectedTripId(tripId);
    setActivitySubTab('live');
    setActiveTab('activity');
  };

  const isDriverMode = user.active_mode === 'DRIVER';
  const isAdmin = Boolean(user.is_admin || user.university_role === 'FACULTY');

  // Identify active IN_PROGRESS rides involving this user for the Grab-style Live-Driver Popup
  const activeBookings = myBookings.filter(
    (b) =>
      (b.status === 'CONFIRMED' || b.status === 'BOARDED') &&
      b.trip_status !== 'COMPLETED' &&
      b.trip_status !== 'CANCELLED'
  );
  const activeDrivenTrips = myDrivenTripsList.filter(
    (t) => t.status === 'SCHEDULED' || t.status === 'IN_PROGRESS'
  );
  const upcomingCount = activeBookings.length + activeDrivenTrips.length;

  const liveBooking = activeBookings.find((b) => b.trip_status === 'IN_PROGRESS') ?? null;
  const liveDriven = activeDrivenTrips.find((t) => t.status === 'IN_PROGRESS') ?? null;
  const livePopupTrip =
    (liveBooking && trips.find((t) => t.id === liveBooking.trip_id)) || liveDriven || null;
  const liveRideCount = (liveBooking ? 1 : 0) + (liveDriven && liveDriven.id !== liveBooking?.trip_id ? 1 : 0);

  const handleSelectTopTab = (tab: ActiveTab) => {
    if (tab === 'activity') {
      // Auto-land on Live tracker when user has an active IN_PROGRESS ride
      setActivitySubTab(livePopupTrip ? 'live' : 'upcoming');
      if (livePopupTrip) setSelectedTripId(livePopupTrip.id);
    }
    setActiveTab(tab);
  };

  return (
    <div className="flex min-h-screen flex-col bg-paper">
      <Navbar
        activeTab={activeTab}
        liveRideCount={liveRideCount}
        upcomingCount={upcomingCount}
        onSelectTab={handleSelectTopTab}
        onCenterAction={() => {
          if (user.can_drive || user.active_mode === 'DRIVER') {
            setShowCreateModal(true);
          } else if (livePopupTrip) {
            openTripWorkspace(livePopupTrip.id);
          } else {
            setActiveTab('profile');
            setBanner({
              type: 'success',
              text: 'Add your vehicle details in Profile to start posting carpool trips.',
            });
          }
        }}
        onModeError={(msg) => setBanner({ type: 'error', text: msg })}
      />

      {livePopupTrip && (
        <LiveRidePopup
          liveTrip={livePopupTrip}
          booking={liveBooking}
          isDriver={livePopupTrip.driver_id === user.id}
          hideFloatingCard={
            activeTab === 'activity' &&
            activitySubTab === 'live' &&
            selectedTripId === livePopupTrip.id
          }
          onOpenInActivity={openTripWorkspace}
          onTripUpdated={async () => {
            await Promise.all([loadTripsAndBookings(), refreshUser()]);
          }}
        />
      )}

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-28 pt-6 sm:px-6 md:pb-16 lg:px-8">
        <div key={activeTab} className="animate-fade-in">
          {activeTab === 'explore' && (
            <RideExploreView
              trips={trips}
              loading={tripsLoading}
              currentUserId={user.id}
              riderTicketBalance={user.ticket_balance}
              isDriverMode={isDriverMode}
              onPostTrip={() => setShowCreateModal(true)}
              onBook={handleBookSeat}
              onOpenTripWorkspace={openTripWorkspace}
            />
          )}

          {activeTab === 'activity' && (
            <ActivityView
              user={user}
              loading={tripsLoading}
              allTrips={trips}
              myDrivenTrips={myDrivenTripsList}
              myBookings={myBookings}
              selectedTripId={selectedTripId}
              subTab={activitySubTab}
              onSubTabChange={setActivitySubTab}
              onSelectTrip={setSelectedTripId}
              onPostTrip={() => setShowCreateModal(true)}
              onGoExplore={() => setActiveTab('explore')}
              onRefresh={async () => {
                await Promise.all([loadTripsAndBookings(), refreshUser()]);
              }}
              onBook={handleBookSeat}
              onStartTrip={handleStartTrip}
              onCompleteTrip={handleCompleteTrip}
              onCancelTrip={handleCancelTrip}
              onMarkBoarded={handleMarkBoarded}
              onCancelBooking={handleCancelBooking}
              onConfirmArrival={handleConfirmArrival}
              onRateRider={(b, originName) =>
                setRatingTarget({
                  bookingId: b.id,
                  targetName: b.rider_name || 'Rider',
                  targetRole: 'RIDER',
                  tripSummary: `${originName} → Mapúa Intramuros`,
                })
              }
              onRateDriver={(booking) =>
                setRatingTarget({
                  bookingId: booking.id,
                  targetName: booking.driver_name || 'Driver',
                  targetRole: 'DRIVER',
                  tripSummary: `${booking.pickup_label} → Mapúa Intramuros`,
                })
              }
            />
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
