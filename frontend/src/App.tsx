import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from './context/AuthContext';
import { Navbar, ActiveTab } from './components/Navbar';
import { AuthView } from './components/AuthView';
import { AboutView } from './components/AboutView';
import { HomeView } from './components/HomeView';
import { ModeSwitchOverlay } from './components/ModeSwitchOverlay';
import { RideExploreView } from './components/RideExploreView';
import { ActivitySubTab, ActivityView } from './components/ActivityView';
import { LiveRidePopup } from './components/LiveRidePopup';
import { ChatDrawer } from './components/ChatDrawer';
import { CreateTripModal } from './components/CreateTripModal';
import { EditTripModal } from './components/EditTripModal';
import { RatingModal } from './components/RatingModal';
import { WalletDashboard } from './components/WalletDashboard';
import { AdminDispensingView } from './components/AdminDispensingView';
import { ProfileSettings } from './components/ProfileSettings';
import { BrandMark, Toast } from './components/ui';
import { Trip, TripBookingItem, TripDirection, UserMode } from './types';
import { apiRequest } from './services/api';
import { getTrackingSocket } from './services/socket';

type Banner = { type: 'success' | 'error'; text: string } | null;

const VALID_TABS: readonly ActiveTab[] = ['home', 'explore', 'activity', 'wallet', 'admin', 'profile', 'about'];
const PASSIVE_REFRESH_COOLDOWN_MS = 5000;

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
          : 'home';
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
  const { user, loading, refreshUser, switchMode } = useAuth();
  const initialRoute = parseHashRoute();
  const [activeTab, setActiveTab] = useState<ActiveTab>(initialRoute.tab);
  const [activitySubTab, setActivitySubTab] = useState<ActivitySubTab>(initialRoute.subTab);
  const [selectedTripId, setSelectedTripId] = useState<string | null>(initialRoute.tripId);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [myDrivenTripsList, setMyDrivenTripsList] = useState<Trip[]>([]);
  const [tripsLoading, setTripsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [switchingMode, setSwitchingMode] = useState<UserMode | null>(null);
  const [exploreSearchSeed, setExploreSearchSeed] = useState('');
  const [exploreDirectionSeed, setExploreDirectionSeed] = useState<'ALL' | TripDirection>('ALL');
  const [chatDrawerOpen, setChatDrawerOpen] = useState(false);
  const [chatDrawerTripId, setChatDrawerTripId] = useState<string | null>(null);
  const [unreadChatByTrip, setUnreadChatByTrip] = useState<Record<string, number>>({});
  const [myBookings, setMyBookings] = useState<TripBookingItem[]>([]);
  const lastRefreshAtRef = useRef<number>(0);
  const [ratingTarget, setRatingTarget] = useState<{
    bookingId: string;
    targetName: string;
    targetRole: 'DRIVER' | 'RIDER';
    tripSummary: string;
  } | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingTrip, setEditingTrip] = useState<Trip | null>(null);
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
      lastRefreshAtRef.current = Date.now();
    } catch (err) {
      setBanner({ type: 'error', text: (err as Error).message });
    } finally {
      setTripsLoading(false);
    }
  }, [user]);

  const refreshAppData = useCallback(
    async (force = false) => {
      if (!user) return;
      if (!force && Date.now() - lastRefreshAtRef.current < PASSIVE_REFRESH_COOLDOWN_MS) {
        return;
      }
      setIsRefreshing(true);
      try {
        await Promise.all([loadTripsAndBookings(), refreshUser()]);
      } finally {
        setIsRefreshing(false);
      }
    },
    [user, loadTripsAndBookings, refreshUser]
  );

  useEffect(() => {
    loadTripsAndBookings();
  }, [loadTripsAndBookings]);

  // Stale-while-revalidate refresh on tab switch (with 5s cooldown)
  useEffect(() => {
    if (!user || activeTab === 'about') return;
    void refreshAppData(false);
  }, [activeTab, user, refreshAppData]);

  // Silent refresh when returning to the browser tab
  useEffect(() => {
    if (!user) return;
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void refreshAppData(false);
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [user, refreshAppData]);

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
          text: `${payload.originName || 'Your trip'} is now live. Open Activity to follow the route.`,
        });
      } else if (payload.status === 'COMPLETED') {
        setBanner({
          type: 'success',
          text: `${payload.originName || 'Trip'} arrived at Mapúa Intramuros.`,
        });
      } else if (payload.status === 'CANCELLED') {
        setBanner({
          type: 'error',
          text: `${payload.originName || 'A scheduled trip'} was cancelled. Held tickets have been refunded.`,
        });
      }
    };

    const onTripUpdated = (payload: {
      originName?: string;
      scheduleUpdated?: boolean;
      refundedByStopRemoval?: boolean;
    }) => {
      void loadTripsAndBookings();
      void refreshUser();
      if (payload.refundedByStopRemoval) {
        setBanner({
          type: 'error',
          text: `Your driver removed your pick-up stop on ${payload.originName || 'a scheduled trip'}. 100% of your tickets were refunded.`,
        });
      } else if (payload.scheduleUpdated) {
        setBanner({
          type: 'success',
          text: `${payload.originName || 'Your scheduled trip'} was updated by the driver. You now have a 100% free opt-out if the new schedule doesn't fit.`,
        });
      }
    };

    const onBookingUpdated = (payload?: {
      cancelledByRider?: boolean;
      riderName?: string;
      originName?: string;
      driverCompensationTickets?: number;
      reason?: string | null;
    }) => {
      void loadTripsAndBookings();
      void refreshUser();
      if (payload?.cancelledByRider && payload.riderName) {
        const compText = payload.driverCompensationTickets
          ? ` (+${payload.driverCompensationTickets} compensation tickets credited)`
          : '';
        const reasonText = payload.reason ? ` — "${payload.reason}"` : '';
        setBanner({
          type: 'success',
          text: `${payload.riderName} cancelled their seat on ${payload.originName || 'your trip'}${compText}${reasonText}`,
        });
      }
    };

    const onUserVerified = (payload: { verificationType?: string; status?: string }) => {
      void refreshUser();
      setBanner({
        type: payload.status === 'VERIFIED' ? 'success' : 'error',
        text:
          payload.status === 'VERIFIED'
            ? `Your ${payload.verificationType === 'DRIVER_LICENSE' ? "Driver's License" : 'Mapúa ID'} is now verified.`
            : `Your ${payload.verificationType === 'DRIVER_LICENSE' ? "Driver's License" : 'Mapúa ID'} could not be verified. Check Profile for details.`,
      });
    };

    const onChatMessage = (msg: { trip_id?: string; sender_id?: string; sender_name?: string; message?: string }) => {
      if (!msg?.trip_id || msg.sender_id === user.id) return;
      if (chatDrawerOpen && chatDrawerTripId === msg.trip_id) return;
      setUnreadChatByTrip((prev) => ({
        ...prev,
        [msg.trip_id!]: (prev[msg.trip_id!] || 0) + 1,
      }));
    };

    socket.on('trip:status', onTripStatus);
    socket.on('trip:updated', onTripUpdated);
    socket.on('booking:updated', onBookingUpdated);
    socket.on('user:verified', onUserVerified);
    socket.on('chat:message', onChatMessage);
    return () => {
      socket.off('trip:status', onTripStatus);
      socket.off('trip:updated', onTripUpdated);
      socket.off('booking:updated', onBookingUpdated);
      socket.off('user:verified', onUserVerified);
      socket.off('chat:message', onChatMessage);
    };
  }, [user, loadTripsAndBookings, refreshUser, chatDrawerOpen, chatDrawerTripId]);

  useEffect(() => {
    if (!banner) return;
    const timer = window.setTimeout(() => setBanner(null), banner.type === 'error' ? 8000 : 5000);
    return () => window.clearTimeout(timer);
  }, [banner]);

  const handleOpenChatDrawer = useCallback((tripId?: string | null) => {
    setChatDrawerTripId(tripId ?? null);
    setChatDrawerOpen(true);
    if (tripId) {
      setUnreadChatByTrip((prev) => {
        if (!prev[tripId]) return prev;
        const copy = { ...prev };
        delete copy[tripId];
        return copy;
      });
    }
  }, []);

  const handleMarkTripRead = useCallback((tripId: string) => {
    setUnreadChatByTrip((prev) => {
      if (!prev[tripId]) return prev;
      const copy = { ...prev };
      delete copy[tripId];
      return copy;
    });
  }, []);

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
    if (activeTab === 'about') {
      return (
        <div className="min-h-screen bg-paper">
          <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
            <AboutView isAuthenticated={false} onPrimaryAction={() => setActiveTab('explore')} />
          </main>
        </div>
      );
    }
    return <AuthView onOpenAbout={() => setActiveTab('about')} />;
  }

  const handleSwitchMode = async (next: UserMode) => {
    setBanner(null);
    setSwitchingMode(next);
    const minDelay = new Promise((resolve) => window.setTimeout(resolve, 420));
    try {
      await Promise.all([switchMode(next), minDelay]);
      void refreshAppData(true);
    } catch (err) {
      setBanner({ type: 'error', text: (err as Error).message });
      setActiveTab('profile');
    } finally {
      setSwitchingMode(null);
    }
  };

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
      setBanner({ type: 'success', text: 'Trip is now live. Riders can follow your route.' });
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

  const handleCancelBooking = async (bookingId: string, reason?: string) => {
    setBanner(null);
    try {
      const res = await apiRequest<{ message: string }>(`/bookings/${bookingId}/cancel`, {
        method: 'POST',
        body: JSON.stringify(reason ? { reason } : {}),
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

  const totalUnreadChats = Object.values(unreadChatByTrip).reduce((sum, n) => sum + n, 0);

  const handleSelectTopTab = (tab: ActiveTab) => {
    if (tab === 'explore') {
      setExploreSearchSeed('');
      setExploreDirectionSeed('ALL');
    }
    if (tab === 'activity') {
      // Auto-land on Live tracker when user has an active IN_PROGRESS ride
      setActivitySubTab(livePopupTrip ? 'live' : 'upcoming');
      if (livePopupTrip) setSelectedTripId(livePopupTrip.id);
    }
    setActiveTab(tab);
  };

  const handleOpenPostTrip = () => {
    if (user.can_drive || user.active_mode === 'DRIVER') {
      setShowCreateModal(true);
    } else {
      setActiveTab('profile');
      setBanner({
        type: 'success',
        text: 'Add your vehicle details in Profile to start posting carpool trips.',
      });
    }
  };

  return (
    <div className="flex min-h-dvh flex-col bg-paper">
      <Navbar
        activeTab={activeTab}
        liveRideCount={liveRideCount}
        upcomingCount={upcomingCount}
        unreadChatCount={totalUnreadChats}
        isRefreshing={isRefreshing}
        onSelectTab={handleSelectTopTab}
        onOpenChat={() => handleOpenChatDrawer(null)}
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
        onSwitchMode={handleSwitchMode}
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
          onOpenChat={(tripId) => handleOpenChatDrawer(tripId)}
          onTripUpdated={async () => {
            await Promise.all([loadTripsAndBookings(), refreshUser()]);
          }}
        />
      )}

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-32 pt-5 sm:px-6 sm:pt-6 md:pb-20 lg:px-8">
        <div key={activeTab} className="animate-fade-in">
          {activeTab === 'home' && (
            <HomeView
              user={user}
              trips={trips}
              myDrivenTrips={myDrivenTripsList}
              myBookings={myBookings}
              loading={tripsLoading}
              onSearchCorridor={(q, dir) => {
                setExploreSearchSeed(q);
                setExploreDirectionSeed(dir ?? 'ALL');
                setActiveTab('explore');
              }}
              onNavigate={handleSelectTopTab}
              onOpenTripWorkspace={openTripWorkspace}
              onOpenChat={(tripId) => handleOpenChatDrawer(tripId)}
              onPostTrip={handleOpenPostTrip}
            />
          )}

          {activeTab === 'explore' && (
            <RideExploreView
              trips={trips}
              loading={tripsLoading}
              currentUserId={user.id}
              riderTicketBalance={user.ticket_balance}
              isDriverMode={isDriverMode}
              initialSearchQuery={exploreSearchSeed}
              initialDirectionFilter={exploreDirectionSeed}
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
              onOpenChat={(tripId) => handleOpenChatDrawer(tripId)}
              onEditTrip={(trip) => setEditingTrip(trip)}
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
          {activeTab === 'about' && (
            <AboutView isAuthenticated onPrimaryAction={() => setActiveTab('explore')} />
          )}
        </div>
      </main>

      <ModeSwitchOverlay targetMode={switchingMode} />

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

      {editingTrip && (
        <EditTripModal
          trip={editingTrip}
          onClose={() => setEditingTrip(null)}
          onSaved={async (msg) => {
            setBanner({ type: 'success', text: msg });
            await Promise.all([loadTripsAndBookings(), refreshUser()]);
          }}
        />
      )}

      <ChatDrawer
        open={chatDrawerOpen}
        initialTripId={chatDrawerTripId}
        unreadByTrip={unreadChatByTrip}
        onClose={() => setChatDrawerOpen(false)}
        onMarkTripRead={handleMarkTripRead}
      />

      {banner && (
        <Toast
          key={banner.text}
          type={banner.type}
          text={banner.text}
          raised={Boolean(
            livePopupTrip &&
              !(activeTab === 'activity' && activitySubTab === 'live' && selectedTripId === livePopupTrip.id)
          )}
          onClose={() => setBanner(null)}
        />
      )}
    </div>
  );
}
