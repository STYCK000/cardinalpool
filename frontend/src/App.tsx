import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { isAdminAccount } from './config/admin';
import { useAuth } from './context/AuthContext';
import { useDemoMode } from './context/DemoModeContext';
import { Navbar, ActiveTab } from './components/Navbar';
import { AuthView } from './components/AuthView';
import { HomeView } from './components/HomeView';
import { ModeSwitchOverlay } from './components/ModeSwitchOverlay';
import {
  SignInTransitionOverlay,
  SignInTransitionStage,
} from './components/SignInTransitionOverlay';
import { NetworkStatusPill } from './components/NetworkStatusPill';
import { PullToRefresh } from './components/PullToRefresh';
import { CommunityGuidelinesModal } from './components/CommunityGuidelinesModal';
import { LegalDocumentModal, LegalTab } from './components/LegalDocumentModal';
import { RideExploreView } from './components/RideExploreView';
import { ActivitySubTab, ActivityView } from './components/ActivityView';
import type { CompletedTripSummary } from './components/ActiveDriveView';
import { TripCompletionSheet } from './components/TripCompletionSheet';
import { LiveRidePopup } from './components/LiveRidePopup';
import { MessagesView } from './components/MessagesView';
import { RatingModal } from './components/RatingModal';
import { BrandMark, Skeleton, Toast } from './components/ui';
import { Trip, TripBookingItem, TripDirection, UserMode } from './types';
import { apiRequest } from './services/api';
import { getTrackingSocket } from './services/socket';

// Lazy-loaded secondary screens & modals for lean initial release bundle
const AboutView = lazy(() =>
  import('./components/AboutView').then((m) => ({ default: m.AboutView }))
);
const HelpSupportView = lazy(() =>
  import('./components/HelpSupportView').then((m) => ({ default: m.HelpSupportView }))
);
const WalletDashboard = lazy(() =>
  import('./components/WalletDashboard').then((m) => ({ default: m.WalletDashboard }))
);
const AdminDispensingView = lazy(() =>
  import('./components/AdminDispensingView').then((m) => ({ default: m.AdminDispensingView }))
);
const ProfileSettings = lazy(() =>
  import('./components/ProfileSettings').then((m) => ({ default: m.ProfileSettings }))
);
const CreateTripModal = lazy(() =>
  import('./components/CreateTripModal').then((m) => ({ default: m.CreateTripModal }))
);
const EditTripModal = lazy(() =>
  import('./components/EditTripModal').then((m) => ({ default: m.EditTripModal }))
);
const ActiveDriveView = lazy(() =>
  import('./components/ActiveDriveView').then((m) => ({ default: m.ActiveDriveView }))
);
const DemoControlDrawer = lazy(() =>
  import('./components/DemoControlDrawer').then((m) => ({ default: m.DemoControlDrawer }))
);

const LazyViewFallback = () => (
  <div className="space-y-4 py-2" aria-busy="true">
    <Skeleton className="h-10 w-56 rounded-[14px]" />
    <Skeleton className="h-44 rounded-[20px]" />
    <Skeleton className="h-56 rounded-[20px]" />
  </div>
);

type Banner = { type: 'success' | 'error'; text: string } | null;

const VALID_TABS: readonly ActiveTab[] = [
  'home',
  'explore',
  'activity',
  'messages',
  'wallet',
  'admin',
  'profile',
  'help',
  'about',
];
const PASSIVE_REFRESH_COOLDOWN_MS = 1200;
const MIN_REFRESH_VISUAL_MS = 380;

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
  const tripId = mappedTab === 'messages' ? seg2 || null : seg3 || null;
  return { tab: mappedTab, subTab, tripId };
}

