import {
  LiveEtaSummary,
  LiveLocation,
  MAPUA_INTRAMUROS_COORDS,
  PayoutRequestItem,
  PickupPoint,
  RatingReview,
  RatingSummary,
  TicketColor,
  TicketTransaction,
  Trip,
  TripBookingItem,
  UserMode,
  UserProfile,
  WalletData,
  WalletTripHistoryItem,
} from '../types';
import {
  TICKET_TIERS,
  estimateRoadDistanceKm,
  getTicketTierByDistance,
} from '../config/ticketTiers';
import { evaluateClientTripStartWindow } from '../config/tripPolicies';
import { fetchRoadRoute, haversineKm } from './geo';

import { ALLOW_PUBLIC_DEMO } from '../config/admin';

const DEMO_MODE_KEY = 'cardiride_demo_mode_v1';
const DEMO_ADMIN_GRANT_KEY = 'cardiride_demo_admin_grant_v1';
const DEMO_WORLD_KEY = 'cardiride_demo_world_v1';
const DEMO_TAB_ROLE_KEY = 'cardiride_demo_tab_role_v1';
const DEMO_SYNC_CHANNEL = 'cardiride-demo-sync-v1';
const TAB_INSTANCE_ID = `tab-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

type DemoCrossTabMessage =
  | { senderId: string; type: 'world-updated' }
  | { senderId: string; type: 'socket-event'; event: string; payload: unknown };

let syncChannel: BroadcastChannel | null = null;
try {
  if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
    syncChannel = new BroadcastChannel(DEMO_SYNC_CHANNEL);
  }
} catch {
  syncChannel = null;
}

function postCrossTab(msg: DemoCrossTabMessage): void {
  try {
    syncChannel?.postMessage(msg);
  } catch {
    // ignore closed channel
  }
}

export const DEMO_DRIVER_ID = 'demo-driver-brian';
export const DEMO_RIDER_ID = 'demo-rider-juan';

export interface DemoChatMessage {
  id: string;
  trip_id: string;
  sender_id: string;
  sender_role: 'DRIVER' | 'RIDER';
  sender_name: string;
  sender_university_role?: 'STUDENT' | 'FACULTY';
  message: string;
  created_at: string;
}

interface DemoWorldState {
  activeRole: UserMode;
  driverUser: UserProfile;
  riderUser: UserProfile;
  trips: Trip[];
  bookings: TripBookingItem[];
  messages: Record<string, DemoChatMessage[]>;
  liveLocations: Record<string, LiveLocation[]>;
  transactions: Record<string, TicketTransaction[]>;
  payoutRequests: PayoutRequestItem[];
  ratings: Record<string, RatingReview[]>;
}

// ---------- Demo Mode Persistence ----------

export function hasAdminDemoGrant(): boolean {
  try {
    return localStorage.getItem(DEMO_ADMIN_GRANT_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setAdminDemoGrant(granted: boolean): void {
  try {
    if (granted) {
      localStorage.setItem(DEMO_ADMIN_GRANT_KEY, 'true');
    } else {
      localStorage.removeItem(DEMO_ADMIN_GRANT_KEY);
    }
  } catch {
    // ignore
  }
}

export function isDemoMode(): boolean {
  try {
    const raw = localStorage.getItem(DEMO_MODE_KEY);
    if (raw === 'false') return false;
    if (raw === 'true') {
      // In production, Demo Mode may only run when toggled by an authorized admin account
      // (e.g. brcdelacruz@mymail.mapua.edu.ph) or explicitly opted in via VITE_ENABLE_DEMO_ACCOUNTS.
      return ALLOW_PUBLIC_DEMO || hasAdminDemoGrant();
    }
    // Never auto-enter Demo Mode in production builds; regular visitors always land on Sign In.
    return ALLOW_PUBLIC_DEMO && import.meta.env.VITE_AUTO_DEMO === 'true' && !localStorage.getItem('cardiride_token');
  } catch {
    return false;
  }
}

export function setDemoModeEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(DEMO_MODE_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore
  }
  if (!enabled) {
    stopDemoDriveSimulation();
  }
  notifyDemoListeners();
}

// ---------- Local Event Bus (Socket.IO Compatible Interface) ----------

type SocketHandler = (...args: unknown[]) => void;

class DemoSocketBus {
  private listeners = new Map<string, Set<SocketHandler>>();

  on(event: string, handler: SocketHandler): this {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(handler);
    return this;
  }

  off(event: string, handler?: SocketHandler): this {
    if (!handler) {
      this.listeners.delete(event);
      return this;
    }
    this.listeners.get(event)?.delete(handler);
    return this;
  }

  emit(event: string, ...args: unknown[]): this {
    if (event === 'trip:join' && typeof args[0] === 'string') {
      const tripId = args[0];
      invalidateDemoCache();
      const world = loadDemoWorld();
      const locs = world.liveLocations[tripId] || [];
      const trip = world.trips.find((t) => t.id === tripId);
      window.setTimeout(() => {
        this.dispatch('trip:locations_snapshot', locs, true);
        const driverLoc = locs.find((l) => l.role === 'DRIVER');
        const driverPos = driverLoc
          ? { lat: driverLoc.lat, lng: driverLoc.lng }
          : trip
            ? { lat: trip.origin_lat, lng: trip.origin_lng }
            : null;
        if (driverPos) {
          this.broadcastEtasForTrip(tripId, driverPos, world, true);
        }
      }, 20);
      return this;
    }

    if (event === 'location:update' && args[0] && typeof args[0] === 'object') {
      const payload = args[0] as {
        tripId: string;
        role: UserMode;
        lat: number;
        lng: number;
        heading?: number | null;
        speedKmh?: number | null;
      };
      invalidateDemoCache();
      const world = loadDemoWorld();
      const currentUser = getActiveDemoUser(world);
      const loc: LiveLocation = {
        trip_id: payload.tripId,
        user_id: currentUser.id,
        full_name: currentUser.full_name,
        role: payload.role,
        lat: payload.lat,
        lng: payload.lng,
        heading: payload.heading ?? null,
        speed_kmh: payload.speedKmh ?? 24,
        updated_at: new Date().toISOString(),
      };
      upsertDemoLocation(world, payload.tripId, loc);
      saveDemoWorld(world);
      this.dispatch('location:broadcast', loc);
      if (payload.role === 'DRIVER') {
        this.broadcastEtasForTrip(payload.tripId, { lat: loc.lat, lng: loc.lng }, world);
      }
      return this;
    }

    return this;
  }

  dispatch(event: string, payload: unknown, localOnly = false): void {
    const set = this.listeners.get(event);
    if (set) {
      for (const fn of Array.from(set)) {
        try {
          fn(payload);
        } catch (err) {
          console.error('[DemoSocket] handler failed:', err);
        }
      }
    }
    if (!localOnly && event !== 'trip:locations_snapshot') {
      postCrossTab({
        senderId: TAB_INSTANCE_ID,
        type: 'socket-event',
        event,
        payload,
      });
    }
  }

  broadcastEtasForTrip(
    tripId: string,
    driverPos: { lat: number; lng: number },
    world: DemoWorldState,
    localOnly = false
  ): void {
    const trip = world.trips.find((t) => t.id === tripId);
    if (!trip) return;
    const campusEta = buildEta(driverPos, null);
    const pickupEtas: Record<string, LiveEtaSummary> = {};
    for (const stop of trip.pickup_points) {
      pickupEtas[stop.id] = buildEta(driverPos, { lat: stop.lat, lng: stop.lng });
    }
    this.dispatch('eta:update', { tripId, campusEta, pickupEtas }, localOnly);
  }

  disconnect(): void {
    // keep listeners cleanable without tearing down shared demo bus
  }
}

export const demoSocketBus = new DemoSocketBus();

// Reactive subscribers for DemoModeContext UI (speed, running state, active role)
const stateListeners = new Set<() => void>();
export function subscribeDemoState(fn: () => void): () => void {
  stateListeners.add(fn);
  return () => stateListeners.delete(fn);
}
function notifyDemoListeners(): void {
  for (const fn of Array.from(stateListeners)) fn();
}

// ---------- Geo & ETA Helpers ----------

function buildEta(
  driverPos: { lat: number; lng: number },
  pickupPos: { lat: number; lng: number } | null
): LiveEtaSummary {
  const now = Date.now();
  const campusKm = estimateRoadDistanceKm(driverPos, {
    lat: MAPUA_INTRAMUROS_COORDS[0],
    lng: MAPUA_INTRAMUROS_COORDS[1],
  });
  const campusMin = Math.max(1, Math.round((campusKm / 22) * 60));

  let pickupKm: number | null = null;
  let pickupMin: number | null = null;
  if (pickupPos) {
    pickupKm = estimateRoadDistanceKm(driverPos, pickupPos);
    pickupMin = pickupKm <= 0.15 ? 1 : Math.max(1, Math.round((pickupKm / 22) * 60));
  }

  return {
    driverToPickupMinutes: pickupMin,
    driverToPickupKm: pickupKm,
    etaToPickupIso: pickupMin != null ? new Date(now + pickupMin * 60_000).toISOString() : null,
    driverToCampusMinutes: campusMin,
    driverToCampusKm: campusKm,
    etaToCampusIso: new Date(now + campusMin * 60_000).toISOString(),
    calculatedAt: new Date(now).toISOString(),
    source: 'HAVERSINE_FALLBACK',
  };
}

function computeBearingDeg(from: [number, number], to: [number, number]): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const lat1 = toRad(from[0]);
  const lat2 = toRad(to[0]);
  const dLng = toRad(to[1] - from[1]);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

function upsertDemoLocation(world: DemoWorldState, tripId: string, loc: LiveLocation): void {
  const existing = world.liveLocations[tripId] || [];
  const idx = existing.findIndex((item) => item.user_id === loc.user_id);
  if (idx >= 0) {
    existing[idx] = loc;
  } else {
    existing.push(loc);
  }
  world.liveLocations[tripId] = existing;
}

// ---------- Initial Dual-Side Seed Data ----------

function createSeededDemoWorld(): DemoWorldState {
  const now = Date.now();
  // Seed primary demo trip 12 minutes ahead (inside the 20-min pre-departure start window)
  // so Driver Demo can start immediately while tomorrow's (+16h) trip shows the locked state.
  const in12Min = new Date(now + 12 * 60 * 1000).toISOString();
  const in16Hours = new Date(now + 16 * 60 * 60 * 1000);
  in16Hours.setMinutes(0, 0, 0);
  const in19Hours = new Date(now + 19 * 60 * 60 * 1000);
  in19Hours.setMinutes(30, 0, 0);
  const yesterday = new Date(now - 24 * 60 * 60 * 1000).toISOString();

  const driverUser: UserProfile = {
    id: DEMO_DRIVER_ID,
    email: 'brcdelacruz@mymail.mapua.edu.ph',
    full_name: 'Brian De la Cruz',
    university_role: 'STUDENT',
    department: 'School of Mechanical and Manufacturing Engineering (MME)',
    university_id_number: '2024162263',
    active_mode: 'DRIVER',
    can_drive: true,
    is_admin: true,
    email_verified: true,
    campus_id_verified: true,
    driver_verified: true,
    ticket_balance: 205,
    vehicle_make: 'Toyota',
    vehicle_model: 'RAV4',
    vehicle_color: 'Pearl White',
    vehicle_plate_number: 'BRI 8888',
    vehicle_seat_capacity: 4,
  };

  const riderUser: UserProfile = {
    id: DEMO_RIDER_ID,
    email: 'jdelacruz@mymail.mapua.edu.ph',
    full_name: 'Juan Dela Cruz',
    university_role: 'STUDENT',
    department: 'School of Information Technology (SOIT)',
    university_id_number: '2023104812',
    active_mode: 'RIDER',
    can_drive: true,
    is_admin: false,
    email_verified: true,
    campus_id_verified: true,
    driver_verified: false,
    ticket_balance: 145,
    vehicle_make: 'Toyota',
    vehicle_model: 'RAV4',
    vehicle_color: 'Pearl White',
    vehicle_plate_number: 'BRI 8888',
    vehicle_seat_capacity: 4,
  };

  const tripNorthStops: PickupPoint[] = [
    {
      id: 'demo-stop-rotonda',
      trip_id: 'demo-trip-north',
      label: 'Welcome Rotonda',
      address: 'Quezon Ave cor. España Blvd, Sampaloc, Manila',
      lat: 14.6182,
      lng: 121.0002,
      sequence_order: 1,
      estimated_offset_minutes: 15,
    },
    {
      id: 'demo-stop-ust',
      trip_id: 'demo-trip-north',
      label: 'UST España Gate 2',
      address: 'España Blvd, Sampaloc, Manila',
      lat: 14.6095,
      lng: 120.9896,
      sequence_order: 2,
      estimated_offset_minutes: 23,
    },
  ];

  const tripEastStops: PickupPoint[] = [
    {
      id: 'demo-stop-cubao',
      trip_id: 'demo-trip-east',
      label: 'Gateway / Cubao',
      address: 'Aurora Blvd, Araneta City, Quezon City',
      lat: 14.6225,
      lng: 121.0531,
      sequence_order: 1,
      estimated_offset_minutes: 9,
    },
    {
      id: 'demo-stop-stamesa',
      trip_id: 'demo-trip-east',
      label: 'SM Sta. Mesa / V. Mapa',
      address: 'R. Magsaysay Blvd, Sta. Mesa, Manila',
      lat: 14.6041,
      lng: 121.0185,
      sequence_order: 2,
      estimated_offset_minutes: 20,
    },
  ];

  const tripSouthStops: PickupPoint[] = [
    {
      id: 'demo-stop-ayala',
      trip_id: 'demo-trip-south',
      label: 'One Ayala / Makati',
      address: 'Ayala Ave cor. EDSA, Makati',
      lat: 14.557,
      lng: 121.0232,
      sequence_order: 1,
      estimated_offset_minutes: 22,
    },
    {
      id: 'demo-stop-buendia',
      trip_id: 'demo-trip-south',
      label: 'LRT Gil Puyat / Taft',
      address: 'Taft Ave cor. Sen. Gil Puyat Ave, Pasay',
      lat: 14.5542,
      lng: 120.9972,
      sequence_order: 2,
      estimated_offset_minutes: 31,
    },
  ];

  const tripPastStops: PickupPoint[] = [
    {
      id: 'demo-stop-past-1',
      trip_id: 'demo-trip-past',
      label: 'Welcome Rotonda',
      address: 'Quezon Ave cor. España Blvd, Manila',
      lat: 14.6182,
      lng: 121.0002,
      sequence_order: 1,
      estimated_offset_minutes: 15,
    },
  ];

  const trips: Trip[] = [
    {
      id: 'demo-trip-north',
      driver_id: DEMO_DRIVER_ID,
      driver_name: driverUser.full_name,
      driver_role: 'STUDENT',
      driver_department: driverUser.department,
      driver_verified: true,
      driver_avg_rating: 4.9,
      driver_rating_count: 34,
      vehicle_make: 'Toyota',
      vehicle_model: 'RAV4',
      vehicle_color: 'Pearl White',
      vehicle_plate_number: 'BRI 8888',
      origin_name: 'SM City North EDSA',
      origin_lat: 14.6565,
      origin_lng: 121.0305,
      destination_name: 'Mapúa University Intramuros',
      destination_lat: MAPUA_INTRAMUROS_COORDS[0],
      destination_lng: MAPUA_INTRAMUROS_COORDS[1],
      trip_direction: 'TO_CAMPUS',
      departure_time: in12Min,
      total_seats: 4,
      available_seats: 1,
      distance_km: 11.2,
      ticket_color: 'BLUE',
      ticket_cost: 20,
      payout_php: 100,
      status: 'SCHEDULED',
      notes: 'Pearl White RAV4 · Hazard lights on near the footbridge.',
      pickup_points: tripNorthStops,
    },
    {
      id: 'demo-trip-east',
      driver_id: 'demo-driver-miguel',
      driver_name: 'Engr. Miguel Reyes',
      driver_role: 'FACULTY',
      driver_department: 'School of Civil, Environmental, and Geological Engineering (SCEGE)',
      driver_verified: true,
      driver_avg_rating: 4.9,
      driver_rating_count: 52,
      vehicle_make: 'Honda',
      vehicle_model: 'BR-V',
      vehicle_color: 'Silver',
      vehicle_plate_number: 'NAE 7412',
      origin_name: 'LRT Katipunan Station',
      origin_lat: 14.6309,
      origin_lng: 121.0726,
      destination_name: 'Mapúa University Intramuros',
      destination_lat: MAPUA_INTRAMUROS_COORDS[0],
      destination_lng: MAPUA_INTRAMUROS_COORDS[1],
      trip_direction: 'TO_CAMPUS',
      departure_time: in16Hours.toISOString(),
      total_seats: 4,
      available_seats: 3,
      distance_km: 12.8,
      ticket_color: 'GOLD',
      ticket_cost: 35,
      payout_php: 175,
      status: 'SCHEDULED',
      notes: 'Westbound Aurora loading bay near Starbucks.',
      pickup_points: tripEastStops,
    },
    {
      id: 'demo-trip-south',
      driver_id: 'demo-driver-camille',
      driver_name: 'Camille Mendoza',
      driver_role: 'STUDENT',
      driver_department: 'School of Architecture, Industrial Design, and the Built Environment (ARIDBE)',
      driver_verified: true,
      driver_avg_rating: 4.8,
      driver_rating_count: 19,
      vehicle_make: 'Toyota',
      vehicle_model: 'Vios',
      vehicle_color: 'Obsidian Gray',
      vehicle_plate_number: 'NCM 2190',
      origin_name: 'Alabang Town Center',
      origin_lat: 14.4241,
      origin_lng: 121.0289,
      destination_name: 'Mapúa University Intramuros',
      destination_lat: MAPUA_INTRAMUROS_COORDS[0],
      destination_lng: MAPUA_INTRAMUROS_COORDS[1],
      trip_direction: 'TO_CAMPUS',
      departure_time: in19Hours.toISOString(),
      total_seats: 3,
      available_seats: 2,
      distance_km: 21.4,
      ticket_color: 'GOLD',
      ticket_cost: 35,
      payout_php: 175,
      status: 'SCHEDULED',
      notes: 'Taking Skyway Stage 3 exit to Taft Ave.',
      pickup_points: tripSouthStops,
    },
    {
      id: 'demo-trip-past',
      driver_id: DEMO_DRIVER_ID,
      driver_name: driverUser.full_name,
      driver_role: 'STUDENT',
      driver_department: driverUser.department,
      driver_verified: true,
      driver_avg_rating: 4.9,
      driver_rating_count: 34,
      vehicle_make: 'Toyota',
      vehicle_model: 'RAV4',
      vehicle_color: 'Pearl White',
      vehicle_plate_number: 'BRI 8888',
      origin_name: 'SM City North EDSA',
      origin_lat: 14.6565,
      origin_lng: 121.0305,
      destination_name: 'Mapúa University Intramuros',
      destination_lat: MAPUA_INTRAMUROS_COORDS[0],
      destination_lng: MAPUA_INTRAMUROS_COORDS[1],
      trip_direction: 'TO_CAMPUS',
      departure_time: yesterday,
      total_seats: 4,
      available_seats: 2,
      distance_km: 11.2,
      ticket_color: 'BLUE',
      ticket_cost: 20,
      payout_php: 100,
      status: 'COMPLETED',
      notes: 'Smooth morning ride along España.',
      pickup_points: tripPastStops,
    },
  ];

  const bookings: TripBookingItem[] = [
    {
      id: 'demo-bk-juan',
      trip_id: 'demo-trip-north',
      rider_id: DEMO_RIDER_ID,
      rider_name: riderUser.full_name,
      rider_role: 'STUDENT',
      rider_department: 'BS Computer Science · SOIT',
      rider_university_id: '2023104812',
      rider_avg_rating: 4.9,
      rider_rating_count: 18,
      driver_avg_rating: 4.9,
      driver_rating_count: 34,
      pickup_point_id: 'demo-stop-rotonda',
      pickup_label: 'Welcome Rotonda',
      pickup_address: 'Quezon Ave cor. España Blvd, Sampaloc, Manila',
      pickup_sequence: 1,
      pickup_lat: 14.6182,
      pickup_lng: 121.0002,
      seats_booked: 2,
      distance_km: 5.4,
      ticket_color: 'BLUE',
      tickets_escrowed: 40,
      payout_php: 200,
      completion_pin: '4821',
      rider_confirmed: false,
      driver_redeemed: false,
      status: 'CONFIRMED',
      booked_at: new Date(now - 14 * 60 * 60 * 1000).toISOString(),
    },
    {
      id: 'demo-bk-mika',
      trip_id: 'demo-trip-north',
      rider_id: 'demo-rider-mika',
      rider_name: 'Mikaela Reyes',
      rider_role: 'STUDENT',
      rider_department: 'BS Architecture · ARIDBE',
      rider_university_id: '2024112090',
      rider_avg_rating: 5.0,
      rider_rating_count: 27,
      driver_avg_rating: 4.9,
      driver_rating_count: 34,
      pickup_point_id: 'demo-stop-ust',
      pickup_label: 'UST España Gate 2',
      pickup_address: 'España Blvd, Sampaloc, Manila',
      pickup_sequence: 2,
      pickup_lat: 14.6095,
      pickup_lng: 120.9896,
      seats_booked: 1,
      distance_km: 3.1,
      ticket_color: 'GREEN',
      tickets_escrowed: 10,
      payout_php: 50,
      completion_pin: '7390',
      rider_confirmed: true,
      driver_redeemed: false,
      status: 'CONFIRMED',
      booked_at: new Date(now - 13 * 60 * 60 * 1000).toISOString(),
    },
    {
      id: 'demo-bk-past-1',
      trip_id: 'demo-trip-past',
      rider_id: DEMO_RIDER_ID,
      rider_name: riderUser.full_name,
      rider_role: 'STUDENT',
      rider_department: 'BS Computer Science · SOIT',
      rider_university_id: '2023104812',
      rider_avg_rating: 4.9,
      rider_rating_count: 18,
      driver_avg_rating: 4.9,
      driver_rating_count: 34,
      pickup_point_id: 'demo-stop-past-1',
      pickup_label: 'Welcome Rotonda',
      pickup_address: 'Quezon Ave cor. España Blvd, Manila',
      pickup_sequence: 1,
      pickup_lat: 14.6182,
      pickup_lng: 121.0002,
      seats_booked: 2,
      distance_km: 5.4,
      ticket_color: 'BLUE',
      tickets_escrowed: 40,
      payout_php: 200,
      completion_pin: '1902',
      rider_confirmed: true,
      driver_redeemed: false,
      status: 'COMPLETED',
      booked_at: new Date(now - 38 * 60 * 60 * 1000).toISOString(),
    },
  ];

  const messages: Record<string, DemoChatMessage[]> = {
    'demo-trip-north': [
      {
        id: 'demo-msg-1',
        trip_id: 'demo-trip-north',
        sender_id: DEMO_RIDER_ID,
        sender_role: 'RIDER',
        sender_name: riderUser.full_name,
        sender_university_role: 'STUDENT',
        message: 'Good morning! Waiting right outside Burger King Welcome Rotonda.',
        created_at: new Date(now - 8 * 60 * 1000).toISOString(),
      },
      {
        id: 'demo-msg-2',
        trip_id: 'demo-trip-north',
        sender_id: 'demo-rider-mika',
        sender_role: 'RIDER',
        sender_name: 'Mikaela Reyes',
        sender_university_role: 'STUDENT',
        message: 'Heading down to UST España Gate 2 footbridge now!',
        created_at: new Date(now - 4 * 60 * 1000).toISOString(),
      },
    ],
  };

  const liveLocations: Record<string, LiveLocation[]> = {
    'demo-trip-north': [
      {
        trip_id: 'demo-trip-north',
        user_id: DEMO_DRIVER_ID,
        full_name: driverUser.full_name,
        role: 'DRIVER',
        lat: 14.6565,
        lng: 121.0305,
        heading: 218,
        speed_kmh: 0,
        updated_at: new Date(now - 20_000).toISOString(),
      },
      {
        trip_id: 'demo-trip-north',
        user_id: DEMO_RIDER_ID,
        full_name: riderUser.full_name,
        role: 'RIDER',
        lat: 14.6186,
        lng: 121.0006,
        heading: null,
        speed_kmh: 0,
        updated_at: new Date(now - 12_000).toISOString(),
      },
      {
        trip_id: 'demo-trip-north',
        user_id: 'demo-rider-mika',
        full_name: 'Mikaela Reyes',
        role: 'RIDER',
        lat: 14.6098,
        lng: 120.9893,
        heading: null,
        speed_kmh: 0,
        updated_at: new Date(now - 18_000).toISOString(),
      },
    ],
  };

  const transactions: Record<string, TicketTransaction[]> = {
    [DEMO_DRIVER_ID]: [
      {
        id: 'demo-tx-d1',
        tx_type: 'TRIP_PAYOUT',
        ticket_color: 'BLUE',
        amount: 40,
        balance_after: 205,
        description: 'Trip payout (Blue Ticket, 5.4 km) from Juan Dela Cruz to Mapúa Intramuros',
        counterparty_name: 'Juan Dela Cruz',
        trip_id: 'demo-trip-past',
        booking_id: 'demo-bk-past-1',
        distance_km: 5.4,
        payout_php: 200,
        pickup_label: 'Welcome Rotonda',
        destination_name: 'Mapúa University Intramuros',
        created_at: yesterday,
      },
      {
        id: 'demo-tx-d2',
        tx_type: 'WELCOME_BONUS',
        ticket_color: 'GREEN',
        amount: 100,
        balance_after: 100,
        description: 'Mapúa Intramuros welcome starter tickets',
        created_at: new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString(),
      },
    ],
    [DEMO_RIDER_ID]: [
      {
        id: 'demo-tx-r1',
        tx_type: 'BOOKING_ESCROW',
        ticket_color: 'BLUE',
        amount: -40,
        balance_after: 145,
        description: 'Held 40 Blue Tickets for 2 seats from Welcome Rotonda to Mapúa Intramuros',
        counterparty_name: driverUser.full_name,
        trip_id: 'demo-trip-north',
        booking_id: 'demo-bk-juan',
        distance_km: 5.4,
        payout_php: 200,
        pickup_label: 'Welcome Rotonda',
        destination_name: 'Mapúa University Intramuros',
        created_at: new Date(now - 14 * 60 * 60 * 1000).toISOString(),
      },
      {
        id: 'demo-tx-r2',
        tx_type: 'WELCOME_BONUS',
        ticket_color: 'GREEN',
        amount: 100,
        balance_after: 185,
        description: 'Mapúa Intramuros welcome starter tickets',
        created_at: new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString(),
      },
    ],
  };

  return {
    activeRole: 'DRIVER',
    driverUser,
    riderUser,
    trips,
    bookings,
    messages,
    liveLocations,
    transactions,
    payoutRequests: [],
    ratings: {
      [DEMO_DRIVER_ID]: [
        {
          id: 'demo-rev-1',
          stars: 5,
          comment: 'Safe driving · On time — Very smooth drive down España!',
          rater_role: 'RIDER',
          rater_name: 'Mikaela Reyes',
          rater_university_role: 'STUDENT',
          origin_name: 'SM City North EDSA',
          created_at: yesterday,
        },
      ],
      [DEMO_RIDER_ID]: [
        {
          id: 'demo-rev-2',
          stars: 5,
          comment: 'Ready at pick-up · Great communication',
          rater_role: 'DRIVER',
          rater_name: driverUser.full_name,
          rater_university_role: 'STUDENT',
          origin_name: 'SM City North EDSA',
          created_at: yesterday,
        },
      ],
    },
  };
}

let cachedWorld: DemoWorldState | null = null;

function invalidateDemoCache(): void {
  cachedWorld = null;
}

function loadDemoWorld(): DemoWorldState {
  if (cachedWorld) return cachedWorld;
  try {
    const raw = localStorage.getItem(DEMO_WORLD_KEY);
    if (raw) {
      cachedWorld = JSON.parse(raw) as DemoWorldState;
      return cachedWorld;
    }
  } catch {
    // ignore corrupted storage
  }
  cachedWorld = createSeededDemoWorld();
  saveDemoWorld(cachedWorld);
  return cachedWorld;
}

function saveDemoWorld(world: DemoWorldState): void {
  cachedWorld = world;
  try {
    localStorage.setItem(DEMO_WORLD_KEY, JSON.stringify(world));
  } catch {
    // ignore storage quota
  }
  postCrossTab({ senderId: TAB_INSTANCE_ID, type: 'world-updated' });
}

// Keep Demo World & live map events synced across side-by-side browser tabs (e.g. Driver Tab + Rider Tab)
if (typeof window !== 'undefined') {
  if (syncChannel) {
    syncChannel.onmessage = (ev: MessageEvent<DemoCrossTabMessage>) => {
      const msg = ev.data;
      if (!msg || msg.senderId === TAB_INSTANCE_ID) return;
      invalidateDemoCache();
      if (msg.type === 'socket-event') {
        demoSocketBus.dispatch(msg.event, msg.payload, true);
      }
      notifyDemoListeners();
    };
  }
  window.addEventListener('storage', (ev) => {
    if (ev.key === DEMO_WORLD_KEY) {
      invalidateDemoCache();
      notifyDemoListeners();
    }
  });
}

function getTabRole(world: DemoWorldState): UserMode {
  try {
    const saved = sessionStorage.getItem(DEMO_TAB_ROLE_KEY);
    if (saved === 'DRIVER' || saved === 'RIDER') return saved;
    sessionStorage.setItem(DEMO_TAB_ROLE_KEY, world.activeRole);
  } catch {
    // ignore storage errors
  }
  return world.activeRole;
}

export function getActiveDemoUser(world = loadDemoWorld()): UserProfile {
  const role = getTabRole(world);
  return role === 'DRIVER'
    ? { ...world.driverUser, active_mode: 'DRIVER' }
    : { ...world.riderUser, active_mode: 'RIDER' };
}

export function getDemoActiveRole(): UserMode {
  return getTabRole(loadDemoWorld());
}

export function setDemoActiveRole(mode: UserMode): UserProfile {
  try {
    sessionStorage.setItem(DEMO_TAB_ROLE_KEY, mode);
  } catch {
    // ignore
  }
  const world = loadDemoWorld();
  world.activeRole = mode;
  saveDemoWorld(world);
  notifyDemoListeners();
  return getActiveDemoUser(world);
}

export function resetDemoWorld(): void {
  stopDemoDriveSimulation();
  const prevRole = loadDemoWorld().activeRole;
  const fresh = createSeededDemoWorld();
  fresh.activeRole = prevRole;
  saveDemoWorld(fresh);
  demoSocketBus.dispatch('trip:status', {
    tripId: 'demo-trip-north',
    status: 'SCHEDULED',
    originName: 'SM City North EDSA',
  });
  notifyDemoListeners();
}

// ---------- Shared Drive Simulation (Synchronized Across Both Driver & Rider Views) ----------

let simTimer: number | null = null;
let simTripId: string | null = null;
let simRoutePoints: [number, number][] = [];
let simIndex = 0;
let simSpeed: 1 | 2 = 1;

export function getDemoDriveSimState(): {
  running: boolean;
  tripId: string | null;
  speed: 1 | 2;
  progress: number;
} {
  return {
    running: simTimer !== null,
    tripId: simTripId,
    speed: simSpeed,
    progress: simRoutePoints.length > 1 ? simIndex / (simRoutePoints.length - 1) : 0,
  };
}

export function setDemoDriveSimSpeed(speed: 1 | 2): void {
  simSpeed = speed;
  if (simTimer !== null && simTripId) {
    const activeId = simTripId;
    window.clearInterval(simTimer);
    simTimer = null;
    startIntervalLoop(activeId);
  }
  notifyDemoListeners();
}

function interpolateLine(points: [number, number][], targetSteps = 75): [number, number][] {
  if (points.length >= targetSteps) return points;
  if (points.length < 2) return points;
  const out: [number, number][] = [];
  const segs = points.length - 1;
  const perSeg = Math.max(4, Math.ceil(targetSteps / segs));
  for (let i = 0; i < segs; i++) {
    const [aLat, aLng] = points[i];
    const [bLat, bLng] = points[i + 1];
    for (let s = 0; s < perSeg; s++) {
      const t = s / perSeg;
      out.push([aLat + (bLat - aLat) * t, aLng + (bLng - aLng) * t]);
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

function startIntervalLoop(tripId: string): void {
  const intervalMs = simSpeed === 2 ? 420 : 850;
  simTimer = window.setInterval(() => {
    invalidateDemoCache();
    const world = loadDemoWorld();
    const trip = world.trips.find((t) => t.id === tripId);
    if (!trip || trip.status !== 'IN_PROGRESS') {
      stopDemoDriveSimulation();
      return;
    }
    const stride = Math.max(1, Math.floor(simRoutePoints.length / 65));
    const prevPt = simRoutePoints[Math.min(simIndex, simRoutePoints.length - 1)];
    const nextIdx = Math.min(simRoutePoints.length - 1, simIndex + stride);
    const nextPt = simRoutePoints[nextIdx];
    simIndex = nextIdx;

    const heading =
      prevPt && (Math.abs(nextPt[0] - prevPt[0]) > 1e-6 || Math.abs(nextPt[1] - prevPt[1]) > 1e-6)
        ? computeBearingDeg(prevPt, nextPt)
        : 205;

    const driverLoc: LiveLocation = {
      trip_id: tripId,
      user_id: trip.driver_id,
      full_name: trip.driver_name,
      role: 'DRIVER',
      lat: nextPt[0],
      lng: nextPt[1],
      heading,
      speed_kmh: simSpeed === 2 ? 36 : 24,
      updated_at: new Date().toISOString(),
    };
    upsertDemoLocation(world, tripId, driverLoc);
    saveDemoWorld(world);
    demoSocketBus.dispatch('location:broadcast', driverLoc);
    demoSocketBus.broadcastEtasForTrip(tripId, { lat: nextPt[0], lng: nextPt[1] }, world);

    if (simIndex >= simRoutePoints.length - 1) {
      stopDemoDriveSimulation();
    } else {
      notifyDemoListeners();
    }
  }, intervalMs);
}

export async function startDemoDriveSimulation(tripId: string): Promise<void> {
  const world = loadDemoWorld();
  const trip = world.trips.find((t) => t.id === tripId);
  if (!trip) return;

  if (simTimer !== null && simTripId === tripId) return;
  stopDemoDriveSimulation();

  simTripId = tripId;
  const waypoints = [
    { lat: trip.origin_lat, lng: trip.origin_lng },
    ...trip.pickup_points.map((p) => ({ lat: p.lat, lng: p.lng })),
    { lat: trip.destination_lat, lng: trip.destination_lng },
  ];

  let coords: [number, number][] = [];
  if (trip.route_geojson?.coordinates && trip.route_geojson.coordinates.length >= 2) {
    coords = trip.route_geojson.coordinates.map(([lng, lat]) => [lat, lng]);
  } else {
    const road = await fetchRoadRoute(waypoints);
    coords = road.coordinates;
    if (coords.length >= 2) {
      const freshWorld = loadDemoWorld();
      const target = freshWorld.trips.find((t) => t.id === tripId);
      if (target) {
        target.route_geojson = {
          type: 'LineString',
          coordinates: coords.map(([lat, lng]) => [lng, lat]),
        };
        saveDemoWorld(freshWorld);
      }
    }
  }

  simRoutePoints = interpolateLine(
    coords.length >= 2 ? coords : waypoints.map((w) => [w.lat, w.lng] as [number, number])
  );
  // Continue from closest point to current driver position if already mid-route
  const existingDriver = (world.liveLocations[tripId] || []).find((l) => l.role === 'DRIVER');
  if (existingDriver) {
    let bestIdx = 0;
    let bestDist = Infinity;
    simRoutePoints.forEach((pt, idx) => {
      const d = (pt[0] - existingDriver.lat) ** 2 + (pt[1] - existingDriver.lng) ** 2;
      if (d < bestDist) {
        bestDist = d;
        bestIdx = idx;
      }
    });
    simIndex = bestIdx >= simRoutePoints.length - 2 ? 0 : bestIdx;
  } else {
    simIndex = 0;
  }

  startIntervalLoop(tripId);
  notifyDemoListeners();
}

export function stopDemoDriveSimulation(): void {
  if (simTimer !== null) {
    window.clearInterval(simTimer);
    simTimer = null;
  }
  notifyDemoListeners();
}

// ---------- Dual-Side Interactive Demo Triggers ----------

const EXTRA_DEMO_RIDERS = [
  { name: 'Sofia Navarro', dept: 'BS Civil Engineering · SCEGE', rating: 4.9 },
  { name: 'Liam Bautista', dept: 'BS Computer Engineering · EECE', rating: 5.0 },
  { name: 'Andrei Lim', dept: 'BS Electronics Engineering · EECE', rating: 4.8 },
  { name: 'Claire Villanueva', dept: 'BS Industrial Engineering · IE-EMG', rating: 4.9 },
];

export type DemoSimEvent =
  | 'NEW_BOOKING'
  | 'RIDER_MESSAGE'
  | 'RIDER_WALK_CURB'
  | 'RIDER_CONFIRM_ARRIVAL'
  | 'DRIVER_START_TRIP'
  | 'DRIVER_QUICK_REPLY'
  | 'DRIVER_MARK_BOARDED'
  | 'DRIVER_COMPLETE_TRIP';

export function triggerDemoEvent(event: DemoSimEvent): string {
  const world = loadDemoWorld();
  const primaryTrip =
    world.trips.find((t) => t.driver_id === DEMO_DRIVER_ID && t.status === 'IN_PROGRESS') ||
    world.trips.find((t) => t.driver_id === DEMO_DRIVER_ID && t.status === 'SCHEDULED') ||
    world.trips[0];

  if (!primaryTrip) return 'No active demo trip available.';

  if (event === 'NEW_BOOKING') {
    const stop = primaryTrip.pickup_points[Math.floor(Math.random() * primaryTrip.pickup_points.length)];
    const rider = EXTRA_DEMO_RIDERS[Math.floor(Math.random() * EXTRA_DEMO_RIDERS.length)];
    const distKm = stop
      ? estimateRoadDistanceKm(
          { lat: stop.lat, lng: stop.lng },
          { lat: MAPUA_INTRAMUROS_COORDS[0], lng: MAPUA_INTRAMUROS_COORDS[1] }
        )
      : 6.2;
    const tier = getTicketTierByDistance(distKm);
    const riderId = `demo-rider-sim-${Date.now()}`;
    const bookingId = `demo-bk-sim-${Date.now()}`;
    const pin = String(Math.floor(1000 + Math.random() * 9000));

    const newBooking: TripBookingItem = {
      id: bookingId,
      trip_id: primaryTrip.id,
      rider_id: riderId,
      rider_name: rider.name,
      rider_role: 'STUDENT',
      rider_department: rider.dept,
      rider_avg_rating: rider.rating,
      rider_rating_count: 14,
      pickup_point_id: stop?.id || 'demo-stop-1',
      pickup_label: stop?.label || primaryTrip.origin_name,
      pickup_address: stop?.address || primaryTrip.origin_name,
      pickup_sequence: stop?.sequence_order || 1,
      pickup_lat: stop?.lat || primaryTrip.origin_lat,
      pickup_lng: stop?.lng || primaryTrip.origin_lng,
      seats_booked: 1,
      distance_km: distKm,
      ticket_color: tier.color,
      tickets_escrowed: tier.ticketCost,
      payout_php: tier.payoutPhp,
      completion_pin: pin,
      rider_confirmed: false,
      status: 'CONFIRMED',
      booked_at: new Date().toISOString(),
    };

    world.bookings.push(newBooking);
    primaryTrip.available_seats = Math.max(0, primaryTrip.available_seats - 1);

    const riderLoc: LiveLocation = {
      trip_id: primaryTrip.id,
      user_id: riderId,
      full_name: rider.name,
      role: 'RIDER',
      lat: (stop?.lat || primaryTrip.origin_lat) + (Math.random() - 0.5) * 0.0008,
      lng: (stop?.lng || primaryTrip.origin_lng) + (Math.random() - 0.5) * 0.0008,
      updated_at: new Date().toISOString(),
    };
    upsertDemoLocation(world, primaryTrip.id, riderLoc);
    saveDemoWorld(world);

    demoSocketBus.dispatch('booking:updated', {
      tripId: primaryTrip.id,
      bookingId,
      status: 'CONFIRMED',
    });
    demoSocketBus.dispatch('location:broadcast', riderLoc);
    notifyDemoListeners();
    return `${rider.name} booked 1 seat at ${newBooking.pickup_label} (PIN ${pin}).`;
  }

  if (event === 'RIDER_MESSAGE') {
    const phrases = [
      'Wearing a Cardinal red Mapúa hoodie right by the pedestrian overpass!',
      'At the pick-up landmark now — see you soon!',
      'Quick check, are you near Welcome Rotonda?',
    ];
    const text = phrases[Math.floor(Math.random() * phrases.length)];
    const msg: DemoChatMessage = {
      id: `demo-msg-${Date.now()}`,
      trip_id: primaryTrip.id,
      sender_id: DEMO_RIDER_ID,
      sender_role: 'RIDER',
      sender_name: world.riderUser.full_name,
      sender_university_role: 'STUDENT',
      message: text,
      created_at: new Date().toISOString(),
    };
    world.messages[primaryTrip.id] = [...(world.messages[primaryTrip.id] || []), msg];
    saveDemoWorld(world);
    demoSocketBus.dispatch('chat:message', msg);
    notifyDemoListeners();
    return `Rider message received: "${text}"`;
  }

  if (event === 'RIDER_WALK_CURB') {
    const locs = world.liveLocations[primaryTrip.id] || [];
    const juanLoc = locs.find((l) => l.user_id === DEMO_RIDER_ID);
    const stop = primaryTrip.pickup_points[0];
    if (stop) {
      const nextLoc: LiveLocation = {
        trip_id: primaryTrip.id,
        user_id: DEMO_RIDER_ID,
        full_name: world.riderUser.full_name,
        role: 'RIDER',
        lat: juanLoc ? juanLoc.lat + (stop.lat - juanLoc.lat) * 0.45 : stop.lat + 0.0002,
        lng: juanLoc ? juanLoc.lng + (stop.lng - juanLoc.lng) * 0.45 : stop.lng + 0.0002,
        updated_at: new Date().toISOString(),
      };
      upsertDemoLocation(world, primaryTrip.id, nextLoc);
      saveDemoWorld(world);
      demoSocketBus.dispatch('location:broadcast', nextLoc);
      return `${world.riderUser.full_name} moved closer to ${stop.label}.`;
    }
    return 'Updated rider pin location.';
  }

  if (event === 'RIDER_CONFIRM_ARRIVAL') {
    const target = world.bookings.find(
      (b) =>
        b.trip_id === primaryTrip.id &&
        (b.status === 'CONFIRMED' || b.status === 'BOARDED') &&
        !b.rider_confirmed
    );
    if (!target) return 'All active riders on this trip already confirmed arrival.';
    target.rider_confirmed = true;
    saveDemoWorld(world);
    demoSocketBus.dispatch('booking:updated', {
      tripId: primaryTrip.id,
      bookingId: target.id,
      riderConfirmed: true,
    });
    notifyDemoListeners();
    return `${target.rider_name} confirmed arrival in the Rider app.`;
  }

  if (event === 'DRIVER_START_TRIP') {
    primaryTrip.status = 'IN_PROGRESS';
    saveDemoWorld(world);
    demoSocketBus.dispatch('trip:status', {
      tripId: primaryTrip.id,
      status: 'IN_PROGRESS',
      originName: primaryTrip.origin_name,
    });
    void startDemoDriveSimulation(primaryTrip.id);
    notifyDemoListeners();
    return `${primaryTrip.driver_name} started the live trip from ${primaryTrip.origin_name}.`;
  }

  if (event === 'DRIVER_QUICK_REPLY') {
    const msg: DemoChatMessage = {
      id: `demo-msg-${Date.now()}`,
      trip_id: primaryTrip.id,
      sender_id: primaryTrip.driver_id,
      sender_role: 'DRIVER',
      sender_name: primaryTrip.driver_name,
      sender_university_role: primaryTrip.driver_role,
      message: '5 mins away — look for my Pearl White RAV4 (BRI 8888) with hazard lights on.',
      created_at: new Date().toISOString(),
    };
    world.messages[primaryTrip.id] = [...(world.messages[primaryTrip.id] || []), msg];
    saveDemoWorld(world);
    demoSocketBus.dispatch('chat:message', msg);
    notifyDemoListeners();
    return `Driver sent quick-reply to Trip Chat.`;
  }

  if (event === 'DRIVER_MARK_BOARDED') {
    const juanBk = world.bookings.find(
      (b) => b.trip_id === primaryTrip.id && b.rider_id === DEMO_RIDER_ID && b.status === 'CONFIRMED'
    );
    if (!juanBk) return 'Rider is already picked up or has no pending booking.';
    juanBk.status = 'BOARDED';
    saveDemoWorld(world);
    demoSocketBus.dispatch('booking:updated', {
      tripId: primaryTrip.id,
      bookingId: juanBk.id,
      status: 'BOARDED',
    });
    notifyDemoListeners();
    return `Driver marked ${juanBk.rider_name} as picked up!`;
  }

  if (event === 'DRIVER_COMPLETE_TRIP') {
    const active = world.bookings.filter(
      (b) => b.trip_id === primaryTrip.id && (b.status === 'CONFIRMED' || b.status === 'BOARDED')
    );
    let earned = 0;
    for (const b of active) {
      b.status = 'COMPLETED';
      b.rider_confirmed = true;
      earned += b.tickets_escrowed;
    }
    primaryTrip.status = 'COMPLETED';
    world.driverUser.ticket_balance += earned;
    stopDemoDriveSimulation();
    saveDemoWorld(world);
    demoSocketBus.dispatch('trip:status', {
      tripId: primaryTrip.id,
      status: 'COMPLETED',
      originName: primaryTrip.origin_name,
    });
    notifyDemoListeners();
    return `Trip arrived at Mapúa Intramuros! ${earned} Cardinal Tickets released.`;
  }

  return 'Done.';
}

// ---------- Demo API Router Shim ----------

function enrichTripForUser(trip: Trip, userId: string, world: DemoWorldState): Trip {
  const tripBookings = world.bookings.filter(
    (b) => b.trip_id === trip.id && (b.status === 'CONFIRMED' || b.status === 'BOARDED' || b.status === 'COMPLETED')
  );
  const myActiveBk = tripBookings.find(
    (b) => b.rider_id === userId && (b.status === 'CONFIRMED' || b.status === 'BOARDED')
  );
  const hoursUntil = (new Date(trip.departure_time).getTime() - Date.now()) / (1000 * 60 * 60);
  const bookingEligible = trip.status === 'SCHEDULED' && trip.available_seats > 0 && hoursUntil >= 12;

  return {
    ...trip,
    booking_eligible: bookingEligible,
    hours_until_departure: Number(hoursUntil.toFixed(1)),
    booking_window_reason:
      hoursUntil < 12 ? 'Booking closes 12 hours before departure.' : null,
    my_booking_id: myActiveBk?.id ?? null,
    my_booking_status: myActiveBk?.status ?? null,
    bookings:
      trip.driver_id === userId
        ? tripBookings
        : tripBookings.map((b) =>
            b.rider_id === userId ? b : { ...b, completion_pin: null }
          ),
  };
}

export async function handleDemoApiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const body = options.body ? JSON.parse(String(options.body)) : {};
  invalidateDemoCache();
  const world = loadDemoWorld();
  const currentUser = getActiveDemoUser(world);
  const [cleanPath, queryStr] = path.split('?');
  const params = new URLSearchParams(queryStr || '');

  // Auth & User Mode
  if (cleanPath === '/auth/me' && method === 'GET') {
    return { user: currentUser } as T;
  }

  if (cleanPath === '/users/mode' && method === 'PATCH') {
    const nextMode = (body.mode === 'DRIVER' ? 'DRIVER' : 'RIDER') as UserMode;
    const nextUser = setDemoActiveRole(nextMode);
    return { user: nextUser } as T;
  }

  if (cleanPath === '/users/me' && method === 'PATCH') {
    const target = world.activeRole === 'DRIVER' ? world.driverUser : world.riderUser;
    if (body.fullName) target.full_name = String(body.fullName);
    if (body.department) target.department = String(body.department);
    if (body.vehicle) {
      target.can_drive = true;
      target.vehicle_make = body.vehicle.make || target.vehicle_make;
      target.vehicle_model = body.vehicle.model || target.vehicle_model;
      target.vehicle_color = body.vehicle.color || target.vehicle_color;
      target.vehicle_plate_number = body.vehicle.plateNumber || target.vehicle_plate_number;
      target.vehicle_seat_capacity = Number(body.vehicle.seatCapacity || target.vehicle_seat_capacity || 4);
    }
    saveDemoWorld(world);
    notifyDemoListeners();
    return { user: getActiveDemoUser(world), message: 'Profile saved in Demo Mode.' } as T;
  }

  if (cleanPath === '/verifications/me' && method === 'GET') {
    return { requests: [] } as T;
  }

  // Suggest Pickups
  if (cleanPath === '/trips/suggest-pickups' && method === 'POST') {
    const originLat = Number(body.originLat ?? 14.6565);
    const originLng = Number(body.originLng ?? 121.0305);
    const targetStops = Math.min(Math.max(1, Number(body.totalSeats || 3)), 4);
    const catalog = [
      { label: 'Fisher Mall Q. Ave', address: 'Quezon Ave cor. Roosevelt, QC', lat: 14.6327, lng: 121.0196 },
      { label: 'Welcome Rotonda', address: 'Quezon Ave cor. España Blvd, Manila', lat: 14.6182, lng: 121.0002 },
      { label: 'UST España Gate 2', address: 'España Blvd, Sampaloc, Manila', lat: 14.6095, lng: 120.9896 },
      { label: 'Gateway / Cubao', address: 'Aurora Blvd, Cubao, QC', lat: 14.6225, lng: 121.0531 },
      { label: 'SM Sta. Mesa / V. Mapa', address: 'R. Magsaysay Blvd, Sta. Mesa, Manila', lat: 14.6041, lng: 121.0185 },
      { label: 'One Ayala / Makati', address: 'Ayala Ave cor. EDSA, Makati', lat: 14.557, lng: 121.0232 },
      { label: 'LRT Gil Puyat / Taft', address: 'Taft Ave cor. Gil Puyat, Pasay', lat: 14.5542, lng: 120.9972 },
      { label: 'DLSU / Vito Cruz', address: 'Taft Ave, Malate, Manila', lat: 14.5648, lng: 120.9932 },
      { label: 'Robinsons Manila', address: 'Taft Ave cor. Pedro Gil, Ermita', lat: 14.5764, lng: 120.9881 },
    ];
    const distOriginCampus = haversineKm(originLat, originLng, MAPUA_INTRAMUROS_COORDS[0], MAPUA_INTRAMUROS_COORDS[1]);
    const ranked = catalog
      .map((hub) => {
        const dFromOrigin = haversineKm(originLat, originLng, hub.lat, hub.lng);
        const dToCampus = haversineKm(hub.lat, hub.lng, MAPUA_INTRAMUROS_COORDS[0], MAPUA_INTRAMUROS_COORDS[1]);
        const detour = dFromOrigin + dToCampus - distOriginCampus;
        return { ...hub, dFromOrigin, detour };
      })
      .filter((h) => h.dFromOrigin > 0.6)
      .sort((a, b) => a.detour - b.detour)
      .slice(0, targetStops)
      .sort((a, b) => a.dFromOrigin - b.dFromOrigin);

    const suggestions = ranked.map((h, i) => ({
      label: h.label,
      address: h.address,
      lat: h.lat,
      lng: h.lng,
      estimatedOffsetMinutes: Math.max(6, Math.round((h.dFromOrigin / 22) * 60) + i * 3),
      source: 'TRANSIT_HUB' as const,
      reason: 'Popular Mapúa stop along corridor',
      distanceFromRouteKm: Number(Math.max(0.1, h.detour).toFixed(1)),
    }));

    return {
      suggestions,
      targetStops,
      routeDistanceKm: Number((distOriginCampus * 1.24).toFixed(1)),
    } as T;
  }

  // List Trips
  if (cleanPath === '/trips' && method === 'GET') {
    const mineOnly = params.get('mine') === 'true';
    const filtered = world.trips.filter((t) => {
      if (mineOnly) return t.driver_id === currentUser.id;
      return t.status === 'SCHEDULED' || t.status === 'IN_PROGRESS';
    });
    const trips = filtered
      .map((t) => enrichTripForUser(t, currentUser.id, world))
      .sort((a, b) => new Date(a.departure_time).getTime() - new Date(b.departure_time).getTime());
    return { trips } as T;
  }

  // Create Trip
  if (cleanPath === '/trips' && method === 'POST') {
    const depDate = new Date(body.departureTime);
    if (depDate.getTime() < Date.now() + 12 * 60 * 60 * 1000) {
      throw new Error('Trips must be scheduled at least 12 hours in advance so riders can pre-book.');
    }
    const rawStops = Array.isArray(body.pickupPoints) ? body.pickupPoints : [];
    if (rawStops.length === 0) {
      throw new Error('Please add at least one along-the-way pick-up point.');
    }
    const tripId = `demo-trip-${Date.now()}`;
    const originLat = Number(body.originLat);
    const originLng = Number(body.originLng);
    const waypoints = [
      { lat: originLat, lng: originLng },
      ...rawStops.map((p: { lat: number; lng: number }) => ({ lat: p.lat, lng: p.lng })),
      { lat: MAPUA_INTRAMUROS_COORDS[0], lng: MAPUA_INTRAMUROS_COORDS[1] },
    ];
    const road = await fetchRoadRoute(waypoints);
    const distanceKm =
      road.distanceKm > 0
        ? road.distanceKm
        : estimateRoadDistanceKm(
            { lat: originLat, lng: originLng },
            { lat: MAPUA_INTRAMUROS_COORDS[0], lng: MAPUA_INTRAMUROS_COORDS[1] }
          );
    const tier = getTicketTierByDistance(distanceKm);
    const totalSeats = Number(body.totalSeats || currentUser.vehicle_seat_capacity || 4);

    const pickupPoints: PickupPoint[] = rawStops.map(
      (
        p: { label: string; address: string; lat: number; lng: number; estimatedOffsetMinutes?: number },
        idx: number
      ) => ({
        id: `${tripId}-stop-${idx + 1}`,
        trip_id: tripId,
        label: p.label,
        address: p.address,
        lat: Number(p.lat),
        lng: Number(p.lng),
        sequence_order: idx + 1,
        estimated_offset_minutes: Number(p.estimatedOffsetMinutes ?? (idx + 1) * 10),
      })
    );

    const newTrip: Trip = {
      id: tripId,
      driver_id: currentUser.id,
      driver_name: currentUser.full_name,
      driver_role: currentUser.university_role,
      driver_department: currentUser.department,
      driver_verified: Boolean(currentUser.driver_verified),
      driver_avg_rating: 4.9,
      driver_rating_count: 34,
      vehicle_make: currentUser.vehicle_make || 'Toyota',
      vehicle_model: currentUser.vehicle_model || 'RAV4',
      vehicle_color: currentUser.vehicle_color || 'Pearl White',
      vehicle_plate_number: currentUser.vehicle_plate_number || 'BRI 8888',
      origin_name: String(body.originName || 'Metro Manila'),
      origin_lat: originLat,
      origin_lng: originLng,
      destination_name: 'Mapúa University Intramuros',
      destination_lat: MAPUA_INTRAMUROS_COORDS[0],
      destination_lng: MAPUA_INTRAMUROS_COORDS[1],
      trip_direction: 'TO_CAMPUS',
      departure_time: depDate.toISOString(),
      total_seats: totalSeats,
      available_seats: totalSeats,
      distance_km: distanceKm,
      ticket_color: tier.color,
      ticket_cost: tier.ticketCost,
      payout_php: tier.payoutPhp,
      status: 'SCHEDULED',
      notes: body.notes ? String(body.notes) : null,
      route_geojson:
        road.coordinates.length >= 2
          ? {
              type: 'LineString',
              coordinates: road.coordinates.map(([lat, lng]) => [lng, lat]),
            }
          : null,
      pickup_points: pickupPoints,
    };

    world.trips.unshift(newTrip);
    world.liveLocations[tripId] = [
      {
        trip_id: tripId,
        user_id: currentUser.id,
        full_name: currentUser.full_name,
        role: 'DRIVER',
        lat: originLat,
        lng: originLng,
        heading: 210,
        speed_kmh: 0,
        updated_at: new Date().toISOString(),
      },
    ];
    saveDemoWorld(world);
    notifyDemoListeners();
    return { trip: enrichTripForUser(newTrip, currentUser.id, world) } as T;
  }

  // Trip Details GET /trips/:id
  const tripDetailMatch = cleanPath.match(/^\/trips\/([^/]+)$/);
  if (tripDetailMatch && method === 'GET') {
    const tripId = tripDetailMatch[1];
    const trip = world.trips.find((t) => t.id === tripId);
    if (!trip) throw new Error('Trip not found.');

    const locs = world.liveLocations[tripId] || [];
    const driverLoc = locs.find((l) => l.role === 'DRIVER');
    const driverPos = driverLoc
      ? { lat: driverLoc.lat, lng: driverLoc.lng }
      : { lat: trip.origin_lat, lng: trip.origin_lng };
    const enriched = enrichTripForUser(trip, currentUser.id, world);
    const myBk = (enriched.bookings || []).find((b) => b.rider_id === currentUser.id);
    const pickupPos = myBk
      ? { lat: myBk.pickup_lat, lng: myBk.pickup_lng }
      : trip.pickup_points[0]
        ? { lat: trip.pickup_points[0].lat, lng: trip.pickup_points[0].lng }
        : null;

    return {
      trip: {
        ...enriched,
        live_locations: locs,
        eta: buildEta(driverPos, pickupPos),
      },
    } as T;
  }

  // Start Trip
  const tripStartMatch = cleanPath.match(/^\/trips\/([^/]+)\/start$/);
  if (tripStartMatch && method === 'POST') {
    const tripId = tripStartMatch[1];
    const trip = world.trips.find((t) => t.id === tripId && t.driver_id === currentUser.id);
    if (!trip) throw new Error('Trip not found or you are not the driver.');
    const startWindow = evaluateClientTripStartWindow(trip.departure_time);
    if (!startWindow.allowed) {
      throw new Error(startWindow.hint);
    }
    trip.status = 'IN_PROGRESS';
    const existingDriver = (world.liveLocations[trip.id] || []).find((l) => l.role === 'DRIVER');
    const driverLoc: LiveLocation = existingDriver || {
      trip_id: trip.id,
      user_id: trip.driver_id,
      full_name: trip.driver_name,
      role: 'DRIVER',
      lat: trip.origin_lat,
      lng: trip.origin_lng,
      heading: 205,
      speed_kmh: 22,
      updated_at: new Date().toISOString(),
    };
    upsertDemoLocation(world, trip.id, driverLoc);
    saveDemoWorld(world);
    demoSocketBus.dispatch('trip:status', {
      tripId: trip.id,
      status: 'IN_PROGRESS',
      originName: trip.origin_name,
    });
    demoSocketBus.dispatch('location:broadcast', driverLoc);
    demoSocketBus.broadcastEtasForTrip(trip.id, { lat: driverLoc.lat, lng: driverLoc.lng }, world);
    notifyDemoListeners();
    return { trip } as T;
  }

  // Complete Trip
  const tripCompleteMatch = cleanPath.match(/^\/trips\/([^/]+)\/complete$/);
  if (tripCompleteMatch && method === 'POST') {
    const tripId = tripCompleteMatch[1];
    const trip = world.trips.find((t) => t.id === tripId && t.driver_id === currentUser.id);
    if (!trip) throw new Error('Trip not found.');
    const pins: Record<string, string> = body.pins || {};
    const activeBks = world.bookings.filter(
      (b) => b.trip_id === tripId && (b.status === 'CONFIRMED' || b.status === 'BOARDED')
    );

    for (const bk of activeBks) {
      if (!bk.rider_confirmed) {
        const submitted = String(pins[bk.id] || '').trim();
        if (!bk.completion_pin || submitted !== bk.completion_pin) {
          throw new Error(
            `PIN mismatch for ${bk.rider_name}. Ask them to confirm arrival or enter PIN (Demo hint: ${bk.completion_pin}).`
          );
        }
      }
    }

    let totalTicketsPaid = 0;
    for (const bk of activeBks) {
      bk.status = 'COMPLETED';
      bk.rider_confirmed = true;
      totalTicketsPaid += bk.tickets_escrowed;
      world.driverUser.ticket_balance += bk.tickets_escrowed;
      const driverTx: TicketTransaction = {
        id: `demo-tx-${Date.now()}-${bk.id}`,
        tx_type: 'TRIP_PAYOUT',
        ticket_color: bk.ticket_color || 'BLUE',
        amount: bk.tickets_escrowed,
        balance_after: world.driverUser.ticket_balance,
        description: `Trip payout from ${bk.rider_name} to Mapúa Intramuros`,
        counterparty_name: bk.rider_name,
        trip_id: trip.id,
        booking_id: bk.id,
        distance_km: bk.distance_km,
        payout_php: bk.payout_php,
        pickup_label: bk.pickup_label,
        destination_name: trip.destination_name,
        created_at: new Date().toISOString(),
      };
      world.transactions[DEMO_DRIVER_ID] = [driverTx, ...(world.transactions[DEMO_DRIVER_ID] || [])];
    }

    trip.status = 'COMPLETED';
    stopDemoDriveSimulation();
    saveDemoWorld(world);
    demoSocketBus.dispatch('trip:status', {
      tripId: trip.id,
      status: 'COMPLETED',
      originName: trip.origin_name,
    });
    notifyDemoListeners();
    return {
      message: `Trip completed at Mapúa Intramuros! ${totalTicketsPaid} Cardinal Tickets transferred to your wallet.`,
      trip,
      completedBookingsCount: activeBks.length,
      totalTicketsPaid,
      driverBalanceAfter: world.driverUser.ticket_balance,
    } as T;
  }

  // Cancel Trip
  const tripCancelMatch = cleanPath.match(/^\/trips\/([^/]+)\/cancel$/);
  if (tripCancelMatch && method === 'POST') {
    const tripId = tripCancelMatch[1];
    const trip = world.trips.find((t) => t.id === tripId && t.driver_id === currentUser.id);
    if (!trip) throw new Error('Scheduled trip not found.');
    trip.status = 'CANCELLED';
    let refunded = 0;
    for (const b of world.bookings) {
      if (b.trip_id === tripId && (b.status === 'CONFIRMED' || b.status === 'BOARDED')) {
        b.status = 'REFUNDED';
        refunded += 1;
        if (b.rider_id === DEMO_RIDER_ID) {
          world.riderUser.ticket_balance += b.tickets_escrowed;
        }
      }
    }
    saveDemoWorld(world);
    demoSocketBus.dispatch('trip:status', {
      tripId: trip.id,
      status: 'CANCELLED',
      originName: trip.origin_name,
    });
    notifyDemoListeners();
    return {
      message: `Trip cancelled and ${refunded} rider booking(s) refunded.`,
      trip,
      refundedBookings: refunded,
    } as T;
  }

  // Edit Trip PATCH /trips/:id
  if (tripDetailMatch && method === 'PATCH') {
    const tripId = tripDetailMatch[1];
    const trip = world.trips.find((t) => t.id === tripId && t.driver_id === currentUser.id);
    if (!trip) throw new Error('Trip not found.');
    if (body.totalSeats != null) {
      const taken = trip.total_seats - trip.available_seats;
      trip.total_seats = Math.max(taken, Number(body.totalSeats));
      trip.available_seats = Math.max(0, trip.total_seats - taken);
    }
    if (body.notes !== undefined) trip.notes = String(body.notes);
    if (body.departureTime) trip.departure_time = String(body.departureTime);
    saveDemoWorld(world);
    demoSocketBus.dispatch('trip:updated', { tripId: trip.id, originName: trip.origin_name });
    return { message: 'Trip details updated.', trip } as T;
  }

  // Bookings: My bookings
  if (cleanPath === '/bookings/me' && method === 'GET') {
    const mine = world.bookings
      .filter((b) => b.rider_id === currentUser.id)
      .map((b) => {
        const t = world.trips.find((tr) => tr.id === b.trip_id);
        return {
          ...b,
          origin_name: t?.origin_name,
          destination_name: t?.destination_name,
          trip_direction: t?.trip_direction,
          departure_time: t?.departure_time,
          trip_status: t?.status,
          driver_name: t?.driver_name,
          vehicle_make: t?.vehicle_make,
          vehicle_model: t?.vehicle_model,
          vehicle_plate_number: t?.vehicle_plate_number,
        };
      })
      .sort((a, b) => new Date(b.departure_time || b.booked_at).getTime() - new Date(a.departure_time || a.booked_at).getTime());
    return { bookings: mine } as T;
  }

  // Create Booking
  if (cleanPath === '/bookings' && method === 'POST') {
    const trip = world.trips.find((t) => t.id === body.tripId);
    if (!trip) throw new Error('Trip not found.');
    if (trip.driver_id === currentUser.id) throw new Error('You cannot book a seat on your own trip.');
    const seats = Number(body.seatsBooked || 1);
    if (trip.available_seats < seats) throw new Error(`Only ${trip.available_seats} seat(s) left.`);
    const stop = trip.pickup_points.find((p) => p.id === body.pickupPointId);
    if (!stop) throw new Error('Invalid pick-up stop.');
    const distKm = estimateRoadDistanceKm(
      { lat: stop.lat, lng: stop.lng },
      { lat: MAPUA_INTRAMUROS_COORDS[0], lng: MAPUA_INTRAMUROS_COORDS[1] }
    );
    const tier = getTicketTierByDistance(distKm);
    const totalCost = tier.ticketCost * seats;
    const totalPhp = tier.payoutPhp * seats;
    if (currentUser.ticket_balance < totalCost) {
      throw new Error(`Not enough tickets (need ${totalCost}, have ${currentUser.ticket_balance}).`);
    }

    const pin = String(Math.floor(1000 + Math.random() * 9000));
    const booking: TripBookingItem = {
      id: `demo-bk-${Date.now()}`,
      trip_id: trip.id,
      rider_id: currentUser.id,
      rider_name: currentUser.full_name,
      rider_role: currentUser.university_role,
      rider_department: currentUser.department,
      rider_university_id: currentUser.university_id_number,
      rider_avg_rating: 4.9,
      rider_rating_count: 18,
      driver_avg_rating: trip.driver_avg_rating,
      driver_rating_count: trip.driver_rating_count,
      pickup_point_id: stop.id,
      pickup_label: stop.label,
      pickup_address: stop.address,
      pickup_sequence: stop.sequence_order,
      pickup_lat: stop.lat,
      pickup_lng: stop.lng,
      seats_booked: seats,
      distance_km: distKm,
      ticket_color: tier.color,
      tickets_escrowed: totalCost,
      payout_php: totalPhp,
      completion_pin: pin,
      rider_confirmed: false,
      status: 'CONFIRMED',
      booked_at: new Date().toISOString(),
    };

    world.bookings.unshift(booking);
    trip.available_seats -= seats;
    if (currentUser.id === DEMO_RIDER_ID) {
      world.riderUser.ticket_balance -= totalCost;
    } else {
      world.driverUser.ticket_balance -= totalCost;
    }
    const tx: TicketTransaction = {
      id: `demo-tx-${Date.now()}`,
      tx_type: 'BOOKING_ESCROW',
      ticket_color: tier.color,
      amount: -totalCost,
      balance_after:
        currentUser.id === DEMO_RIDER_ID
          ? world.riderUser.ticket_balance
          : world.driverUser.ticket_balance,
      description: `Held ${totalCost} ${tier.name}s for ${seats} seat(s) from ${stop.label} to Mapúa Intramuros`,
      counterparty_name: trip.driver_name,
      trip_id: trip.id,
      booking_id: booking.id,
      distance_km: distKm,
      payout_php: totalPhp,
      pickup_label: stop.label,
      destination_name: trip.destination_name,
      created_at: new Date().toISOString(),
    };
    world.transactions[currentUser.id] = [tx, ...(world.transactions[currentUser.id] || [])];

    // Also drop rider's live green pin near the booked stop
    upsertDemoLocation(world, trip.id, {
      trip_id: trip.id,
      user_id: currentUser.id,
      full_name: currentUser.full_name,
      role: 'RIDER',
      lat: stop.lat + 0.0003,
      lng: stop.lng + 0.0003,
      updated_at: new Date().toISOString(),
    });

    saveDemoWorld(world);
    demoSocketBus.dispatch('booking:updated', {
      tripId: trip.id,
      bookingId: booking.id,
      status: 'CONFIRMED',
    });
    notifyDemoListeners();
    return {
      message: `Seat confirmed at ${stop.label}! ${totalCost} ${tier.name}s held in escrow. Completion PIN: ${pin}`,
      booking,
      ticketBalance:
        currentUser.id === DEMO_RIDER_ID
          ? world.riderUser.ticket_balance
          : world.driverUser.ticket_balance,
    } as T;
  }

  // Board Rider
  const boardMatch = cleanPath.match(/^\/bookings\/([^/]+)\/board$/);
  if (boardMatch && method === 'POST') {
    const bk = world.bookings.find((b) => b.id === boardMatch[1]);
    if (!bk) throw new Error('Booking not found.');
    bk.status = 'BOARDED';
    saveDemoWorld(world);
    demoSocketBus.dispatch('booking:updated', {
      tripId: bk.trip_id,
      bookingId: bk.id,
      status: 'BOARDED',
    });
    notifyDemoListeners();
    return { message: `${bk.rider_name || 'Passenger'} marked as picked up.`, booking: bk } as T;
  }

  // Confirm Arrival (Rider)
  const confirmMatch = cleanPath.match(/^\/bookings\/([^/]+)\/confirm-completion$/);
  if (confirmMatch && method === 'POST') {
    const bk = world.bookings.find((b) => b.id === confirmMatch[1]);
    if (!bk) throw new Error('Active booking not found.');
    bk.rider_confirmed = true;
    saveDemoWorld(world);
    demoSocketBus.dispatch('booking:updated', {
      tripId: bk.trip_id,
      bookingId: bk.id,
      riderConfirmed: true,
    });
    notifyDemoListeners();
    return {
      message: 'Arrival confirmed! The driver can now complete the trip and claim tickets.',
      booking: bk,
    } as T;
  }

  // Cancel Booking
  const cancelBkMatch = cleanPath.match(/^\/bookings\/([^/]+)\/cancel$/);
  if (cancelBkMatch && method === 'POST') {
    const bk = world.bookings.find((b) => b.id === cancelBkMatch[1]);
    if (!bk) throw new Error('Booking not found.');
    bk.status = 'REFUNDED';
    bk.cancellation_reason = body.reason || null;
    const trip = world.trips.find((t) => t.id === bk.trip_id);
    if (trip) trip.available_seats = Math.min(trip.total_seats, trip.available_seats + bk.seats_booked);
    if (bk.rider_id === DEMO_RIDER_ID) {
      world.riderUser.ticket_balance += bk.tickets_escrowed;
    }
    saveDemoWorld(world);
    demoSocketBus.dispatch('booking:updated', {
      tripId: bk.trip_id,
      bookingId: bk.id,
      status: 'REFUNDED',
      cancelledByRider: true,
      riderName: bk.rider_name,
      originName: trip?.origin_name,
      reason: bk.cancellation_reason,
    });
    notifyDemoListeners();
    return {
      message: `Booking cancelled. ${bk.tickets_escrowed} Cardinal Tickets returned to your wallet.`,
      refundedTickets: bk.tickets_escrowed,
    } as T;
  }

  // Chat Threads
  if (cleanPath === '/chat/threads' && method === 'GET') {
    const threads = world.trips
      .filter((t) => {
        const isDriver = t.driver_id === currentUser.id;
        const isRider = world.bookings.some(
          (b) => b.trip_id === t.id && b.rider_id === currentUser.id && b.status !== 'CANCELLED' && b.status !== 'REFUNDED'
        );
        return isDriver || isRider;
      })
      .map((t) => {
        const msgs = world.messages[t.id] || [];
        const last = msgs[msgs.length - 1];
        const riderCount = world.bookings.filter(
          (b) => b.trip_id === t.id && (b.status === 'CONFIRMED' || b.status === 'BOARDED' || b.status === 'COMPLETED')
        ).length;
        return {
          trip_id: t.id,
          origin_name: t.origin_name,
          destination_name: t.destination_name,
          trip_direction: t.trip_direction,
          departure_time: t.departure_time,
          trip_status: t.status,
          my_role: t.driver_id === currentUser.id ? ('DRIVER' as const) : ('RIDER' as const),
          driver_name: t.driver_name,
          rider_count: riderCount,
          last_message: last?.message ?? null,
          last_message_at: last?.created_at ?? null,
          last_sender_name: last?.sender_name ?? null,
        };
      });
    return { threads } as T;
  }

  // Chat Messages GET/POST /chat/:tripId
  const chatMatch = cleanPath.match(/^\/chat\/([^/]+)$/);
  if (chatMatch) {
    const tripId = chatMatch[1];
    if (method === 'GET') {
      return { messages: world.messages[tripId] || [] } as T;
    }
    if (method === 'POST') {
      const trip = world.trips.find((t) => t.id === tripId);
      const isDriver = trip?.driver_id === currentUser.id;
      const msg: DemoChatMessage = {
        id: `demo-msg-${Date.now()}`,
        trip_id: tripId,
        sender_id: currentUser.id,
        sender_role: isDriver ? 'DRIVER' : 'RIDER',
        sender_name: currentUser.full_name,
        sender_university_role: currentUser.university_role,
        message: String(body.message || '').trim(),
        created_at: new Date().toISOString(),
      };
      world.messages[tripId] = [...(world.messages[tripId] || []), msg];
      saveDemoWorld(world);
      demoSocketBus.dispatch('chat:message', msg);
      notifyDemoListeners();
      return { message: msg } as T;
    }
  }

  // Wallet
  if (cleanPath === '/wallet' && method === 'GET') {
    const txs = world.transactions[currentUser.id] || [];
    const heldTickets = world.bookings
      .filter((b) => b.rider_id === currentUser.id && (b.status === 'CONFIRMED' || b.status === 'BOARDED'))
      .reduce((sum, b) => sum + b.tickets_escrowed, 0);

    const readyDriverBookings = world.bookings.filter((b) => {
      const t = world.trips.find((tr) => tr.id === b.trip_id);
      return t?.driver_id === currentUser.id && b.status === 'COMPLETED' && !b.driver_redeemed;
    });

    const breakdown = TICKET_TIERS.map((tier) => {
      const matching = readyDriverBookings.filter((b) => (b.ticket_color || 'BLUE') === tier.color);
      const count = matching.reduce((s, b) => s + b.seats_booked, 0);
      const ticketCredits = matching.reduce((s, b) => s + b.tickets_escrowed, 0);
      const cashPhp = matching.reduce((s, b) => s + (b.payout_php || tier.payoutPhp * b.seats_booked), 0);
      return {
        color: tier.color as TicketColor,
        name: tier.name,
        label: tier.label,
        distanceBracket: tier.distanceBracket,
        unitTicketCost: tier.ticketCost,
        unitPayoutPhp: tier.payoutPhp,
        count,
        ticketCredits,
        cashPhp,
      };
    });

    const tripHistory: WalletTripHistoryItem[] = world.bookings
      .filter((b) => {
        const t = world.trips.find((tr) => tr.id === b.trip_id);
        return b.rider_id === currentUser.id || t?.driver_id === currentUser.id;
      })
      .map((b) => {
        const t = world.trips.find((tr) => tr.id === b.trip_id);
        const myRole = t?.driver_id === currentUser.id ? ('DRIVER' as const) : ('RIDER' as const);
        return {
          booking_id: b.id,
          trip_id: b.trip_id,
          my_role: myRole,
          pickup_label: b.pickup_label,
          pickup_address: b.pickup_address || b.pickup_label,
          destination_name: t?.destination_name || 'Mapúa University Intramuros',
          departure_time: t?.departure_time || b.booked_at,
          distance_km: b.distance_km || 5.4,
          ticket_color: (b.ticket_color || 'BLUE') as TicketColor,
          seats_booked: b.seats_booked,
          tickets_escrowed: b.tickets_escrowed,
          payout_php: b.payout_php || 100,
          booking_status: b.status,
          driver_redeemed: Boolean(b.driver_redeemed),
          payout_status: b.payout_status ?? null,
          counterparty_name: myRole === 'DRIVER' ? b.rider_name || 'Rider' : t?.driver_name || 'Driver',
        };
      });

    const walletData: WalletData = {
      ticketBalance: currentUser.ticket_balance,
      heldTickets,
      totalEarned: txs.filter((tx) => tx.amount > 0).reduce((s, tx) => s + tx.amount, 0),
      totalSpent: txs.filter((tx) => tx.amount < 0).reduce((s, tx) => s + Math.abs(tx.amount), 0),
      driverPayoutSummary: {
        driverName: currentUser.full_name,
        readyToTurnInCards: breakdown.reduce((s, x) => s + x.count, 0),
        readyToTurnInCredits: breakdown.reduce((s, x) => s + x.ticketCredits, 0),
        readyToDispenseCashPhp: breakdown.reduce((s, x) => s + x.cashPhp, 0),
        breakdown,
      },
      payoutRequests: world.payoutRequests,
      tripHistory,
      transactions: txs,
    };
    return walletData as T;
  }

  if (cleanPath === '/wallet/payout-requests' && method === 'POST') {
    const ready = world.bookings.filter((b) => {
      const t = world.trips.find((tr) => tr.id === b.trip_id);
      return t?.driver_id === currentUser.id && b.status === 'COMPLETED' && !b.driver_redeemed;
    });
    if (ready.length === 0) throw new Error('No completed ride tickets ready to turn in yet.');
    const totalCash = ready.reduce((s, b) => s + (b.payout_php || 100), 0);
    const totalTickets = ready.reduce((s, b) => s + b.tickets_escrowed, 0);
    const reqItem: PayoutRequestItem = {
      id: `demo-payout-${Date.now()}`,
      driver_id: currentUser.id,
      driver_name: currentUser.full_name,
      green_count: ready.filter((b) => b.ticket_color === 'GREEN').reduce((s, b) => s + b.seats_booked, 0),
      blue_count: ready.filter((b) => b.ticket_color === 'BLUE').reduce((s, b) => s + b.seats_booked, 0),
      gold_count: ready.filter((b) => b.ticket_color === 'GOLD').reduce((s, b) => s + b.seats_booked, 0),
      total_ticket_cards: ready.reduce((s, b) => s + b.seats_booked, 0),
      total_tickets: totalTickets,
      total_cash_php: totalCash,
      status: 'PENDING',
      created_at: new Date().toISOString(),
    };
    for (const b of ready) {
      b.driver_redeemed = true;
      b.payout_request_id = reqItem.id;
      b.payout_status = 'PENDING';
    }
    world.payoutRequests.unshift(reqItem);
    saveDemoWorld(world);
    return { message: `Campus cash-out request submitted for ₱${totalCash.toLocaleString()}.` } as T;
  }

  // Ratings
  if (cleanPath === '/ratings' && method === 'POST') {
    const bk = world.bookings.find((b) => b.id === body.bookingId);
    const stars = Math.min(5, Math.max(1, Number(body.stars || 5)));
    const comment = typeof body.comment === 'string' && body.comment.trim() ? body.comment.trim() : null;
    if (bk) {
      const trip = world.trips.find((t) => t.id === bk.trip_id);
      const isRiderRatingDriver = currentUser.id === bk.rider_id;
      const targetUserId = isRiderRatingDriver ? trip?.driver_id : bk.rider_id;

      if (isRiderRatingDriver) {
        bk.rider_has_rated = true;
        bk.rider_rating_stars = stars;
      } else {
        bk.driver_has_rated = true;
        bk.driver_rating_stars = stars;
      }

      if (targetUserId) {
        const list = world.ratings[targetUserId] || [];
        const reviewId = `demo-rev-${bk.id}-${isRiderRatingDriver ? 'rider' : 'driver'}`;
        const nextReview: RatingReview = {
          id: reviewId,
          stars,
          comment,
          rater_role: isRiderRatingDriver ? 'RIDER' : 'DRIVER',
          rater_name: currentUser.full_name,
          rater_university_role: currentUser.university_role,
          origin_name: trip?.origin_name || bk.pickup_label,
          created_at: new Date().toISOString(),
        };
        world.ratings[targetUserId] = [
          nextReview,
          ...list.filter((r) => r.id !== reviewId),
        ];
      }

      saveDemoWorld(world);
    }
    return { message: `Thanks for leaving a ${stars}-star rating!` } as T;
  }

  if (cleanPath === '/ratings/me' && method === 'GET') {
    const reviews = world.ratings[currentUser.id] || [];
    const driverRevs = reviews.filter((r) => r.rater_role === 'RIDER');
    const riderRevs = reviews.filter((r) => r.rater_role === 'DRIVER');
    const baseDriverCount = currentUser.id === DEMO_DRIVER_ID ? 27 : 0;
    const baseRiderCount = currentUser.id === DEMO_RIDER_ID ? 11 : 5;
    const totalDriverCount = baseDriverCount + driverRevs.length;
    const totalRiderCount = baseRiderCount + riderRevs.length;
    const driverSum = baseDriverCount * 4.9 + driverRevs.reduce((s, r) => s + r.stars, 0);
    const riderSum = baseRiderCount * 4.9 + riderRevs.reduce((s, r) => s + r.stars, 0);
    const totalCount = totalDriverCount + totalRiderCount;
    const summary: RatingSummary = {
      avg_rating: totalCount > 0 ? Number(((driverSum + riderSum) / totalCount).toFixed(2)) : 5.0,
      rating_count: totalCount,
      as_driver_avg: totalDriverCount > 0 ? Number((driverSum / totalDriverCount).toFixed(2)) : null,
      as_driver_count: totalDriverCount,
      as_rider_avg: totalRiderCount > 0 ? Number((riderSum / totalRiderCount).toFixed(2)) : null,
      as_rider_count: totalRiderCount,
    };
    return { summary, reviews } as T;
  }

  // User Verification & Profile Updates
  if (cleanPath === '/users/verifications' && method === 'GET') {
    return { requests: [] } as T;
  }

  if (cleanPath === '/users/verifications' && method === 'POST') {
    return { message: 'Demo verification document submitted for review.' } as T;
  }

  // Admin Console Demo Endpoints
  if (cleanPath === '/admin/payout-requests' && method === 'GET') {
    const reqs = world.payoutRequests || [];
    const sumBy = (status: PayoutRequestItem['status']) => {
      const matched = reqs.filter((r) => r.status === status);
      return {
        count: matched.length,
        cash: matched.reduce((s, r) => s + Number(r.total_cash_php || 0), 0),
      };
    };
    const p = sumBy('PENDING');
    const v = sumBy('VERIFIED');
    const d = sumBy('DISPENSED');
    return {
      payoutRequests: reqs,
      summary: {
        pendingCount: p.count,
        pendingCashPhp: p.cash,
        verifiedCount: v.count,
        verifiedCashPhp: v.cash,
        dispensedCount: d.count,
        dispensedCashPhp: d.cash,
      },
    } as T;
  }

  const adminPayoutAction = cleanPath.match(/^\/admin\/payout-requests\/([^/]+)\/(verify|dispense)$/);
  if (adminPayoutAction && method === 'POST') {
    const [, reqId, action] = adminPayoutAction;
    const target = world.payoutRequests.find((r) => r.id === reqId);
    if (target) {
      target.status = action === 'verify' ? 'VERIFIED' : 'DISPENSED';
      if (action === 'dispense') target.dispensed_by_name = currentUser.full_name;
      saveDemoWorld(world);
    }
    return {
      message: action === 'verify' ? 'Payout voucher verified.' : 'Cash payout marked dispensed.',
    } as T;
  }

  if (cleanPath === '/admin/users' && method === 'GET') {
    const users = [world.driverUser, world.riderUser].map((u) => ({
      id: u.id,
      full_name: u.full_name,
      email: u.email,
      university_role: u.university_role,
      university_id_number: u.university_id_number,
      department: u.department,
      ticket_balance: u.ticket_balance,
      active_mode: u.active_mode,
      is_admin: u.is_admin,
      campus_id_verified: u.campus_id_verified,
      driver_verified: u.driver_verified,
    }));
    return { users } as T;
  }

  if (cleanPath === '/admin/verifications' && method === 'GET') {
    return {
      requests: [],
      summary: { pendingCount: 0, verifiedCount: 2, rejectedCount: 0 },
    } as T;
  }

  if (cleanPath === '/admin/grant-tickets' && method === 'POST') {
    const amount = Number(body.amount || 0);
    const target =
      body.userId === world.riderUser.id ? world.riderUser : world.driverUser;
    target.ticket_balance += amount;
    saveDemoWorld(world);
    return {
      message: `Granted ${amount} Cardinal Tickets to ${target.full_name} (Demo).`,
      userId: target.id,
    } as T;
  }

  if (cleanPath === '/support/reports' && method === 'POST') {
    const refCode = `CR-${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
    return {
      message: `Report ${refCode} received! Mapúa CardiRide support has logged your request.`,
      referenceCode: refCode,
      report: {
        id: `demo-rep-${Date.now()}`,
        category: String(body.category || 'OTHER'),
        details: String(body.details || ''),
        status: 'OPEN',
        created_at: new Date().toISOString(),
      },
    } as T;
  }

  if (cleanPath === '/support/reports/me' && method === 'GET') {
    return { reports: [] } as T;
  }

  if (cleanPath === '/support/admin/reports' && method === 'GET') {
    return { reports: [] } as T;
  }

  if (cleanPath === '/auth/change-password' && method === 'POST') {
    return {
      message: 'Password updated! Other active sessions have been signed out (Demo).',
      token: 'demo-token',
    } as T;
  }

  const noShowMatch = cleanPath.match(/^\/bookings\/([^/]+)\/no-show$/);
  if (noShowMatch && method === 'POST') {
    const bookingId = noShowMatch[1];
    const target = world.bookings.find((b) => b.id === bookingId);
    if (target) {
      target.status = 'CANCELLED';
      saveDemoWorld(world);
      demoSocketBus.dispatch('booking:updated', {
        tripId: target.trip_id,
        bookingId: target.id,
        status: 'CANCELLED',
        markedNoShow: true,
      });
    }
    return {
      message: `${target?.rider_name || 'Passenger'} marked as no-show. You can now complete the trip.`,
    } as T;
  }

  return {} as T;
}
