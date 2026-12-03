import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, Marker, Polyline, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Crosshair,
  Delete,
  ExternalLink,
  KeyRound,
  MapPin,
  MessageSquare,
  Minimize2,
  Navigation,
  Play,
  Radio,
  Send,
  ShieldAlert,
  Square,
  Star,
  UserCheck,
  UserX,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  LiveEtaSummary,
  LiveLocation,
  MAPUA_INTRAMUROS_COORDS,
  Trip,
  TripBookingItem,
} from '../types';
import { apiRequest } from '../services/api';
import { fetchRoadRoute, haversineKm } from '../services/geo';
import { useLiveDriverRoute } from '../hooks/useLiveDriverRoute';
import { getTrackingSocket, joinTripRoom, leaveTripRoom } from '../services/socket';
import { useAuth } from '../context/AuthContext';
import { useDemoMode } from '../context/DemoModeContext';
import {
  BaseTiles,
  FollowCarController,
  SmoothCarMarker,
  campusIcon,
  liveRiderIcon,
  routeStyles,
  startIcon,
  stopIcon,
} from './MapKit';
import { SwipeToComplete } from './SwipeToComplete';
import { RideSafetySheet } from './RideSafetySheet';
import { TicketBadge } from './TicketBadge';
import { Pill, SheetHandle, Spinner, btn } from './ui';
import { TripChatMessage } from './TripChatPanel';

export interface CompletedTripSummary {
  trip: Trip;
  bookings: TripBookingItem[];
  totalTickets: number;
  totalPhp: number;
}

interface ActiveDriveViewProps {
  tripId: string;
  unreadChatCount: number;
  onClearUnreadChat: (tripId: string) => void;
  onMinimize: () => void;
  onTripCompleted: (summary: CompletedTripSummary) => Promise<void>;
}

function safeVibrate(pattern: number | number[]): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  const activation = (navigator as Navigator & { userActivation?: { hasBeenActive?: boolean } }).userActivation;
  if (activation && !activation.hasBeenActive) return;
  try {
    navigator.vibrate(pattern);
  } catch {
    // ignore
  }
}

const QUICK_DRIVER_REPLIES = [
  { id: 'omw', label: 'On my way', text: 'On my way now!' },
  { id: '5min', label: '5 mins away', text: '5 mins away from your pick-up stop.' },
  {
    id: 'arrived',
    label: 'At pick-up — hazard lights on',
    text: 'At pick-up — hazard lights on. Look for my car curbside!',
    startsWaitTimer: true,
  },
  { id: 'traffic', label: 'Traffic ahead (+5m)', text: 'Manila traffic is slow ahead — adding about 5 mins.' },
] as const;

function FitRouteOnce({ coords }: { coords: [number, number][] }) {
  const map = useMap();
  const fittedRef = useRef(false);
  useEffect(() => {
    if (!fittedRef.current && coords.length >= 2) {
      map.fitBounds(L.latLngBounds(coords), {
        paddingTopLeft: [72, 130],
        paddingBottomRight: [56, 290],
        maxZoom: 14,
      });
      fittedRef.current = true;
    }
  }, [coords, map]);
  return null;
}

function getNavigationUrls(lat: number, lng: number, label: string) {
  const q = encodeURIComponent(label);
  return {
    google: `https://www.google.com/maps/dir/?api=1&destination=${lat.toFixed(6)},${lng.toFixed(6)}&travelmode=driving`,
    waze: `https://waze.com/ul?ll=${lat.toFixed(6)},${lng.toFixed(6)}&navigate=yes`,
    apple: `https://maps.apple.com/?daddr=${lat.toFixed(6)},${lng.toFixed(6)}&q=${q}&dirflg=d`,
  };
}

