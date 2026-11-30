import React, { useEffect, useRef, useState } from 'react';
import { MapContainer, Marker, Popup, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';
import {
  Car,
  CheckCircle2,
  Clock,
  KeyRound,
  MapPin,
  MessageSquare,
  Navigation,
  Play,
  Radio,
  Square,
  UserCheck,
  Users,
} from 'lucide-react';
import { LiveEtaSummary, LiveLocation, MAPUA_INTRAMUROS_COORDS, Trip } from '../types';
import { apiRequest } from '../services/api';
import { getTrackingSocket } from '../services/socket';
import { fetchRoadRoute } from '../services/geo';
import { useAuth } from '../context/AuthContext';
import { BaseTiles, SmoothCarMarker, campusIcon, riderIcon, routeStyles, startIcon, stopIcon } from './MapKit';
import { TripChatPanel } from './TripChatPanel';
import { TicketBadge } from './TicketBadge';
import { Pill, Skeleton, Spinner, StatusPill, btn, cardCls } from './ui';

interface LiveTripMapProps {
  tripId: string;
  compact?: boolean;
  onTripUpdated?: () => Promise<void> | void;
}

function FitBoundsOnRoute({ coords }: { coords: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (coords.length >= 2) {
      map.fitBounds(L.latLngBounds(coords), { padding: [50, 50], maxZoom: 15 });
    }
  }, [coords, map]);
  return null;
}