export default function App() {
  const { user, loading, refreshUser, switchMode } = useAuth();
  const { demoEnabled, startDriveSim } = useDemoMode();
  const initialRoute = parseHashRoute();
  const [activeTab, setActiveTab] = useState<ActiveTab>(initialRoute.tab);
  const [activitySubTab, setActivitySubTab] = useState<ActivitySubTab>(initialRoute.subTab);
  const [selectedTripId, setSelectedTripId] = useState<string | null>(initialRoute.tripId);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [myDrivenTripsList, setMyDrivenTripsList] = useState<Trip[]>([]);
  const [tripsLoading, setTripsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const [switchingMode, setSwitchingMode] = useState<UserMode | null>(null);
  const [signInStage, setSignInStage] = useState<SignInTransitionStage>('idle');
  const wasOnAuthScreenRef = useRef<boolean>(false);
  const signInTimersRef = useRef<number[]>([]);
  const [driverLockInMinimized, setDriverLockInMinimized] = useState(false);
  const [demoDrawerOpen, setDemoDrawerOpen] = useState(false);
  const [completedTripSummary, setCompletedTripSummary] = useState<CompletedTripSummary | null>(null);
  const [exploreSearchSeed, setExploreSearchSeed] = useState('');
  const [exploreDirectionSeed, setExploreDirectionSeed] = useState<'ALL' | TripDirection>('ALL');
  const [selectedChatTripId, setSelectedChatTripId] = useState<string | null>(
    initialRoute.tab === 'messages' ? initialRoute.tripId : null
  );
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
  const [createModalDateSeed, setCreateModalDateSeed] = useState<Date | null>(null);
  const [editingTrip, setEditingTrip] = useState<Trip | null>(null);
  const [guidelinesOpen, setGuidelinesOpen] = useState(false);
  const [legalTab, setLegalTab] = useState<LegalTab | null>(null);
  const [banner, setBanner] = useState<Banner>(null);

  const userId = user?.id ?? null;
  const seenChatMsgIdsRef = useRef<Set<string>>(new Set());
  const skipNextHistoryPushRef = useRef<boolean>(true);

  // Handle /verify-email?token=... even if the user is already signed in
  useEffect(() => {
    if (!userId) return;
    const params = new URLSearchParams(window.location.search);
    const verifyToken = params.get('token');
    if (window.location.pathname.includes('verify-email') && verifyToken) {
      window.history.replaceState({}, '', '/' + (window.location.hash || '#home'));
      void apiRequest<{ message: string }>(`/auth/verify-email?token=${encodeURIComponent(verifyToken)}`)
        .then((res) => {
          setBanner({ type: 'success', text: res.message });
          void refreshUser();
        })
        .catch((err) => {
          setBanner({ type: 'error', text: (err as Error).message });
        });
    }
  }, [userId, refreshUser]);

  // Sync route state to URL hash using pushState so mobile & desktop Back/Forward work naturally
  useEffect(() => {
    const nextHash =
      activeTab === 'activity'
        ? activitySubTab === 'live' && selectedTripId
          ? `#activity/live/${selectedTripId}`
          : `#activity/${activitySubTab}`
        : activeTab === 'messages' && selectedChatTripId
          ? `#messages/${selectedChatTripId}`
          : `#${activeTab}`;
    if (window.location.hash !== nextHash) {
      if (skipNextHistoryPushRef.current) {
        skipNextHistoryPushRef.current = false;
        window.history.replaceState(null, '', nextHash);
      } else {
        window.history.pushState(null, '', nextHash);
      }
    } else {
      skipNextHistoryPushRef.current = false;
    }
  }, [activeTab, activitySubTab, selectedTripId, selectedChatTripId]);

  useEffect(() => {
    const syncFromHash = () => {
      skipNextHistoryPushRef.current = true;
      const parsed = parseHashRoute();
      setActiveTab(parsed.tab);
      setActivitySubTab(parsed.subTab);
      if (parsed.tab === 'messages') {
        setSelectedChatTripId(parsed.tripId);
      } else if (parsed.tripId) {
        setSelectedTripId(parsed.tripId);
      }
    };
    window.addEventListener('hashchange', syncFromHash);
    window.addEventListener('popstate', syncFromHash);
    return () => {
      window.removeEventListener('hashchange', syncFromHash);
      window.removeEventListener('popstate', syncFromHash);
    };
  }, []);

  useEffect(() => {
    if (user?.active_mode === 'DRIVER' && activeTab === 'explore') {
      setActiveTab('home');
    }
    if (user && activeTab === 'admin' && !isAdminAccount(user)) {
      setActiveTab('home');
    }
  }, [user, activeTab]);

  // Trigger the Cardinal Gradient Overflow loading animation whenever transitioning
  // from the Login screen (AuthView) into the Main Menu (skipped on normal page refresh).
  useEffect(() => {
    if (loading) return;

    if (!user) {
      wasOnAuthScreenRef.current = true;
      signInTimersRef.current.forEach((id) => window.clearTimeout(id));
      signInTimersRef.current = [];
      setSignInStage('idle');
      return;
    }

    if (wasOnAuthScreenRef.current) {
      wasOnAuthScreenRef.current = false;
      signInTimersRef.current.forEach((id) => window.clearTimeout(id));

      const reducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      const currentParsed = parseHashRoute();
      if (!window.location.hash || currentParsed.tab === 'about') {
        setActiveTab('home');
      }

      if (reducedMotion) {
        setSignInStage('loading');
        const tReveal = window.setTimeout(() => setSignInStage('revealing'), 220);
        const tDone = window.setTimeout(() => setSignInStage('idle'), 460);
        signInTimersRef.current = [tReveal, tDone];
      } else {
        setSignInStage('flooding');
        // Swap AuthView -> Main Menu once the gradient fully overflows the login screen
        const tLoad = window.setTimeout(() => setSignInStage('loading'), 520);
        // Lift the gradient curtain to reveal the loaded Main Menu
        const tReveal = window.setTimeout(() => setSignInStage('revealing'), 1120);
        const tDone = window.setTimeout(() => setSignInStage('idle'), 1560);
        signInTimersRef.current = [tLoad, tReveal, tDone];
      }
    }
  }, [user, loading]);

  useEffect(() => {
    return () => {
      signInTimersRef.current.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const loadTripsAndBookings = useCallback(async () => {
    if (!userId) return;
    try {
      const [tripsRes, myTripsRes, bookingsRes] = await Promise.all([
        apiRequest<{ trips: Trip[] }>('/trips'),
        apiRequest<{ trips: Trip[] }>('/trips?mine=true'),
        apiRequest<{ bookings: TripBookingItem[] }>('/bookings/me'),
      ]);
      setTrips(tripsRes.trips);
      setMyDrivenTripsList(myTripsRes.trips);
      setMyBookings(bookingsRes.bookings);
      const allKnown = [...tripsRes.trips, ...myTripsRes.trips];
      const activeOnly = tripsRes.trips.filter(
        (t) => t.status === 'SCHEDULED' || t.status === 'IN_PROGRESS'
      );
      setSelectedTripId((current) =>
        current && allKnown.some((t) => t.id === current) ? current : activeOnly[0]?.id ?? null
      );
      lastRefreshAtRef.current = Date.now();
    } catch (err) {
      setBanner({ type: 'error', text: (err as Error).message });
    } finally {
      setTripsLoading(false);
    }
  }, [userId]);

  const refreshInFlightRef = useRef<boolean>(false);
  const initialTabMountRef = useRef<boolean>(true);

  const refreshAppData = useCallback(
    async (force = false) => {
      if (!userId || refreshInFlightRef.current) return;
      if (!force && Date.now() - lastRefreshAtRef.current < PASSIVE_REFRESH_COOLDOWN_MS) {
        return;
      }
      refreshInFlightRef.current = true;
      setIsRefreshing(true);
      setRefreshTick((n) => n + 1);
      const startedAt = Date.now();
      try {
        await Promise.all([loadTripsAndBookings(), refreshUser()]);
      } finally {
        const remaining = Math.max(0, MIN_REFRESH_VISUAL_MS - (Date.now() - startedAt));
        if (remaining > 0) {
          await new Promise((resolve) => window.setTimeout(resolve, remaining));
        }
        setIsRefreshing(false);
        refreshInFlightRef.current = false;
      }
    },
    [userId, loadTripsAndBookings, refreshUser]
  );

  const refreshAppDataRef = useRef(refreshAppData);
  refreshAppDataRef.current = refreshAppData;

  useEffect(() => {
    if (!userId) return;
    void loadTripsAndBookings();
  }, [userId, loadTripsAndBookings]);

  // Automatic stale-while-revalidate refresh ONLY when the user switches tab or Activity sub-tab
  // (decoupled from mutable `user` object reference so prod latency >= 380ms never triggers a loop)
  useEffect(() => {
    if (!userId) return;
    if (initialTabMountRef.current) {
      initialTabMountRef.current = false;
      return;
    }
    if (activeTab === 'about') return;
    void refreshAppDataRef.current(true);
  }, [activeTab, activitySubTab, userId]);

  // Silent refresh when returning to the browser tab or focusing the window
  useEffect(() => {
    if (!userId) return;
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void refreshAppDataRef.current(false);
      }
    };
    const onFocus = () => {
      void refreshAppDataRef.current(false);
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onFocus);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onFocus);
    };
  }, [userId]);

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

    const onChatMessage = (msg: {
      id?: string;
      trip_id?: string;
      sender_id?: string;
      sender_name?: string;
      message?: string;
    }) => {
      if (!msg?.trip_id || msg.sender_id === userId) return;
      if (msg.id) {
        if (seenChatMsgIdsRef.current.has(msg.id)) return;
        seenChatMsgIdsRef.current.add(msg.id);
        if (seenChatMsgIdsRef.current.size > 400) {
          const oldest = seenChatMsgIdsRef.current.values().next().value;
          if (oldest) seenChatMsgIdsRef.current.delete(oldest);
        }
      }
      if (activeTab === 'messages' && selectedChatTripId === msg.trip_id) return;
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
  }, [userId, loadTripsAndBookings, refreshUser, activeTab, selectedChatTripId]);

  useEffect(() => {
    if (!banner) return;
    const timer = window.setTimeout(() => setBanner(null), banner.type === 'error' ? 8000 : 5000);
    return () => window.clearTimeout(timer);
  }, [banner]);

  const handleOpenChatDrawer = useCallback((tripId?: string | null) => {
    setSelectedChatTripId(tripId ?? null);
    setActiveTab('messages');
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
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-paper">
        <div className="animate-pulse">
          <BrandMark size="lg" />
        </div>
        <p className="text-sm text-slate-500">Loading CardiRide</p>
      </div>
    );
  }

  const signInFirstName = user?.full_name?.trim().split(/\s+/)[0] || null;
  const pendingSignInFlood = Boolean(
    user && !loading && wasOnAuthScreenRef.current && signInStage === 'idle'
  );
  const activeSignInStage: SignInTransitionStage = pendingSignInFlood ? 'flooding' : signInStage;

  // Keep AuthView visible during Phase 1 ('flooding') so the gradient visibly overflows
  // directly across the login form before swapping to the Main Menu underneath at 520ms.
  // Both branches share the exact same Fragment -> [div, SignInTransitionOverlay] tree so
  // SignInTransitionOverlay never remounts between 'flooding' -> 'loading' -> 'revealing'.
  if (!user || activeSignInStage === 'flooding') {
    if (!user && activeTab === 'about') {
      return (
        <>
          <div className="min-h-dvh bg-paper">
            <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
              <Suspense fallback={<LazyViewFallback />}>
                <AboutView
                  isAuthenticated={false}
                  onPrimaryAction={() => setActiveTab('explore')}
                  onOpenLegal={(tab) => setLegalTab(tab)}
                />
              </Suspense>
            </main>
          </div>
          <SignInTransitionOverlay stage="idle" />
        </>
      );
    }
    return (
      <>
        <div className="min-h-dvh bg-paper">
          <AuthView
            onOpenAbout={() => setActiveTab('about')}
            onOpenGuidelines={() => setGuidelinesOpen(true)}
            onOpenLegal={(tab) => setLegalTab(tab)}
          />
          <CommunityGuidelinesModal
            open={guidelinesOpen}
            onClose={() => setGuidelinesOpen(false)}
          />
          <LegalDocumentModal
            open={legalTab !== null}
            initialTab={legalTab ?? 'terms'}
            onClose={() => setLegalTab(null)}
          />
        </div>
        <SignInTransitionOverlay
          stage={activeSignInStage}
          firstName={signInFirstName}
          activeMode={user?.active_mode}
        />
      </>
    );
  }

  const handleSwitchMode = async (next: UserMode) => {
    setBanner(null);
    if (next === 'DRIVER' && !user.can_drive && !demoEnabled) {
      setActiveTab('profile');
      setBanner({
        type: 'success',
        text: 'Add your vehicle details and submit your LTO Driver\'s License in Profile to unlock Driver mode.',
      });
      return;
    }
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
      setBanner({ type: 'success', text: 'Trip is now live. Active Drive Mode enabled.' });
      setSelectedTripId(tripId);
      setDriverLockInMinimized(false);
      await loadTripsAndBookings();
      if (demoEnabled) {
        void startDriveSim(tripId);
      }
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
    if (isDriverMode && liveDriven && liveDriven.id === tripId) {
      setDriverLockInMinimized(false);
      return;
    }
    setSelectedTripId(tripId);
    setActivitySubTab('live');
    setActiveTab('activity');
  };

  const isDriverMode = user.active_mode === 'DRIVER';
  const isAdmin = isAdminAccount(user);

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
    if (tab === 'explore' && isDriverMode) {
      if (activeTab === 'home') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        void refreshAppData(true);
      } else {
        setActiveTab('home');
      }
      return;
    }
    if (tab === activeTab) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      void refreshAppData(true);
      return;
    }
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

  const handleOpenPostTrip = (initialDate?: Date) => {
    if (user.active_mode !== 'DRIVER') return;
    if (!user.can_drive) {
      setActiveTab('profile');
      setBanner({
        type: 'success',
        text: 'Add your vehicle details in Profile to start posting carpool trips.',
      });
      return;
    }
    if (!demoEnabled && !user.driver_verified) {
      setActiveTab('profile');
      setBanner({
        type: 'error',
        text: "Driver's license verification is required before posting live trips. Submit your LTO license photo in Profile -> Verification Center.",
      });
      return;
    }
    setCreateModalDateSeed(initialDate instanceof Date && !Number.isNaN(initialDate.getTime()) ? initialDate : null);
    setShowCreateModal(true);
  };

  const isDriverLockInActive = Boolean(isDriverMode && liveDriven && !driverLockInMinimized);

  return (
    <>
    <div className="flex min-h-dvh min-w-0 flex-col overflow-x-clip bg-paper">
      {!isDriverLockInActive && (
        <Navbar
          activeTab={activeTab}
          liveRideCount={liveRideCount}
          upcomingCount={upcomingCount}
          unreadChatCount={totalUnreadChats}
          isRefreshing={isRefreshing}
          onSelectTab={handleSelectTopTab}
          onCenterAction={handleOpenPostTrip}
          onSwitchMode={handleSwitchMode}
          onOpenDemoControls={() => setDemoDrawerOpen(true)}
        />
      )}

      <NetworkStatusPill />

      {isDriverLockInActive && liveDriven && (
        <Suspense fallback={null}>
          <ActiveDriveView
            tripId={liveDriven.id}
            unreadChatCount={unreadChatByTrip[liveDriven.id] || 0}
            onClearUnreadChat={handleMarkTripRead}
            onMinimize={() => setDriverLockInMinimized(true)}
            onTripCompleted={async (summary) => {
              setCompletedTripSummary(summary);
              setDriverLockInMinimized(false);
              await Promise.all([loadTripsAndBookings(), refreshUser()]);
            }}
          />
        </Suspense>
      )}

      {completedTripSummary && (
        <TripCompletionSheet
          trip={completedTripSummary.trip}
          completedBookings={completedTripSummary.bookings}
          totalTicketsEarned={completedTripSummary.totalTickets}
          totalPayoutPhp={completedTripSummary.totalPhp}
          onDone={async () => {
            setCompletedTripSummary(null);
            await Promise.all([loadTripsAndBookings(), refreshUser()]);
            setActiveTab('home');
          }}
          onOpenWallet={async () => {
            setCompletedTripSummary(null);
            await Promise.all([loadTripsAndBookings(), refreshUser()]);
            setActiveTab('wallet');
          }}
        />
      )}

      {livePopupTrip && !isDriverLockInActive && (
        <LiveRidePopup
          liveTrip={livePopupTrip}
          booking={liveBooking}
          isDriver={livePopupTrip.driver_id === user.id}
          hideFloatingCard={
            activeTab === 'messages' ||
            (activeTab === 'activity' &&
              activitySubTab === 'live' &&
              selectedTripId === livePopupTrip.id)
          }
          onOpenInActivity={openTripWorkspace}
          onResumeActiveDrive={
            livePopupTrip.driver_id === user.id
              ? () => setDriverLockInMinimized(false)
              : undefined
          }
          onOpenChat={(tripId) => handleOpenChatDrawer(tripId)}
          onTripUpdated={async () => {
            await Promise.all([loadTripsAndBookings(), refreshUser()]);
          }}
        />
      )}

      <PullToRefresh
        onRefresh={() => refreshAppData(true)}
        disabled={isDriverLockInActive || activeTab === 'about'}
      >
        <main className="mx-auto w-full min-w-0 max-w-7xl flex-1 px-4 pb-32 pt-5 sm:px-6 sm:pt-6 md:pb-20 lg:px-8">
          <div key={activeTab} className="min-w-0 animate-fade-in">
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
              onStartTrip={handleStartTrip}
              onOpenActiveDrive={() => setDriverLockInMinimized(false)}
            />
          )}

          {activeTab === 'explore' && !isDriverMode && (
            <RideExploreView
              trips={trips}
              loading={tripsLoading}
              currentUserId={user.id}
              riderTicketBalance={user.ticket_balance}
              isDriverMode={isDriverMode}
              initialSearchQuery={exploreSearchSeed}
              initialDirectionFilter={exploreDirectionSeed}
              onPostTrip={handleOpenPostTrip}
              onBook={handleBookSeat}
              onOpenTripWorkspace={openTripWorkspace}
            />
          )}

          {activeTab === 'activity' && (
            <ActivityView
              user={user}
              loading={tripsLoading}
              refreshSignal={refreshTick}
              allTrips={trips}
              myDrivenTrips={myDrivenTripsList}
              myBookings={myBookings}
              selectedTripId={selectedTripId}
              subTab={activitySubTab}
              onSubTabChange={setActivitySubTab}
              onSelectTrip={setSelectedTripId}
              onOpenTripWorkspace={openTripWorkspace}
              onPostTrip={handleOpenPostTrip}
              onGoExplore={() => setActiveTab(isDriverMode ? 'home' : 'explore')}
              onRefresh={async () => {
                await refreshAppData(true);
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

          {activeTab === 'messages' && (
            <MessagesView
              selectedTripId={selectedChatTripId}
              unreadByTrip={unreadChatByTrip}
              refreshSignal={refreshTick}
              canDrive={Boolean(user.can_drive || user.active_mode === 'DRIVER')}
              onSelectTrip={setSelectedChatTripId}
              onMarkTripRead={handleMarkTripRead}
              onOpenTripWorkspace={openTripWorkspace}
              onGoExplore={() => setActiveTab('explore')}
              onPostTrip={handleOpenPostTrip}
            />
          )}

          <Suspense fallback={<LazyViewFallback />}>
            {activeTab === 'wallet' && <WalletDashboard refreshSignal={refreshTick} />}
            {activeTab === 'admin' && isAdmin && <AdminDispensingView refreshSignal={refreshTick} />}
            {activeTab === 'profile' && (
              <ProfileSettings
                refreshSignal={refreshTick}
                onOpenDemoControls={() => setDemoDrawerOpen(true)}
                onOpenLegal={(tab) => setLegalTab(tab)}
              />
            )}
            {activeTab === 'help' && (
              <HelpSupportView
                onOpenGuidelines={() => setGuidelinesOpen(true)}
                onOpenAbout={() => setActiveTab('about')}
                onOpenLegal={(tab) => setLegalTab(tab)}
              />
            )}
            {activeTab === 'about' && (
              <AboutView
                isAuthenticated
                isDriverMode={isDriverMode}
                onPrimaryAction={() => (isDriverMode ? handleOpenPostTrip() : setActiveTab('explore'))}
                onOpenLegal={(tab) => setLegalTab(tab)}
              />
            )}
          </Suspense>
        </div>
      </main>
      </PullToRefresh>

      <ModeSwitchOverlay targetMode={switchingMode} />

      <CommunityGuidelinesModal
        open={guidelinesOpen}
        onClose={() => setGuidelinesOpen(false)}
      />

      <LegalDocumentModal
        open={legalTab !== null}
        initialTab={legalTab ?? 'terms'}
        onClose={() => setLegalTab(null)}
      />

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
        <Suspense fallback={null}>
          <CreateTripModal
            initialDate={createModalDateSeed}
            onClose={() => {
              setShowCreateModal(false);
              setCreateModalDateSeed(null);
            }}
            onCreated={loadTripsAndBookings}
          />
        </Suspense>
      )}

      {editingTrip && (
        <Suspense fallback={null}>
          <EditTripModal
            trip={editingTrip}
            onClose={() => setEditingTrip(null)}
            onSaved={async (msg) => {
              setBanner({ type: 'success', text: msg });
              await Promise.all([loadTripsAndBookings(), refreshUser()]);
            }}
          />
        </Suspense>
      )}

      {demoDrawerOpen && (
        <Suspense fallback={null}>
          <DemoControlDrawer
            open={demoDrawerOpen}
            activeTripId={liveDriven?.id || livePopupTrip?.id || activeDrivenTrips[0]?.id || null}
            onClose={() => setDemoDrawerOpen(false)}
            onSwitchRole={handleSwitchMode}
            onNotice={(text) => setBanner({ type: 'success', text })}
            onRefreshData={async () => {
              await Promise.all([loadTripsAndBookings(), refreshUser()]);
            }}
          />
        </Suspense>
      )}

      {banner && (
        <Toast
          key={banner.text}
          type={banner.type}
          text={banner.text}
          raised={Boolean(
            livePopupTrip &&
              activeTab !== 'messages' &&
              !(activeTab === 'activity' && activitySubTab === 'live' && selectedTripId === livePopupTrip.id)
          )}
          onClose={() => setBanner(null)}
        />
      )}
    </div>
    <SignInTransitionOverlay
      stage={activeSignInStage}
      firstName={signInFirstName}
      activeMode={user.active_mode}
    />
    </>
  );
}