function formatWaitClock(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export const ActiveDriveView: React.FC<ActiveDriveViewProps> = ({
  tripId,
  unreadChatCount,
  onClearUnreadChat,
  onMinimize,
  onTripCompleted,
}) => {
  const { user } = useAuth();
  const { demoEnabled, simState, startDriveSim, stopDriveSim, setSimSpeed } = useDemoMode();

  const [trip, setTrip] = useState<Trip | null>(null);
  const [loading, setLoading] = useState(true);
  const [routeLatLngs, setRouteLatLngs] = useState<[number, number][]>([]);
  const [liveLocations, setLiveLocations] = useState<Record<string, LiveLocation>>({});
  const [campusEta, setCampusEta] = useState<LiveEtaSummary | null>(null);
  const [pickupEtas, setPickupEtas] = useState<Record<string, LiveEtaSummary>>({});

  // Map & GPS controls
  const [followCar, setFollowCar] = useState(true);
  const [recenterSignal, setRecenterSignal] = useState(0);
  const [sharingGps, setSharingGps] = useState(false);
  const watchIdRef = useRef<number | null>(null);

  // Driver QoL controls (Wake Lock, Audio/Haptic, Wait Timer, Geofence Nudge)
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [wakeLocked, setWakeLocked] = useState(false);
  const [safetyOpen, setSafetyOpen] = useState(false);
  const [waitTimerSeconds, setWaitTimerSeconds] = useState<number | null>(null);
  const [waitTimerStopId, setWaitTimerStopId] = useState<string | null>(null);
  const [proximityBanner, setProximityBanner] = useState<string | null>(null);
  const lastProximityKeyRef = useRef<string | null>(null);

  // Sheet & action states
  const [sheetExpanded, setSheetExpanded] = useState(false);
  const [navChooserOpen, setNavChooserOpen] = useState(false);
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [quickToast, setQuickToast] = useState<string | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);

  // Chat Drawer inside Active Drive
  const [chatOpen, setChatOpen] = useState(false);
  const [messages, setMessages] = useState<TripChatMessage[]>([]);
  const [chatDraft, setChatDraft] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Arrival PIN Verification Keypad
  const [pinSheetOpen, setPinSheetOpen] = useState(false);
  const [pinValues, setPinValues] = useState<Record<string, string>>({});
  const [focusedBookingId, setFocusedBookingId] = useState<string | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);
  const [completing, setCompleting] = useState(false);

  const loadTripDetails = useCallback(async () => {
    try {
      const res = await apiRequest<{ trip: Trip }>(`/trips/${tripId}`);
      setTrip(res.trip);
      if (res.trip.eta) setCampusEta(res.trip.eta);

      const locMap: Record<string, LiveLocation> = {};
      for (const l of res.trip.live_locations || []) {
        locMap[l.user_id] = l;
      }
      setLiveLocations(locMap);

      if (res.trip.route_geojson?.coordinates && res.trip.route_geojson.coordinates.length >= 2) {
        setRouteLatLngs(res.trip.route_geojson.coordinates.map(([lng, lat]) => [lat, lng]));
      } else {
        const wps = [
          { lat: res.trip.origin_lat, lng: res.trip.origin_lng },
          ...res.trip.pickup_points.map((p) => ({ lat: p.lat, lng: p.lng })),
          { lat: res.trip.destination_lat, lng: res.trip.destination_lng },
        ];
        fetchRoadRoute(wps).then((road) => {
          if (road.coordinates.length >= 2) {
            setRouteLatLngs(road.coordinates);
          } else {
            setRouteLatLngs(wps.map((w) => [w.lat, w.lng]));
          }
        });
      }
    } catch (err) {
      setActionErr((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [tripId]);

  const loadMessages = useCallback(async () => {
    try {
      const res = await apiRequest<{ messages: TripChatMessage[] }>(`/chat/${tripId}`);
      setMessages(res.messages || []);
    } catch {
      // ignore quietly
    }
  }, [tripId]);

  useEffect(() => {
    void loadTripDetails();
    void loadMessages();
  }, [loadTripDetails, loadMessages]);

  // Screen Wake Lock while Active Drive Mode is active
  useEffect(() => {
    let sentinel: { release: () => Promise<void> } | null = null;
    let active = true;

    const requestLock = async () => {
      try {
        const nav = navigator as Navigator & {
          wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
        };
        if (nav.wakeLock && document.visibilityState === 'visible') {
          sentinel = await nav.wakeLock.request('screen');
          if (active) setWakeLocked(true);
        }
      } catch {
        if (active) setWakeLocked(false);
      }
    };

    void requestLock();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void requestLock();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisibility);
      sentinel?.release().catch(() => undefined);
    };
  }, []);

  // Lock body scroll while in full-screen Active Drive Mode
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  // Real-time Socket.IO subscription (works seamlessly for both Live backend and Demo Bus)
  useEffect(() => {
    const socket = getTrackingSocket();
    joinTripRoom(tripId);

    const onSnapshot = (locs: LiveLocation[]) => {
      const scoped = locs.filter((l) => l.trip_id === tripId);
      if (locs.length > 0 && scoped.length === 0) return;
      const next: Record<string, LiveLocation> = {};
      for (const l of scoped) next[l.user_id] = l;
      setLiveLocations(next);
    };

    const onLocation = (loc: LiveLocation) => {
      if (loc.trip_id !== tripId) return;
      setLiveLocations((prev) => ({ ...prev, [loc.user_id]: loc }));
    };

    const onEta = (payload: {
      tripId: string;
      campusEta: LiveEtaSummary;
      pickupEtas: Record<string, LiveEtaSummary>;
    }) => {
      if (payload.tripId !== tripId) return;
      setCampusEta(payload.campusEta);
      setPickupEtas(payload.pickupEtas || {});
    };

    const onTripSync = (payload?: { tripId?: string }) => {
      if (payload?.tripId && payload.tripId !== tripId) return;
      void loadTripDetails();
    };

    const onChatMessage = (msg: TripChatMessage) => {
      if (msg.trip_id !== tripId) return;
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      if (msg.sender_id !== user?.id && soundEnabled) {
        safeVibrate(25);
      }
    };

    const onReconnect = () => {
      joinTripRoom(tripId);
      void loadTripDetails();
    };

    socket.on('connect', onReconnect);
    socket.on('trip:locations_snapshot', onSnapshot);
    socket.on('location:broadcast', onLocation);
    socket.on('eta:update', onEta);
    socket.on('booking:updated', onTripSync);
    socket.on('trip:updated', onTripSync);
    socket.on('trip:status', onTripSync);
    socket.on('chat:message', onChatMessage);

    return () => {
      leaveTripRoom(tripId);
      socket.off('connect', onReconnect);
      socket.off('trip:locations_snapshot', onSnapshot);
      socket.off('location:broadcast', onLocation);
      socket.off('eta:update', onEta);
      socket.off('booking:updated', onTripSync);
      socket.off('trip:updated', onTripSync);
      socket.off('trip:status', onTripSync);
      socket.off('chat:message', onChatMessage);
    };
  }, [tripId, loadTripDetails, user?.id, soundEnabled]);

  useEffect(() => {
    if (!chatOpen && !pinSheetOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (pinSheetOpen) setPinSheetOpen(false);
        else if (chatOpen) setChatOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [chatOpen, pinSheetOpen]);

  useEffect(() => {
    if (chatOpen) {
      onClearUnreadChat(tripId);
      window.setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    }
  }, [chatOpen, messages.length, tripId, onClearUnreadChat]);

  // Curbside 3-minute wait timer tick
  useEffect(() => {
    if (waitTimerSeconds === null) return;
    const t = window.setInterval(() => {
      setWaitTimerSeconds((s) => (s === null ? null : s + 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [waitTimerSeconds !== null]);

  // Clean up browser geolocation watch on unmount
  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  const passengers = useMemo(
    () => (trip?.bookings || []).filter((b) => b.status === 'CONFIRMED' || b.status === 'BOARDED'),
    [trip?.bookings]
  );
  const waitingBookings = useMemo(
    () => passengers.filter((b) => b.status === 'CONFIRMED'),
    [passengers]
  );
  const boardedBookings = useMemo(
    () => passengers.filter((b) => b.status === 'BOARDED'),
    [passengers]
  );

  const nextStop = useMemo(() => {
    if (!trip) return null;
    return (
      trip.pickup_points.find((stop) => waitingBookings.some((b) => b.pickup_point_id === stop.id)) ??
      null
    );
  }, [trip, waitingBookings]);

  const ridersAtNextStop = useMemo(() => {
    if (!nextStop) return [];
    return waitingBookings.filter((b) => b.pickup_point_id === nextStop.id);
  }, [nextStop, waitingBookings]);

  // Reset wait timer & stale arrival banner automatically when nextStop advances
  useEffect(() => {
    setProximityBanner(null);
    if (waitTimerStopId && nextStop?.id !== waitTimerStopId) {
      setWaitTimerSeconds(null);
      setWaitTimerStopId(null);
    }
  }, [nextStop?.id, waitTimerStopId]);

  const liveDriver = useMemo(
    () => Object.values(liveLocations).find((l) => l.role === 'DRIVER') ?? null,
    [liveLocations]
  );

  const { activeCoords: liveRouteLatLngs } = useLiveDriverRoute({
    trip,
    plannedCoords: routeLatLngs,
    liveDriver,
    fastMode: demoEnabled && simState.speed === 2,
  });

  const carPos: [number, number] = useMemo(() => {
    if (liveDriver) return [liveDriver.lat, liveDriver.lng];
    if (trip) return [trip.origin_lat, trip.origin_lng];
    return MAPUA_INTRAMUROS_COORDS;
  }, [liveDriver, trip]);

  // Show pulsing green pins only for riders still waiting curbside (boarded riders are inside the car)
  const waitingRiderIds = useMemo(
    () => new Set(waitingBookings.map((b) => b.rider_id)),
    [waitingBookings]
  );
  const liveRiderMarkers = useMemo(
    () =>
      Object.values(liveLocations).filter(
        (loc) => loc.role !== 'DRIVER' && (waitingRiderIds.size === 0 ? false : waitingRiderIds.has(loc.user_id))
      ),
    [liveLocations, waitingRiderIds]
  );

  // 150m Geofence Arrival Nudge
  useEffect(() => {
    if (!trip || !liveDriver) return;
    const target = nextStop
      ? {
          key: `stop:${nextStop.id}`,
          lat: nextStop.lat,
          lng: nextStop.lng,
          text: `Arriving at ${nextStop.label} — tap Mark Picked Up once riders board.`,
        }
      : {
          key: `campus:${trip.id}`,
          lat: MAPUA_INTRAMUROS_COORDS[0],
          lng: MAPUA_INTRAMUROS_COORDS[1],
          text: 'Approaching Mapúa Intramuros — slide below to complete & claim tickets.',
        };

    const distKm = haversineKm(liveDriver.lat, liveDriver.lng, target.lat, target.lng);
    if (distKm <= 0.2 && lastProximityKeyRef.current !== target.key) {
      lastProximityKeyRef.current = target.key;
      setProximityBanner(target.text);
      if (soundEnabled) {
        safeVibrate([30, 60, 30]);
      }
      if (proximityTimerRef.current) window.clearTimeout(proximityTimerRef.current);
      proximityTimerRef.current = window.setTimeout(() => setProximityBanner(null), 6500);
    }
  }, [liveDriver?.lat, liveDriver?.lng, nextStop, trip, soundEnabled]);

  const proximityTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const lastGpsEmitRef = useRef<{ at: number; lat: number; lng: number } | null>(null);

  useEffect(() => {
    return () => {
      if (proximityTimerRef.current) window.clearTimeout(proximityTimerRef.current);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const showToast = (msg: string) => {
    setQuickToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setQuickToast(null), 2600);
  };

  const toggleRealGps = () => {
    if (sharingGps) {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      lastGpsEmitRef.current = null;
      setSharingGps(false);
      return;
    }
    if (!navigator.geolocation) {
      setActionErr('Geolocation is not supported on this device.');
      return;
    }
    setActionErr(null);
    const socket = getTrackingSocket();
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const now = Date.now();
        const prev = lastGpsEmitRef.current;
        const movedKm = prev
          ? haversineKm(prev.lat, prev.lng, pos.coords.latitude, pos.coords.longitude)
          : Infinity;
        // Throttle live GPS broadcasts to every 4s or >= 25m movement to avoid mobile battery & server floods
        if (prev && now - prev.at < 4000 && movedKm < 0.025) return;
        lastGpsEmitRef.current = { at: now, lat: pos.coords.latitude, lng: pos.coords.longitude };

        const rawSpeed = pos.coords.speed;
        const safeSpeedKmh =
          typeof rawSpeed === 'number' && Number.isFinite(rawSpeed) && rawSpeed >= 0
            ? Math.round(rawSpeed * 3.6 * 10) / 10
            : undefined;
        const rawHeading = pos.coords.heading;
        const safeHeading =
          typeof rawHeading === 'number' && Number.isFinite(rawHeading) && rawHeading >= 0 && rawHeading <= 360
            ? rawHeading
            : undefined;

        socket.emit('location:update', {
          tripId,
          role: 'DRIVER',
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          heading: safeHeading,
          speedKmh: safeSpeedKmh,
        });
      },
      (err) => {
        if (watchIdRef.current !== null && navigator.geolocation) {
          navigator.geolocation.clearWatch(watchIdRef.current);
          watchIdRef.current = null;
        }
        lastGpsEmitRef.current = null;
        setActionErr(
          err.code === 1
            ? 'Location permission denied. Enable GPS access in your browser settings to broadcast live position.'
            : `GPS unavailable: ${err.message}`
        );
        setSharingGps(false);
      },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 12000 }
    );
    setSharingGps(true);
    showToast('Live GPS broadcasting to riders');
  };

  const handleMarkPickedUp = async (bookingId: string, riderName?: string) => {
    setMarkingId(bookingId);
    setActionErr(null);
    try {
      await apiRequest(`/bookings/${bookingId}/board`, { method: 'POST' });
      safeVibrate(25);
      showToast(`${riderName ? riderName.split(' ')[0] : 'Rider'} marked picked up`);
      await loadTripDetails();
    } catch (err) {
      setActionErr((err as Error).message);
    } finally {
      setMarkingId(null);
    }
  };

  const [confirmNoShowId, setConfirmNoShowId] = useState<string | null>(null);

  const handleMarkNoShow = async (bookingId: string, riderName?: string) => {
    setMarkingId(bookingId);
    setActionErr(null);
    try {
      await apiRequest(`/bookings/${bookingId}/no-show`, { method: 'POST' });
      setConfirmNoShowId(null);
      safeVibrate(20);
      showToast(`${riderName ? riderName.split(' ')[0] : 'Rider'} marked no-show`);
      await loadTripDetails();
    } catch (err) {
      setActionErr((err as Error).message);
    } finally {
      setMarkingId(null);
    }
  };

  const handleBoardAllAtNextStop = async () => {
    if (ridersAtNextStop.length === 0) return;
    setMarkingId('ALL');
    setActionErr(null);
    let boardedCount = 0;
    try {
      for (const b of ridersAtNextStop) {
        await apiRequest(`/bookings/${b.id}/board`, { method: 'POST' });
        boardedCount += 1;
      }
      safeVibrate(30);
      showToast(`All ${ridersAtNextStop.length} riders boarded at ${nextStop?.label}`);
    } catch (err) {
      setActionErr((err as Error).message);
    } finally {
      if (boardedCount > 0) {
        await loadTripDetails();
      }
      setMarkingId(null);
    }
  };

  const sendChatText = async (content: string, startsWaitTimer = false) => {
    const trimmed = content.trim();
    if (!trimmed || sendingChat) return;
    setSendingChat(true);
    setActionErr(null);
    try {
      const res = await apiRequest<{ message: TripChatMessage }>(`/chat/${tripId}`, {
        method: 'POST',
        body: JSON.stringify({ message: trimmed }),
      });
      setMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
      );
      setChatDraft('');
      if (startsWaitTimer && nextStop) {
        setWaitTimerStopId(nextStop.id);
        setWaitTimerSeconds(0);
      }
      showToast('Sent to Trip Chat');
    } catch (err) {
      setActionErr((err as Error).message);
    } finally {
      setSendingChat(false);
    }
  };

  const unconfirmedRiders = passengers.filter((b) => !b.rider_confirmed);

  const executeTripCompletion = async (pins: Record<string, string>) => {
    if (!trip) return;
    setCompleting(true);
    setPinError(null);
    setActionErr(null);
    try {
      await apiRequest(`/trips/${trip.id}/complete`, {
        method: 'POST',
        body: JSON.stringify({ pins }),
      });
      const totalTickets = passengers.reduce((s, b) => s + b.tickets_escrowed, 0);
      const totalPhp = passengers.reduce((s, b) => s + (b.payout_php || 0), 0);
      setPinSheetOpen(false);
      await onTripCompleted({
        trip,
        bookings: passengers,
        totalTickets,
        totalPhp,
      });
    } catch (err) {
      const msg = (err as Error).message;
      if (pinSheetOpen) setPinError(msg);
      else setActionErr(msg);
    } finally {
      setCompleting(false);
    }
  };

  const handleSwipeCompleteTriggered = () => {
    if (unconfirmedRiders.length > 0) {
      setPinError(null);
      setFocusedBookingId(unconfirmedRiders[0]?.id ?? null);
      setPinSheetOpen(true);
      return;
    }
    void executeTripCompletion({});
  };

  const appendPinDigit = (digit: string) => {
    const targetId = focusedBookingId ?? unconfirmedRiders[0]?.id;
    if (!targetId) return;
    setPinError(null);
    setPinValues((prev) => {
      const curr = prev[targetId] || '';
      if (curr.length >= 4) return prev;
      const nextVal = curr + digit;
      if (nextVal.length === 4) {
        const nextUnfilled = unconfirmedRiders.find(
          (r) => r.id !== targetId && (prev[r.id] || '').length < 4
        );
        if (nextUnfilled) setFocusedBookingId(nextUnfilled.id);
      }
      return { ...prev, [targetId]: nextVal };
    });
  };

  const backspacePin = () => {
    const targetId = focusedBookingId ?? unconfirmedRiders[0]?.id;
    if (!targetId) return;
    setPinValues((prev) => ({
      ...prev,
      [targetId]: (prev[targetId] || '').slice(0, -1),
    }));
  };

  // Compute current mission header values
  const activeNavTarget = nextStop
    ? { lat: nextStop.lat, lng: nextStop.lng, label: nextStop.label }
    : {
        lat: MAPUA_INTRAMUROS_COORDS[0],
        lng: MAPUA_INTRAMUROS_COORDS[1],
        label: 'Mapúa University Intramuros',
      };

  const missionHeadline = nextStop
    ? `En Route to Stop ${nextStop.sequence_order} · ${nextStop.label}`
    : 'Heading to Mapúa Intramuros';

  const currentLegEtaMin = nextStop
    ? pickupEtas[nextStop.id]?.driverToPickupMinutes ?? nextStop.estimated_offset_minutes
    : campusEta?.driverToCampusMinutes ?? Math.max(5, Math.round(((trip?.distance_km || 8) / 22) * 60));

  const currentLegKm = nextStop
    ? pickupEtas[nextStop.id]?.driverToPickupKm ??
      haversineKm(carPos[0], carPos[1], nextStop.lat, nextStop.lng)
    : campusEta?.driverToCampusKm ??
      haversineKm(carPos[0], carPos[1], MAPUA_INTRAMUROS_COORDS[0], MAPUA_INTRAMUROS_COORDS[1]);

  const totalEscrowPhp = passengers.reduce((s, b) => s + (b.payout_php || 0), 0);
  const navUrls = getNavigationUrls(activeNavTarget.lat, activeNavTarget.lng, activeNavTarget.label);

  return (
    <div
      className="fixed inset-0 z-[60] flex flex-col overflow-hidden bg-paper text-hig-label"
      role="region"
      aria-label="Active Drive En-Route Mode"
    >
      {/* Full-Bleed Primary Interactive Map Canvas */}
      <div className="absolute inset-0 z-0">
        {loading || !trip ? (
          <div className="flex h-full w-full items-center justify-center bg-paper">
            <div className="flex items-center gap-2.5 text-sm font-medium text-slate-500">
              <Spinner className="h-5 w-5" />
              Loading Active Drive…
            </div>
          </div>
        ) : (
          <MapContainer
            center={carPos}
            zoom={14}
            zoomControl={false}
            scrollWheelZoom
            className="h-full w-full"
          >
            <BaseTiles />
            <FitRouteOnce coords={routeLatLngs} />
            <FollowCarController
              position={carPos}
              enabled={followCar}
              recenterSignal={recenterSignal}
              onUserDrag={() => setFollowCar(false)}
            />

            {routeLatLngs.length >= 2 && (
              <Polyline positions={routeLatLngs} pathOptions={routeStyles.planned} />
            )}
            {liveRouteLatLngs.length >= 2 && (
              <>
                <Polyline positions={liveRouteLatLngs} pathOptions={routeStyles.casing} />
                <Polyline positions={liveRouteLatLngs} pathOptions={routeStyles.line} />
              </>
            )}

            <Marker position={[trip.origin_lat, trip.origin_lng]} icon={startIcon}>
              <Popup>
                <strong>Start:</strong> {trip.origin_name}
              </Popup>
            </Marker>

            {trip.pickup_points.map((stop, idx) => {
              const stopRiders = passengers.filter((b) => b.pickup_point_id === stop.id);
              const waitingSeats = stopRiders
                .filter((b) => b.status === 'CONFIRMED')
                .reduce((s, b) => s + b.seats_booked, 0);
              const allBoardedHere = stopRiders.length > 0 && waitingSeats === 0;
              return (
                <Marker
                  key={stop.id}
                  position={[stop.lat, stop.lng]}
                  icon={stopIcon(idx + 1, {
                    waitingCount: waitingSeats,
                    isNext: nextStop?.id === stop.id,
                    completed: allBoardedHere,
                  })}
                  zIndexOffset={nextStop?.id === stop.id ? 400 : 200}
                >
                  <Popup>
                    <div className="space-y-1 text-xs">
                      <strong>
                        Stop {idx + 1}: {stop.label}
                      </strong>
                      <div className="opacity-75">{stop.address}</div>
                      {stopRiders.length > 0 && (
                        <div className="border-t border-slate-200/40 pt-1">
                          {stopRiders.map((r) => (
                            <div key={r.id}>
                              {r.rider_name} · {r.seats_booked} seat(s) ({r.status === 'BOARDED' ? 'Picked up' : 'Waiting'})
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </Popup>
                </Marker>
              );
            })}

            <Marker position={MAPUA_INTRAMUROS_COORDS} icon={campusIcon}>
              <Popup>
                <strong>Mapúa University Intramuros</strong>
                <br />
                658 Muralla St, Intramuros, Manila
              </Popup>
            </Marker>

            {/* Pulsing green live passenger markers */}
            {liveRiderMarkers.map((loc) => (
              <Marker
                key={loc.user_id}
                position={[loc.lat, loc.lng]}
                icon={liveRiderIcon(loc.full_name)}
                zIndexOffset={520}
              >
                <Popup>
                  <div className="text-xs">
                    <strong>{loc.full_name}</strong> · Live Passenger Pin
                    <br />
                    Updated {new Date(loc.updated_at).toLocaleTimeString()}
                  </div>
                </Popup>
              </Marker>
            ))}

            {/* Heading-rotated smoothly gliding Driver vehicle */}
            <SmoothCarMarker
              position={carPos}
              heading={liveDriver?.heading ?? null}
              driverName={trip.driver_name}
              updatedAt={liveDriver?.updated_at ?? new Date().toISOString()}
              durationMs={simState.speed === 2 ? 380 : 800}
            />
          </MapContainer>
        )}
      </div>

      {/* Top Frosted Liquid Glass Mission Bar (NO transform animation on ancestor to preserve backdrop blur) */}
      <header className="pointer-events-none relative z-20 mx-auto w-full max-w-2xl px-3 pt-[max(12px,env(safe-area-inset-top))] sm:px-4">
        <div className="hig-glass pointer-events-auto flex items-center justify-between gap-2.5 rounded-[22px] px-3.5 py-2.5">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#34C759] to-[#0D9488] text-white shadow-[0_4px_12px_rgba(16,185,129,0.35)]">
              <Navigation className="h-[18px] w-[18px]" strokeWidth={2.2} />
              <span className="live-dot absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-[#30D158] ring-2 ring-white dark:ring-[#1C1C1E]" />
            </span>

            <div className="min-w-0 flex-1">
              <div className="truncate font-display text-[15px] font-bold leading-tight tracking-[-0.015em] text-hig-label sm:text-[16px]">
                {missionHeadline}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] font-semibold tabular-nums text-slate-600 dark:text-[#AEAEB2]">
                <span className="text-emerald-700 dark:text-[#30D158]">
                  {currentLegEtaMin} min
                </span>
                <span aria-hidden>·</span>
                <span>{currentLegKm} km left</span>
                <span aria-hidden>·</span>
                <span>
                  {boardedBookings.length}/{passengers.length} aboard
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onMinimize}
            aria-label="Minimize Active Drive"
            title="Minimize to Live Activity pill"
            className="inline-flex min-h-[48px] min-w-[48px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[var(--hig-separator)] bg-white/80 px-3 text-[13px] font-semibold text-hig-label shadow-sm transition hover:bg-white active:scale-[0.96] dark:bg-white/10 dark:hover:bg-white/15 sm:px-3.5"
          >
            <Minimize2 className="h-4 w-4" />
            <span className="hidden sm:inline">Minimize</span>
          </button>
        </div>

        {/* Compact Map Utility Pill Row below Mission Bar */}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={toggleRealGps}
              className={`hig-glass-sub pointer-events-auto inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-[12px] font-semibold transition active:scale-[0.96] ${
                sharingGps
                  ? 'text-emerald-700 dark:text-[#30D158]'
                  : 'text-hig-label'
              }`}
            >
              <Radio className={`h-3.5 w-3.5 ${sharingGps ? 'text-emerald-500' : 'text-slate-500'}`} />
              {sharingGps ? 'GPS Live' : 'Share GPS'}
            </button>

            {(demoEnabled || import.meta.env.DEV) && trip && (
              <div className="hig-glass-sub pointer-events-auto inline-flex items-center rounded-full p-0.5">
                <button
                  type="button"
                  onClick={() => {
                    if (simState.running && simState.tripId === trip.id) {
                      stopDriveSim();
                    } else {
                      void startDriveSim(trip.id);
                    }
                  }}
                  className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold text-hig-label transition hover:bg-black/5 dark:hover:bg-white/10"
                >
                  {simState.running && simState.tripId === trip.id ? (
                    <>
                      <Square className="h-3 w-3 fill-current text-hig-accent" />
                      Pause Sim
                    </>
                  ) : (
                    <>
                      <Play className="h-3 w-3 fill-current text-emerald-500" />
                      Simulate Drive
                    </>
                  )}
                </button>
                {simState.running && simState.tripId === trip.id && (
                  <button
                    type="button"
                    onClick={() => setSimSpeed(simState.speed === 1 ? 2 : 1)}
                    className="mr-0.5 inline-flex min-h-[36px] cursor-pointer items-center rounded-full bg-hig-accent-tint px-2.5 font-mono text-[11px] font-bold text-hig-accent"
                  >
                    {simState.speed}×
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {!followCar && (
              <button
                type="button"
                onClick={() => {
                  setFollowCar(true);
                  setRecenterSignal((n) => n + 1);
                }}
                className="hig-glass-sub pointer-events-auto inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-[12px] font-semibold text-hig-label transition active:scale-[0.96]"
              >
                <Crosshair className="h-3.5 w-3.5 text-hig-accent" />
                Re-center
              </button>
            )}

            <button
              type="button"
              onClick={() => setSoundEnabled((v) => !v)}
              aria-label={soundEnabled ? 'Mute driving haptics' : 'Unmute driving haptics'}
              title={wakeLocked ? 'Screen Wake Lock active' : 'Driving alerts'}
              className="hig-glass-sub pointer-events-auto inline-flex h-[44px] w-[44px] cursor-pointer items-center justify-center rounded-full text-hig-label transition active:scale-[0.95]"
            >
              {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4 text-slate-400" />}
            </button>
          </div>
        </div>

        {/* Geofence Arrival Nudge / Quick Toast */}
        {(proximityBanner || quickToast || actionErr) && (
          <div className="mt-2 flex justify-center">
            <div
              role={actionErr ? 'alert' : 'status'}
              className={`pointer-events-auto max-w-full rounded-[16px] px-4 py-2.5 text-center text-[12.5px] font-semibold leading-snug shadow-hig-sheet ${
                actionErr
                  ? 'border border-rose-500/40 bg-rose-600 text-white'
                  : proximityBanner
                    ? 'border border-amber-400/50 bg-[#1C1C1E] text-[#FFD60A]'
                    : 'border border-emerald-400/40 bg-[#166534] text-white'
              }`}
            >
              {actionErr || proximityBanner || quickToast}
            </div>
          </div>
        )}
      </header>

      {/* Bottom Grab-Style Action Area (Floating Chat FAB + Thumb-Friendly Action Sheet) */}
      <div className="pointer-events-none relative z-20 mx-auto mt-auto flex w-full max-w-2xl flex-col gap-2.5 px-2.5 pb-[max(10px,env(safe-area-inset-bottom))] sm:px-4 sm:pb-4">
        {/* Floating Safety Shield + One-Tap Driver Chat Buttons perched cleanly above the sheet */}
        <div className="flex items-center justify-between px-1">
          <button
            type="button"
            onClick={() => setSafetyOpen(true)}
            aria-label="Open Ride Safety Toolkit"
            className="hig-glass pointer-events-auto inline-flex h-[52px] cursor-pointer items-center gap-2 rounded-full px-4 font-semibold text-rose-700 transition active:scale-[0.95] dark:text-[#FF6961]"
          >
            <ShieldAlert className="h-5 w-5" strokeWidth={2.2} />
            <span className="text-[14px]">Safety</span>
          </button>

          <button
            type="button"
            onClick={() => setChatOpen(true)}
            aria-label={`Open Trip Chat${unreadChatCount > 0 ? ` (${unreadChatCount} unread)` : ''}`}
            className="hig-glass pointer-events-auto relative inline-flex h-[54px] cursor-pointer items-center gap-2 rounded-full px-4 font-semibold text-hig-label transition active:scale-[0.95]"
          >
            <MessageSquare className="h-5 w-5 text-hig-accent" strokeWidth={2.2} />
            <span className="text-[14px]">Chat</span>
            {unreadChatCount > 0 && (
              <span className="flex h-6 min-w-[24px] items-center justify-center rounded-full bg-hig-accent-fill px-1.5 font-mono text-[11px] font-bold text-white shadow-sm">
                {unreadChatCount > 9 ? '9+' : unreadChatCount}
              </span>
            )}
          </button>
        </div>

        {/* Bottom Grab-Style Elevated Sheet */}
        {trip && (
          <section
            aria-label="Current drive mission controls"
            className="pointer-events-auto flex max-h-[56dvh] flex-col overflow-hidden rounded-[26px] border border-[var(--hig-separator)] bg-hig-elevated/95 shadow-hig-sheet backdrop-blur-xl"
          >
            {/* Grabber + Expand Manifest Toggle */}
            <button
              type="button"
              onClick={() => setSheetExpanded((v) => !v)}
              aria-expanded={sheetExpanded}
              className="flex w-full cursor-pointer flex-col items-center gap-1 border-b border-[var(--hig-separator)] px-4 pb-2.5 pt-2 transition hover:bg-surface-2/60"
            >
              <span aria-hidden className="h-1 w-10 rounded-full bg-slate-300 dark:bg-white/25" />
              <div className="flex w-full items-center justify-between text-[12px] font-semibold text-slate-500">
                <span>
                  {nextStop
                    ? `Next Pick-Up · Stop ${nextStop.sequence_order} of ${trip.pickup_points.length}`
                    : 'Final Approach · Mapúa Intramuros'}
                </span>
                <span className="inline-flex items-center gap-1 text-hig-label">
                  {sheetExpanded ? 'Hide Manifest' : `Manifest (${passengers.length})`}
                  {sheetExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
                </span>
              </div>
            </button>

            <div className="flex-1 space-y-3.5 overflow-y-auto p-4">
              {/* Primary Focus Area: Either Next Pick-Up Stop OR Arrival at Mapúa */}
              {nextStop ? (
                <div className="space-y-3">
                  {/* Stop Header + Navigate Shortcut */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-hig-accent-fill font-mono text-[15px] font-bold text-white shadow-sm">
                        {nextStop.sequence_order}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="truncate font-display text-[17px] font-bold leading-snug text-hig-label">
                            {nextStop.label}
                          </h2>
                          {waitTimerSeconds !== null && waitTimerStopId === nextStop.id && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 font-mono text-[11px] font-bold text-amber-800 dark:text-[#FFD60A]">
                              <Clock className="h-3 w-3" />
                              Waiting {formatWaitClock(waitTimerSeconds)}
                            </span>
                          )}
                        </div>
                        <p className="truncate text-[12.5px] text-slate-500">{nextStop.address}</p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setNavChooserOpen((v) => !v)}
                      aria-expanded={navChooserOpen}
                      className="inline-flex min-h-[48px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--hig-separator)] bg-surface-2 px-4 text-[13.5px] font-semibold text-hig-label transition hover:bg-surface-3 active:scale-[0.96]"
                    >
                      <Navigation className="h-4 w-4 text-hig-accent" />
                      Navigate
                    </button>
                  </div>

                  {/* External Navigation App Deep Links */}
                  {navChooserOpen && (
                    <div className="grid grid-cols-3 gap-2 rounded-[16px] border border-[var(--hig-separator)] bg-surface-2 p-2 animate-fade-in">
                      <a
                        href={navUrls.google}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-[12px] bg-hig-elevated px-2 text-[12.5px] font-semibold text-hig-label shadow-sm hover:opacity-90"
                      >
                        Google Maps
                        <ExternalLink className="h-3 w-3 opacity-60" />
                      </a>
                      <a
                        href={navUrls.waze}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-[12px] bg-hig-elevated px-2 text-[12.5px] font-semibold text-hig-label shadow-sm hover:opacity-90"
                      >
                        Waze
                        <ExternalLink className="h-3 w-3 opacity-60" />
                      </a>
                      <a
                        href={navUrls.apple}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-[12px] bg-hig-elevated px-2 text-[12.5px] font-semibold text-hig-label shadow-sm hover:opacity-90"
                      >
                        Apple Maps
                        <ExternalLink className="h-3 w-3 opacity-60" />
                      </a>
                    </div>
                  )}

                  {/* Waiting Riders at Next Stop */}
                  <div className="space-y-2.5">
                    {ridersAtNextStop.map((b) => (
                      <div
                        key={b.id}
                        className="space-y-3 rounded-[18px] border border-[var(--hig-separator)] bg-surface-2 p-3.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="truncate text-[15.5px] font-bold text-hig-label">
                                {b.rider_name || 'Mapúa Rider'}
                              </span>
                              {b.rider_avg_rating != null && (
                                <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-amber-800 dark:text-[#FFD60A]">
                                  <Star className="h-3 w-3 fill-current" />
                                  {b.rider_avg_rating.toFixed(1)}
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 truncate text-[12.5px] text-slate-500">
                              {b.rider_role === 'FACULTY' ? 'Faculty' : 'Student'}
                              {b.rider_department ? ` · ${b.rider_department}` : ''}
                            </div>
                          </div>

                          <div className="flex shrink-0 flex-col items-end gap-1">
                            <TicketBadge color={b.ticket_color} size="sm" />
                            <span className="text-[11.5px] font-semibold tabular-nums text-slate-500">
                              {b.seats_booked} seat{b.seats_booked > 1 ? 's' : ''}
                            </span>
                          </div>
                        </div>

                        <div className="flex min-w-0 items-center gap-2">
                          <button
                            type="button"
                            disabled={markingId !== null}
                            onClick={() => handleMarkPickedUp(b.id, b.rider_name)}
                            className="inline-flex min-h-[50px] min-w-0 flex-1 cursor-pointer items-center justify-center gap-2 rounded-full bg-[#248A3D] px-4 text-[14px] font-bold text-white shadow-[0_6px_16px_rgba(36,138,61,0.32)] transition hover:bg-[#1E7634] active:scale-[0.98] disabled:opacity-50 dark:bg-[#30D158] dark:text-[#04240D] sm:px-5 sm:text-[15px]"
                          >
                            {markingId === b.id ? (
                              <Spinner className="h-4 w-4 shrink-0" />
                            ) : (
                              <UserCheck className="h-5 w-5 shrink-0" />
                            )}
                            <span className="truncate">
                              Mark {b.rider_name ? b.rider_name.split(' ')[0] : 'Rider'} Picked Up
                            </span>
                          </button>

                          {confirmNoShowId === b.id ? (
                            <div className="flex shrink-0 items-center gap-1.5">
                              <button
                                type="button"
                                disabled={markingId !== null}
                                onClick={() => void handleMarkNoShow(b.id, b.rider_name)}
                                className={`${btn('danger', 'sm')} min-h-[48px]`}
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmNoShowId(null)}
                                className={`${btn('ghost', 'sm')} min-h-[48px]`}
                              >
                                Back
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={markingId !== null}
                              onClick={() => setConfirmNoShowId(b.id)}
                              title="Mark passenger as no-show if they did not arrive at curbside"
                              aria-label={`Mark ${b.rider_name || 'rider'} as no-show`}
                              className="inline-flex min-h-[50px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[var(--hig-separator)] bg-hig-elevated px-3.5 text-[13px] font-semibold text-slate-600 transition hover:border-rose-500/40 hover:text-rose-700 active:scale-[0.97] disabled:opacity-50"
                            >
                              <UserX className="h-4 w-4" />
                              <span className="hidden sm:inline">No-Show</span>
                            </button>
                          )}
                        </div>
                      </div>
                    ))}

                    {ridersAtNextStop.length > 1 && (
                      <button
                        type="button"
                        disabled={markingId !== null}
                        onClick={handleBoardAllAtNextStop}
                        className={`${btn('secondary')} min-h-[48px] w-full`}
                      >
                        <Users className="h-4 w-4" />
                        Board All ({ridersAtNextStop.length}) at {nextStop.label}
                      </button>
                    )}
                  </div>

                  {/* Quick 1-Tap Roadside Ping Chips right inside Focus Sheet (2-col zero-clipping on 390px) */}
                  <div className="grid grid-cols-2 gap-2 pt-0.5">
                    <button
                      type="button"
                      disabled={sendingChat}
                      onClick={() => void sendChatText(QUICK_DRIVER_REPLIES[1].text, false)}
                      className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[var(--hig-separator)] bg-surface-2 px-3 text-[12.5px] font-semibold text-hig-label transition hover:bg-surface-3 active:scale-[0.97]"
                    >
                      <Send className="h-3.5 w-3.5 shrink-0 text-hig-accent" />
                      <span className="truncate">5 mins away</span>
                    </button>
                    <button
                      type="button"
                      disabled={sendingChat}
                      onClick={() => void sendChatText(QUICK_DRIVER_REPLIES[2].text, true)}
                      className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[var(--hig-separator)] bg-surface-2 px-3 text-[12.5px] font-semibold text-hig-label transition hover:bg-surface-3 active:scale-[0.97]"
                    >
                      <Send className="h-3.5 w-3.5 shrink-0 text-hig-accent" />
                      <span className="truncate">At pick-up · Hazards</span>
                    </button>
                  </div>
                </div>
              ) : (
                /* All Riders Boarded -> Head to Mapúa Intramuros + Swipe-to-Complete */
                <div className="space-y-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-[#30D158]">
                        <CheckCircle2 className="h-6 w-6" />
                      </span>
                      <div className="min-w-0">
                        <h2 className="truncate font-display text-[17px] font-bold text-hig-label">
                          {passengers.length > 0 ? 'All Riders Aboard' : 'Heading to Campus'}
                        </h2>
                        <p className="truncate text-[13px] text-slate-500">
                          Mapúa University Intramuros · 658 Muralla St
                        </p>
                        {passengers.length > 0 && (
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11.5px]">
                            <Pill tone="green">₱{totalEscrowPhp.toLocaleString()} ready to claim</Pill>
                            {unconfirmedRiders.length > 0 ? (
                              <Pill tone="amber">
                                {unconfirmedRiders.length} PIN{unconfirmedRiders.length > 1 ? 's' : ''} to verify
                              </Pill>
                            ) : (
                              <Pill tone="green">All riders confirmed</Pill>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setNavChooserOpen((v) => !v)}
                      className="inline-flex min-h-[48px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--hig-separator)] bg-surface-2 px-3.5 text-[13px] font-semibold text-hig-label transition hover:bg-surface-3 active:scale-[0.96]"
                    >
                      <Navigation className="h-4 w-4 text-hig-accent" />
                      Maps
                    </button>
                  </div>

                  {navChooserOpen && (
                    <div className="grid grid-cols-3 gap-2 rounded-[16px] border border-[var(--hig-separator)] bg-surface-2 p-2 animate-fade-in">
                      <a
                        href={navUrls.google}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-[12px] bg-hig-elevated px-2 text-[12.5px] font-semibold text-hig-label shadow-sm"
                      >
                        Google Maps
                        <ExternalLink className="h-3 w-3 opacity-60" />
                      </a>
                      <a
                        href={navUrls.waze}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-[12px] bg-hig-elevated px-2 text-[12.5px] font-semibold text-hig-label shadow-sm"
                      >
                        Waze
                        <ExternalLink className="h-3 w-3 opacity-60" />
                      </a>
                      <a
                        href={navUrls.apple}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-[12px] bg-hig-elevated px-2 text-[12.5px] font-semibold text-hig-label shadow-sm"
                      >
                        Apple Maps
                        <ExternalLink className="h-3 w-3 opacity-60" />
                      </a>
                    </div>
                  )}

                  <SwipeToComplete
                    label="Complete Trip & Claim Tickets"
                    sublabel={
                      unconfirmedRiders.length > 0
                        ? 'Slide right to enter rider 4-digit arrival PIN'
                        : 'Slide right to release held tickets to wallet'
                    }
                    busy={completing}
                    onComplete={handleSwipeCompleteTriggered}
                  />
                </div>
              )}

              {/* Expanded Manifest Panel */}
              {sheetExpanded && (
                <div className="space-y-3 border-t border-[var(--hig-separator)] pt-3.5 animate-fade-in">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-[13px] font-bold text-hig-label">
                      Full Passenger Manifest ({passengers.length})
                    </h3>
                    {nextStop && (
                      <button
                        type="button"
                        onClick={handleSwipeCompleteTriggered}
                        className="min-h-[36px] cursor-pointer rounded-full px-3 text-[12px] font-semibold text-hig-accent hover:bg-hig-accent-tint"
                      >
                        Complete Trip Early
                      </button>
                    )}
                  </div>

                  {passengers.length === 0 ? (
                    <p className="rounded-[14px] bg-surface-2 p-3 text-[13px] text-slate-500">
                      No booked passengers on this trip yet.
                    </p>
                  ) : (
                    <div className="hig-grouped-list">
                      {passengers.map((b) => (
                        <div
                          key={b.id}
                          className="hig-grouped-row flex min-w-0 items-center justify-between gap-2.5 px-3.5 py-3"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-[14px] font-semibold text-hig-label">
                                {b.rider_name}
                              </span>
                              <span className="text-[12px] tabular-nums text-slate-500">
                                · {b.seats_booked} seat{b.seats_booked > 1 ? 's' : ''}
                              </span>
                            </div>
                            <div className="mt-0.5 flex items-center gap-1.5 text-[12px] text-slate-500">
                              <MapPin className="h-3 w-3 shrink-0 text-hig-gold" />
                              <span className="truncate">{b.pickup_label}</span>
                              <span>·</span>
                              <span className="font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
                                ₱{b.payout_php || 0}
                              </span>
                            </div>
                          </div>

                          {b.status === 'BOARDED' ? (
                            <Pill tone="green">Picked Up</Pill>
                          ) : (
                            <button
                              type="button"
                              disabled={markingId !== null}
                              onClick={() => handleMarkPickedUp(b.id, b.rider_name)}
                              className="inline-flex min-h-[44px] cursor-pointer items-center rounded-full border border-[var(--hig-separator)] bg-surface-2 px-3.5 text-[12.5px] font-semibold text-hig-label hover:bg-surface-3"
                            >
                              Pick Up
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>
        )}
      </div>

      {/* Slide-Up One-Tap Driver <-> Rider Chat Drawer */}
      {chatOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 backdrop-blur-sm animate-overlay-in sm:items-center sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-label="Active Trip Chat"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setChatOpen(false);
          }}
        >
          <div className="flex max-h-[86dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-[28px] border border-[var(--hig-separator)] bg-hig-elevated shadow-hig-sheet animate-sheet-in sm:rounded-[24px]">
            <SheetHandle />
            <div className="flex items-center justify-between border-b border-[var(--hig-separator)] px-5 pb-3 pt-1">
              <div className="min-w-0">
                <h2 className="hig-title-3 text-hig-label">Trip Chat</h2>
                <p className="truncate text-[12.5px] text-slate-500">
                  {trip?.origin_name} → Mapúa Intramuros · Tap a quick reply below
                </p>
              </div>
              <button
                type="button"
                onClick={() => setChatOpen(false)}
                aria-label="Close chat"
                className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-slate-500 hover:bg-surface-2 hover:text-hig-label"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Message Feed */}
            <div className="flex-1 space-y-3 overflow-y-auto bg-paper/40 p-4">
              {messages.length === 0 ? (
                <p className="py-8 text-center text-[13.5px] text-slate-500">
                  No messages yet. Use a 1-tap quick reply below so you never type on the road.
                </p>
              ) : (
                messages.map((m) => {
                  const mine = m.sender_id === user?.id || m.sender_role === 'DRIVER';
                  return (
                    <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                      <span className="mb-1 text-[11px] font-medium text-slate-500">
                        {mine ? 'You (Driver)' : m.sender_name} ·{' '}
                        {new Date(m.created_at).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                      <div
                        className={`max-w-[85%] rounded-[18px] px-4 py-2.5 text-[14.5px] leading-snug ${
                          mine
                            ? 'rounded-br-sm bg-hig-accent-fill text-white shadow-sm'
                            : 'rounded-bl-sm border border-[var(--hig-separator)] bg-surface-2 text-hig-label'
                        }`}
                      >
                        {m.message}
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Large 48px+ One-Tap Driver Quick Replies (Zero Typing While Driving) */}
            <div className="border-t border-[var(--hig-separator)] bg-hig-elevated px-4 pt-3">
              <div className="mb-2 text-[11.5px] font-semibold text-slate-500">
                1-Tap Driver Quick Replies
              </div>
              <div className="grid grid-cols-2 gap-2">
                {QUICK_DRIVER_REPLIES.map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    disabled={sendingChat}
                    onClick={() =>
                      void sendChatText(chip.text, 'startsWaitTimer' in chip && chip.startsWaitTimer)
                    }
                    className="inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-1.5 rounded-[14px] border border-[var(--hig-separator)] bg-surface-2 px-3 py-2 text-center text-[13px] font-semibold leading-tight text-hig-label transition hover:border-hig-accent/50 hover:bg-surface-3 active:scale-[0.97]"
                  >
                    <Send className="h-3.5 w-3.5 shrink-0 text-hig-accent" />
                    <span className="line-clamp-2">{chip.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Optional Parked Text Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendChatText(chatDraft);
              }}
              className="flex items-center gap-2 bg-hig-elevated px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3"
            >
              <input
                type="text"
                maxLength={500}
                aria-label="Message riders when parked"
                value={chatDraft}
                onChange={(e) => setChatDraft(e.target.value)}
                placeholder="Type when parked…"
                className="min-h-[48px] min-w-0 flex-1 rounded-full border border-[var(--hig-separator)] bg-surface-2 px-4 text-[16px] text-hig-label placeholder:text-slate-400 focus:border-hig-accent focus:outline-none focus:ring-2 focus:ring-[var(--hig-accent-ring)] sm:text-[15px]"
              />
              <button
                type="submit"
                disabled={sendingChat || !chatDraft.trim()}
                aria-label="Send message"
                className={`${btn('primary')} min-h-[48px] px-5`}
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Arrival 4-Digit PIN Verification Keypad Sheet */}
      {pinSheetOpen && (
        <div
          className="fixed inset-0 z-[72] flex items-end justify-center bg-black/65 backdrop-blur-md animate-overlay-in sm:items-center sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-label="Verify arrival PINs"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setPinSheetOpen(false);
          }}
        >
          <div className="flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-t-[28px] border border-[var(--hig-separator)] bg-hig-elevated shadow-hig-sheet animate-sheet-in sm:rounded-[24px]">
            <SheetHandle />
            <div className="flex items-center justify-between border-b border-[var(--hig-separator)] px-5 pb-3 pt-1">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-hig-accent-tint text-hig-accent">
                  <KeyRound className="h-[18px] w-[18px]" />
                </span>
                <div>
                  <h2 className="hig-title-3 text-hig-label">Arrival PIN Check</h2>
                  <p className="text-[12.5px] text-slate-500">
                    Enter unconfirmed riders&apos; 4-digit PINs to claim tickets.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPinSheetOpen(false)}
                aria-label="Close PIN keypad"
                className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-slate-500 hover:bg-surface-2 hover:text-hig-label"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 overflow-y-auto p-5">
              {pinError && (
                <div
                  role="alert"
                  className="rounded-[14px] border border-rose-500/35 bg-rose-50 px-3.5 py-2.5 text-[13px] font-medium text-rose-800 dark:bg-rose-500/15"
                >
                  {pinError}
                </div>
              )}

              <div className="space-y-2">
                {passengers.map((b) => {
                  const entered = pinValues[b.id] || '';
                  const selected = focusedBookingId === b.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      disabled={Boolean(b.rider_confirmed)}
                      onClick={() => setFocusedBookingId(b.id)}
                      className={`flex min-h-[58px] w-full items-center justify-between gap-3 rounded-[16px] border px-4 py-2.5 text-left transition ${
                        b.rider_confirmed
                          ? 'cursor-default border-emerald-500/30 bg-emerald-500/10'
                          : selected
                            ? 'cursor-pointer border-hig-accent bg-hig-accent-tint/50'
                            : 'cursor-pointer border-[var(--hig-separator)] bg-surface-2'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate text-[14.5px] font-bold text-hig-label">
                          {b.rider_name}
                        </div>
                        <div className="text-[12px] text-slate-500">
                          {b.rider_confirmed
                            ? 'Confirmed in rider app'
                            : demoEnabled && b.completion_pin
                              ? `Demo PIN: ${b.completion_pin}`
                              : 'Ask rider for 4-digit PIN'}
                        </div>
                      </div>

                      {b.rider_confirmed ? (
                        <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-500" />
                      ) : (
                        <div className="flex gap-1.5 font-mono text-[16px] font-bold">
                          {[0, 1, 2, 3].map((slot) => (
                            <span
                              key={slot}
                              className={`flex h-9 w-8 items-center justify-center rounded-[8px] border ${
                                entered[slot]
                                  ? 'border-hig-accent bg-hig-elevated text-hig-label'
                                  : 'border-[var(--hig-separator)] bg-hig-elevated/60 text-slate-400'
                              }`}
                            >
                              {entered[slot] || '•'}
                            </span>
                          ))}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              {unconfirmedRiders.length > 0 && (
                <div className="grid grid-cols-3 gap-2">
                  {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                    <button
                      key={digit}
                      type="button"
                      onClick={() => appendPinDigit(digit)}
                      className="min-h-[52px] cursor-pointer rounded-[14px] border border-[var(--hig-separator)] bg-surface-2 font-mono text-[20px] font-bold text-hig-label transition hover:bg-surface-3 active:scale-95"
                    >
                      {digit}
                    </button>
                  ))}
                  <div />
                  <button
                    type="button"
                    onClick={() => appendPinDigit('0')}
                    className="min-h-[52px] cursor-pointer rounded-[14px] border border-[var(--hig-separator)] bg-surface-2 font-mono text-[20px] font-bold text-hig-label transition hover:bg-surface-3 active:scale-95"
                  >
                    0
                  </button>
                  <button
                    type="button"
                    onClick={backspacePin}
                    aria-label="Backspace digit"
                    className="inline-flex min-h-[52px] cursor-pointer items-center justify-center rounded-[14px] border border-[var(--hig-separator)] bg-surface-2 text-hig-label transition hover:bg-surface-3 active:scale-95"
                  >
                    <Delete className="h-5 w-5" />
                  </button>
                </div>
              )}

              <button
                type="button"
                disabled={completing}
                onClick={() => void executeTripCompletion(pinValues)}
                className="inline-flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#248A3D] px-5 text-[15px] font-bold text-white shadow-sm transition hover:bg-[#1E7634] active:scale-[0.98] disabled:opacity-50 dark:bg-[#30D158] dark:text-[#04240D]"
              >
                {completing ? <Spinner className="h-4 w-4" /> : <CheckCircle2 className="h-5 w-5" />}
                Complete Trip &amp; Claim Tickets
              </button>
            </div>
          </div>
        </div>
      )}

      {trip && (
        <RideSafetySheet
          open={safetyOpen}
          trip={trip}
          etaText={`${currentLegEtaMin} min (${currentLegKm} km left)`}
          onClose={() => setSafetyOpen(false)}
        />
      )}
    </div>
  );
};