export const LiveTripMap: React.FC<LiveTripMapProps> = ({ tripId, compact = false, onTripUpdated }) => {
  const { user } = useAuth();
  const [trip, setTrip] = useState<Trip | null>(null);
  const [routeLatLngs, setRouteLatLngs] = useState<[number, number][]>([MAPUA_INTRAMUROS_COORDS]);
  const [liveLocations, setLiveLocations] = useState<Record<string, LiveLocation>>({});
  const [campusEta, setCampusEta] = useState<LiveEtaSummary | null>(null);
  const [pickupEtas, setPickupEtas] = useState<Record<string, LiveEtaSummary>>({});
  const [sharingGps, setSharingGps] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [simCarPos, setSimCarPos] = useState<[number, number] | null>(null);
  const [sideTab, setSideTab] = useState<'chat' | 'stops'>('chat');
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [confirmingArrival, setConfirmingArrival] = useState(false);
  const [startingTrip, setStartingTrip] = useState(false);
  const [completingTrip, setCompletingTrip] = useState(false);
  const [pinInputs, setPinInputs] = useState<Record<string, string>>({});
  const watchIdRef = useRef<number | null>(null);
  const simTimerRef = useRef<number | null>(null);

  const loadTripDetails = async (activeCheck?: () => boolean) => {
    try {
      setLoadErr(null);
      const res = await apiRequest<{ trip: Trip }>(`/trips/${tripId}`);
      if (activeCheck && !activeCheck()) return;
      const loadedTrip = res.trip;
      setTrip(loadedTrip);
      if (loadedTrip.eta) setCampusEta(loadedTrip.eta);

      const map: Record<string, LiveLocation> = {};
      (loadedTrip.live_locations || []).forEach((loc) => {
        map[loc.user_id] = loc;
      });
      setLiveLocations(map);

      const savedCoords = loadedTrip.route_geojson?.coordinates || [];
      if (savedCoords.length > loadedTrip.pickup_points.length + 4) {
        setRouteLatLngs(savedCoords.map(([lng, lat]) => [lat, lng]));
      } else {
        const waypoints = [
          { lat: loadedTrip.origin_lat, lng: loadedTrip.origin_lng },
          ...loadedTrip.pickup_points.map((p) => ({ lat: p.lat, lng: p.lng })),
          { lat: MAPUA_INTRAMUROS_COORDS[0], lng: MAPUA_INTRAMUROS_COORDS[1] },
        ];
        const road = await fetchRoadRoute(waypoints);
        if (!activeCheck || activeCheck()) setRouteLatLngs(road.coordinates);
      }
    } catch (err) {
      if (!activeCheck || activeCheck()) {
        setLoadErr((err as Error).message || 'Could not load live trip details.');
      }
    }
  };

  useEffect(() => {
    let active = true;
    loadTripDetails(() => active);

    const socket = getTrackingSocket();
    socket.emit('trip:join', tripId);

    const handleSnapshot = (locs: LiveLocation[]) => {
      const map: Record<string, LiveLocation> = {};
      locs.forEach((l) => {
        map[l.user_id] = l;
      });
      setLiveLocations(map);
    };

    const handleBroadcast = (loc: LiveLocation) => {
      if (loc.trip_id !== tripId) return;
      setLiveLocations((prev) => ({ ...prev, [loc.user_id]: loc }));
    };

    const handleEtaUpdate = (payload: {
      tripId: string;
      campusEta: LiveEtaSummary;
      pickupEtas: Record<string, LiveEtaSummary>;
    }) => {
      if (payload.tripId !== tripId) return;
      setCampusEta(payload.campusEta);
      setPickupEtas(payload.pickupEtas);
    };

    socket.on('trip:locations_snapshot', handleSnapshot);
    socket.on('location:broadcast', handleBroadcast);
    socket.on('eta:update', handleEtaUpdate);
    const handleRefresh = (payload: { tripId?: string }) => {
      if (!payload?.tripId || payload.tripId === tripId) {
        void loadTripDetails(() => active);
      }
    };
    socket.on('trip:status', handleRefresh);
    socket.on('booking:updated', handleRefresh);

    return () => {
      active = false;
      socket.emit('trip:leave', tripId);
      socket.off('trip:locations_snapshot', handleSnapshot);
      socket.off('location:broadcast', handleBroadcast);
      socket.off('eta:update', handleEtaUpdate);
      socket.off('trip:status', handleRefresh);
      socket.off('booking:updated', handleRefresh);
      if (watchIdRef.current !== null) navigator.geolocation.clearWatch(watchIdRef.current);
      if (simTimerRef.current !== null) window.clearInterval(simTimerRef.current);
    };
  }, [tripId]);

  const isDriver = user?.id === trip?.driver_id;
  const myBooking = trip?.bookings?.find((b) => b.rider_id === user?.id);
  const myPickupEta = myBooking ? pickupEtas[myBooking.pickup_point_id] : null;
  const passengers = trip?.bookings || [];

  const handleMarkPickedUp = async (bookingId: string) => {
    setActionErr(null);
    try {
      await apiRequest(`/bookings/${bookingId}/board`, { method: 'POST' });
      await loadTripDetails();
      await onTripUpdated?.();
    } catch (err) {
      setActionErr((err as Error).message || 'Could not mark rider as picked up.');
    }
  };

  const handleConfirmArrival = async () => {
    if (!myBooking) return;
    setActionErr(null);
    setActionMsg(null);
    setConfirmingArrival(true);
    try {
      const res = await apiRequest<{ message: string }>(`/bookings/${myBooking.id}/confirm-completion`, {
        method: 'POST',
      });
      setActionMsg(res.message);
      await loadTripDetails();
      await onTripUpdated?.();
    } catch (err) {
      setActionErr((err as Error).message);
    } finally {
      setConfirmingArrival(false);
    }
  };

  const handleStartTrip = async () => {
    setActionErr(null);
    setActionMsg(null);
    setStartingTrip(true);
    try {
      await apiRequest(`/trips/${tripId}/start`, { method: 'POST' });
      setActionMsg('Trip is now live! Riders can see your ETA.');
      await loadTripDetails();
      await onTripUpdated?.();
    } catch (err) {
      setActionErr((err as Error).message);
    } finally {
      setStartingTrip(false);
    }
  };

  const handleCompleteTrip = async () => {
    setActionErr(null);
    setActionMsg(null);
    setCompletingTrip(true);
    try {
      const res = await apiRequest<{ message: string }>(`/trips/${tripId}/complete`, {
        method: 'POST',
        body: JSON.stringify({ pins: pinInputs }),
      });
      setActionMsg(res.message);
      await loadTripDetails();
      await onTripUpdated?.();
    } catch (err) {
      setActionErr((err as Error).message);
    } finally {
      setCompletingTrip(false);
    }
  };

  const toggleRealGps = () => {
    if (sharingGps) {
      if (watchIdRef.current !== null) navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
      setSharingGps(false);
      return;
    }

    if (!navigator.geolocation) {
      setActionErr('Geolocation is not supported by your browser.');
      return;
    }

    const socket = getTrackingSocket();
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        socket.emit('location:update', {
          tripId,
          role: isDriver ? 'DRIVER' : 'RIDER',
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          heading: pos.coords.heading ?? undefined,
          speedKmh: pos.coords.speed ? pos.coords.speed * 3.6 : 24,
        });
      },
      () => setSharingGps(false),
      { enableHighAccuracy: true, maximumAge: 3000 }
    );
    setSharingGps(true);
  };

  const toggleSimulateDrive = () => {
    if (simulating) {
      if (simTimerRef.current !== null) window.clearInterval(simTimerRef.current);
      simTimerRef.current = null;
      setSimulating(false);
      setSimCarPos(null);
      return;
    }

    const socket = getTrackingSocket();
    let idx = 0;
    const step = Math.max(1, Math.floor(routeLatLngs.length / 45));
    setSimulating(true);
    simTimerRef.current = window.setInterval(() => {
      if (idx >= routeLatLngs.length) {
        if (simTimerRef.current !== null) window.clearInterval(simTimerRef.current);
        setSimulating(false);
        return;
      }
      const [lat, lng] = routeLatLngs[idx];
      setSimCarPos([lat, lng]);
      if (isDriver) {
        socket.emit('location:update', {
          tripId,
          role: 'DRIVER',
          lat,
          lng,
          speedKmh: 28,
        });
      }
      if (idx === routeLatLngs.length - 1) {
        idx = routeLatLngs.length;
      } else {
        idx = Math.min(routeLatLngs.length - 1, idx + step);
      }
    }, 1000);
  };

  const [markingId, setMarkingId] = useState<string | null>(null);
  const driverIsLive = Object.values(liveLocations).some((l) => l.role === 'DRIVER');

  const markPickedUp = async (bookingId: string) => {
    setMarkingId(bookingId);
    try {
      await handleMarkPickedUp(bookingId);
    } finally {
      setMarkingId(null);
    }
  };

  if (loadErr && !trip) {
    return (
      <div
        role="alert"
        className={`${cardCls} flex flex-wrap items-center justify-between gap-3 border-rose-500/30 bg-rose-50 p-5 text-sm text-rose-900`}
      >
        <span>{loadErr}</span>
        <button type="button" onClick={() => void loadTripDetails()} className={btn('secondary', 'sm')}>
          Retry
        </button>
      </div>
    );
  }

  if (!trip) {
    return (
      <div className="space-y-4" aria-busy="true">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Skeleton className="h-28 rounded-2xl" />
          <Skeleton className="h-28 rounded-2xl" />
          <Skeleton className="h-28 rounded-2xl" />
        </div>
        <Skeleton className="h-[460px] rounded-2xl sm:h-[520px]" />
      </div>
    );
  }

  const stopEtaMinutes = myPickupEta?.driverToPickupMinutes ?? campusEta?.driverToPickupMinutes;
  const stopEtaKm = myPickupEta?.driverToPickupKm ?? campusEta?.driverToPickupKm;
  const activeRiders = passengers.filter((b) => b.status === 'CONFIRMED' || b.status === 'BOARDED');
  const allRidersReadyForCompletion = activeRiders.every(
    (b) => b.rider_confirmed || (pinInputs[b.id] && pinInputs[b.id].trim().length === 4)
  );

  const journeyHeadline =
    trip.status === 'COMPLETED'
      ? 'Arrived at MapÃºa Intramuros'
      : trip.status === 'CANCELLED'
        ? 'Trip cancelled'
        : trip.status === 'IN_PROGRESS'
          ? myBooking?.status === 'BOARDED'
            ? 'On the way to MapÃºa Intramuros'
            : myBooking
              ? `Driver heading to ${myBooking.pickup_label}`
              : 'Trip live Â· En route to MapÃºa Intramuros'
          : `Scheduled Â· ${new Date(trip.departure_time).toLocaleString(undefined, {
              weekday: 'short',
              month: 'short',
              day: 'numeric',
              hour: 'numeric',
              minute: '2-digit',
            })}`;

  return (
    <div className="space-y-4">
      {/* Compact live status & ETA bar (adapts cleanly to Daylight & Obsidian) */}
      <div className={`${cardCls} border-[#9E1B22]/30 p-4`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill status={trip.status} />
              {driverIsLive ? (
                <Pill tone="green" live>
                  GPS live
                </Pill>
              ) : (
                <span className="text-[11px] text-slate-500">GPS standby</span>
              )}
              {trip.vehicle_plate_number && (
                <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-surface-2 px-2 py-0.5 font-mono text-[11px] text-slate-800">
                  <Car className="h-3 w-3 text-amber-600 dark:text-[#F5B841]" />
                  {trip.vehicle_color} {trip.vehicle_make} Â· {trip.vehicle_plate_number}
                </span>
              )}
            </div>
            <div className="truncate font-display text-lg font-bold tracking-[-0.02em] text-slate-900">
              {journeyHeadline}
            </div>
          </div>

          {/* Inline ETA readouts */}
          <div className="flex flex-wrap items-center gap-4 sm:gap-6">
            <div>
              <div className="flex items-center gap-1 text-[11px] text-slate-500">
                <Clock className="h-3.5 w-3.5 text-accent" />
                {myBooking ? 'To your stop' : 'Next stop'}
              </div>
              <div className="font-display text-2xl font-bold tabular-nums text-slate-900">
                {stopEtaMinutes ?? '--'}{' '}
                <span className="text-xs font-normal text-slate-500">
                  min {stopEtaKm != null ? `(${stopEtaKm} km)` : ''}
                </span>
              </div>
            </div>

            <div className="border-l border-slate-200 pl-4 sm:pl-6">
              <div className="flex items-center gap-1 text-[11px] text-slate-500">
                <Navigation className="h-3.5 w-3.5 text-amber-600 dark:text-[#F5B841]" />
                To MapÃºa Intramuros
              </div>
              <div className="font-display text-2xl font-bold tabular-nums text-amber-700 dark:text-[#F5B841]">
                {campusEta?.driverToCampusMinutes ?? '--'}{' '}
                <span className="text-xs font-normal text-slate-500">
                  min {campusEta ? `(${campusEta.driverToCampusKm} km)` : ''}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Action & PIN row */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            {(isDriver || myBooking) && (
              <button
                type="button"
                onClick={toggleRealGps}
                aria-pressed={sharingGps}
                className={sharingGps ? btn('success', 'sm') : btn('secondary', 'sm')}
              >
                <Radio className="h-3.5 w-3.5" />
                {sharingGps ? 'Stop GPS' : 'Share GPS'}
              </button>
            )}
            {import.meta.env.DEV && isDriver && (
              <button
                type="button"
                onClick={toggleSimulateDrive}
                title="Simulates driving along the route to test live ETA updates"
                className={btn('secondary', 'sm')}
              >
                {simulating ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                {simulating ? 'Stop simulation' : 'Simulate drive'}
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {myBooking && myBooking.completion_pin && trip.status !== 'COMPLETED' && (
              <div className="inline-flex items-center gap-2 rounded-full border border-amber-500/40 bg-amber-50 px-3 py-1 text-xs dark:bg-[#F5B841]/10">
                <KeyRound className="h-3.5 w-3.5 text-amber-700 dark:text-[#F5B841]" />
                <span className="text-amber-800/80 dark:text-[#A8A097]">PIN</span>
                <span className="font-mono font-bold tracking-[0.2em] text-amber-900 dark:text-[#F5B841]">
                  {myBooking.completion_pin}
                </span>
              </div>
            )}

            {myBooking && trip.status === 'IN_PROGRESS' && !myBooking.rider_confirmed && (
              <button
                type="button"
                disabled={confirmingArrival}
                onClick={handleConfirmArrival}
                className={btn('success', 'sm')}
              >
                {confirmingArrival ? <Spinner className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                Confirm arrival
              </button>
            )}

            {myBooking?.rider_confirmed && trip.status !== 'COMPLETED' && (
              <Pill tone="green">Arrival confirmed</Pill>
            )}

            {isDriver && trip.status === 'SCHEDULED' && (
              <button
                type="button"
                disabled={startingTrip}
                onClick={handleStartTrip}
                className={btn('success', 'sm')}
              >
                {startingTrip && <Spinner className="h-3.5 w-3.5" />}
                Start live trip
              </button>
            )}
          </div>
        </div>
      </div>

      {actionMsg && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900">
          {actionMsg}
        </div>
      )}
      {actionErr && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
          {actionErr}
        </div>
      )}

      {/* Split Map + Tabbed Operations Panel (Chat / Stops & Riders) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div
          className={`overflow-hidden rounded-[20px] border border-slate-200/90 shadow-card lg:col-span-7 ${
            compact ? 'h-[320px] sm:h-[380px]' : 'h-[360px] sm:h-[500px]'
          }`}
        >
          <MapContainer center={MAPUA_INTRAMUROS_COORDS} zoom={13} scrollWheelZoom>
            <BaseTiles />
            <FitBoundsOnRoute coords={routeLatLngs} />

            <Polyline positions={routeLatLngs} pathOptions={routeStyles.casing} />
            <Polyline positions={routeLatLngs} pathOptions={routeStyles.line} />

            <Marker position={[trip.origin_lat, trip.origin_lng]} icon={startIcon}>
              <Popup>
                <strong>Start</strong>
                <br />
                {trip.origin_name}
              </Popup>
            </Marker>

            {trip.pickup_points.map((stop, idx) => {
              const stopRiders = passengers.filter((b) => b.pickup_point_id === stop.id);
              return (
                <Marker key={stop.id} position={[stop.lat, stop.lng]} icon={stopIcon(idx + 1)}>
                  <Popup>
                    <div className="space-y-1 text-xs">
                      <strong>
                        Stop {idx + 1}, {stop.label}
                      </strong>
                      <p className="opacity-75">{stop.address}</p>
                      {stopRiders.length > 0 && (
                        <div className="border-t border-slate-200/40 pt-1">
                          <div className="font-semibold">Riders here</div>
                          {stopRiders.map((r) => (
                            <div key={r.id}>
                              {r.rider_name} ({r.status === 'BOARDED' ? 'picked up' : 'waiting'})
                            </div>
                          ))}
                        </div>
                      )}
                      {pickupEtas[stop.id]?.driverToPickupMinutes != null && (
                        <p className="font-semibold text-[#9E1B22]">
                          Driver ETA {pickupEtas[stop.id].driverToPickupMinutes} min
                        </p>
                      )}
                    </div>
                  </Popup>
                </Marker>
              );
            })}

            <Marker position={MAPUA_INTRAMUROS_COORDS} icon={campusIcon}>
              <Popup>
                <strong>MapÃºa University Intramuros</strong>
                <br />
                658 Muralla St, Intramuros, Manila
              </Popup>
            </Marker>

            {(() => {
              const liveDriver = Object.values(liveLocations).find((l) => l.role === 'DRIVER');
              const carPos: [number, number] = simCarPos
                ? simCarPos
                : liveDriver
                  ? [liveDriver.lat, liveDriver.lng]
                  : [trip.origin_lat, trip.origin_lng];
              return (
                <SmoothCarMarker
                  position={carPos}
                  heading={simCarPos ? null : liveDriver?.heading ?? null}
                  driverName={trip.driver_name}
                  updatedAt={liveDriver?.updated_at ?? new Date().toISOString()}
                  durationMs={950}
                />
              );
            })()}

            {Object.values(liveLocations)
              .filter((loc) => loc.role !== 'DRIVER')
              .map((loc) => (
                <Marker key={loc.user_id} position={[loc.lat, loc.lng]} icon={riderIcon}>
                  <Popup>
                    <div className="text-xs">
                      <strong>{loc.full_name}</strong> (Rider)
                      <br />
                      Updated {new Date(loc.updated_at).toLocaleTimeString()}
                    </div>
                  </Popup>
                </Marker>
              ))}
          </MapContainer>
        </div>

        {/* Right Side Tabbed Panel: Chat vs Stops & Riders */}
        <div className="flex flex-col lg:col-span-5">
          <div className="mb-2.5 flex items-center gap-1.5 rounded-full border border-slate-200 bg-surface-2 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setSideTab('chat')}
              className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-1.5 transition ${
                sideTab === 'chat'
                  ? 'bg-thumb text-slate-900 shadow-thumb'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5 text-accent" />
              Trip Chat
            </button>
            <button
              type="button"
              onClick={() => setSideTab('stops')}
              className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-1.5 transition ${
                sideTab === 'stops'
                  ? 'bg-thumb text-slate-900 shadow-thumb'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <UserCheck className="h-3.5 w-3.5 text-emerald-500" />
              Stops &amp; Riders ({passengers.length})
            </button>
          </div>

          {sideTab === 'chat' ? (
            <div className="flex-1">
              <TripChatPanel tripId={tripId} isDriver={isDriver} />
            </div>
          ) : (
            <section className={`${cardCls} flex flex-1 flex-col justify-between space-y-4 p-4 sm:p-5`}>
              <div className="space-y-4">
                <div>
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                    <span>Stops along route</span>
                    <span className="tabular-nums text-slate-500">
                      {trip.total_seats - trip.available_seats}/{trip.total_seats} seats filled
                    </span>
                  </div>
                  <div className="mt-2 space-y-1.5">
                    {trip.pickup_points.map((stop, idx) => {
                      const eta = pickupEtas[stop.id];
                      const isMyStop = myBooking?.pickup_point_id === stop.id;
                      return (
                        <div
                          key={stop.id}
                          className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                            isMyStop
                              ? 'border-[#9E1B22] bg-cardinal-50'
                              : 'border-slate-200 bg-surface-2'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-gold-400 font-mono text-[10px] font-bold text-[#0A0909]">
                              {idx + 1}
                            </span>
                            <div className="min-w-0">
                              <div className="truncate font-semibold text-slate-900">
                                {stop.label} {isMyStop ? '(Your stop)' : ''}
                              </div>
                              <div className="truncate text-[11px] text-slate-500">{stop.address}</div>
                            </div>
                          </div>
                          <span className="shrink-0 tabular-nums font-medium text-slate-600">
                            {eta?.driverToPickupMinutes != null
                              ? `${eta.driverToPickupMinutes} min`
                              : `+${stop.estimated_offset_minutes}m`}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                    <Users className="h-3.5 w-3.5 text-accent" />
                    {isDriver ? 'Booked riders' : 'Passengers'} ({passengers.length})
                  </h4>
                  {passengers.length === 0 ? (
                    <div className="rounded-xl border border-slate-200 bg-surface-2 p-4 text-center text-xs text-slate-500">
                      No riders booked on this trip yet.
                    </div>
                  ) : (
                    <div className="max-h-64 space-y-2 overflow-y-auto pr-0.5">
                      {passengers.map((b) => (
                        <div
                          key={b.id}
                          className="space-y-2 rounded-xl border border-slate-200 bg-surface-2 p-3 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                              <span>{b.rider_name}</span>
                              <StatusPill status={b.status} />
                            </div>
                            <TicketBadge color={b.ticket_color} />
                          </div>
                          <div className="flex items-center gap-1 text-[11px] text-slate-500">
                            <MapPin className="h-3 w-3 text-gold-400" />
                            <span>
                              {b.pickup_sequence ? `Stop ${b.pickup_sequence} Â· ` : ''}
                              {b.pickup_label} Â· {b.seats_booked} seat(s)
                            </span>
                          </div>
                          {isDriver && b.status === 'CONFIRMED' && (
                            <button
                              type="button"
                              disabled={markingId === b.id}
                              onClick={() => markPickedUp(b.id)}
                              className={btn('success', 'sm')}
                            >
                              {markingId === b.id ? (
                                <Spinner className="h-3.5 w-3.5" />
                              ) : (
                                <CheckCircle2 className="h-3.5 w-3.5" />
                              )}
                              Mark picked up
                            </button>
                          )}
                          {isDriver && trip.status === 'IN_PROGRESS' && (b.status === 'CONFIRMED' || b.status === 'BOARDED') && (
                            <div className="flex items-center justify-between gap-2 border-t border-slate-200 pt-2">
                              <span className="text-[11px] text-slate-500">Arrival check</span>
                              {b.rider_confirmed ? (
                                <Pill tone="green">Confirmed by rider</Pill>
                              ) : (
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  maxLength={4}
                                  placeholder="4-digit PIN"
                                  value={pinInputs[b.id] || ''}
                                  onChange={(e) =>
                                    setPinInputs((prev) => ({
                                      ...prev,
                                      [b.id]: e.target.value.replace(/\D/g, '').slice(0, 4),
                                    }))
                                  }
                                  className="w-24 rounded-lg border border-slate-300 bg-surface px-2 py-1 text-center font-mono text-xs font-semibold tracking-widest text-slate-900 focus:border-[#9E1B22] focus:outline-none"
                                />
                              )}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {isDriver && trip.status === 'IN_PROGRESS' && (
                <button
                  type="button"
                  disabled={completingTrip || !allRidersReadyForCompletion}
                  onClick={handleCompleteTrip}
                  className={`${btn('primary', 'sm')} w-full`}
                >
                  {completingTrip && <Spinner className="h-3.5 w-3.5" />}
                  Arrived at MapÃºa â€” Claim Tickets
                </button>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
