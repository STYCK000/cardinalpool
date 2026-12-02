import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../config/db';
import { MAPUA_INTRAMUROS_DESTINATION, MIN_ADVANCE_BOOKING_HOURS } from '../config/constants';
import { getTicketTierByDistance } from '../config/ticketTiers';
import { requireAuth, requireDriverCapability } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { pinVerifyLimiter } from '../middleware/rateLimit';
import {
  evaluateTripEditWindow,
  validateAdvanceBookingWindow,
  validateTripStartWindow,
} from '../services/bookingRules';
import { computeDrivingRoute, calculateDynamicEta, RouteResult } from '../services/etaService';
import { suggestPickupPointsForRoute } from '../services/autoPickupService';
import { applyTicketDelta } from '../services/ticketService';
import { getIo } from '../sockets/trackingSocket';
import { assertUuidParam } from '../utils/validation';

const router = Router();

const MAX_COMPLETION_PIN_ATTEMPTS = 5;
const ALLOWED_TRIP_STATUSES = new Set(['SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']);

const pickupPointSchema = z.object({
  label: z.string().trim().min(2).max(150),
  address: z.string().trim().min(2).max(255),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  estimatedOffsetMinutes: z.number().int().min(0).max(300).optional(),
});

const createTripSchema = z.object({
  tripDirection: z.enum(['TO_CAMPUS', 'FROM_CAMPUS']).default('TO_CAMPUS'),
  originName: z.string().trim().min(2).max(200).optional(),
  originLat: z.number().min(-90).max(90).optional(),
  originLng: z.number().min(-180).max(180).optional(),
  destinationName: z.string().trim().min(2).max(200).optional(),
  destinationLat: z.number().min(-90).max(90).optional(),
  destinationLng: z.number().min(-180).max(180).optional(),
  departureTime: z.string().datetime({ offset: true }),
  totalSeats: z.number().int().min(1).max(8),
  notes: z.string().max(500).optional(),
  pickupPoints: z.array(pickupPointSchema).max(10).default([]),
});

const completeTripSchema = z.object({
  pins: z.record(z.string(), z.string().trim()).optional(),
});

const editPickupPointSchema = pickupPointSchema.extend({
  id: z.string().uuid().optional(),
});

const updateTripSchema = z.object({
  originName: z.string().trim().min(2).max(200).optional(),
  originLat: z.number().min(-90).max(90).optional(),
  originLng: z.number().min(-180).max(180).optional(),
  destinationName: z.string().trim().min(2).max(200).optional(),
  destinationLat: z.number().min(-90).max(90).optional(),
  destinationLng: z.number().min(-180).max(180).optional(),
  totalSeats: z.number().int().min(1).max(8).optional(),
  notes: z.string().max(500).optional(),
  departureTime: z.string().datetime({ offset: true }).optional(),
  pickupPoints: z.array(editPickupPointSchema).min(1).max(10).optional(),
});

const suggestPickupsSchema = z.object({
  tripDirection: z.enum(['TO_CAMPUS', 'FROM_CAMPUS']).default('TO_CAMPUS'),
  originLat: z.number().min(-90).max(90).optional(),
  originLng: z.number().min(-180).max(180).optional(),
  destinationLat: z.number().min(-90).max(90).optional(),
  destinationLng: z.number().min(-180).max(180).optional(),
  totalSeats: z.number().int().min(1).max(8).default(3),
});

async function notifyTripParticipants(
  tripId: string,
  driverId: string,
  event: string,
  payload: Record<string, unknown>,
  extraUserIds: string[] = []
) {
  const io = getIo();
  if (!io) return;

  const ridersRes = await query<{ rider_id: string }>(
    `SELECT DISTINCT rider_id FROM bookings WHERE trip_id = $1 AND status IN ('CONFIRMED', 'BOARDED', 'COMPLETED', 'REFUNDED')`,
    [tripId]
  );

  // Chain rooms in a single broadcast operator so connected clients receive exactly one event
  let broadcast = io.to(`trip:${tripId}`).to(`user:${driverId}`);
  const seen = new Set<string>([driverId]);
  for (const r of ridersRes.rows) {
    if (!seen.has(r.rider_id)) {
      seen.add(r.rider_id);
      broadcast = broadcast.to(`user:${r.rider_id}`);
    }
  }
  for (const uid of extraUserIds) {
    if (!seen.has(uid)) {
      seen.add(uid);
      broadcast = broadcast.to(`user:${uid}`);
    }
  }
  broadcast.emit(event, payload);
}

router.post('/suggest-pickups', requireAuth, async (req, res, next) => {
  try {
    const body = suggestPickupsSchema.parse(req.body);
    const outcome = await suggestPickupPointsForRoute({
      tripDirection: body.tripDirection,
      origin:
        body.originLat != null && body.originLng != null
          ? { lat: body.originLat, lng: body.originLng }
          : undefined,
      destination:
        body.destinationLat != null && body.destinationLng != null
          ? { lat: body.destinationLat, lng: body.destinationLng }
          : undefined,
      totalSeats: body.totalSeats,
      driverId: req.user!.id,
    });
    res.json(outcome);
  } catch (err) {
    next(err);
  }
});

router.post('/', requireAuth, requireDriverCapability, async (req, res, next) => {
  try {
    const body = createTripSchema.parse(req.body);
    const departureDate = new Date(body.departureTime);
    const isFromCampus = body.tripDirection === 'FROM_CAMPUS';

    // Validate seat capacity against registered vehicle
    const vehicleRes = await query<{ vehicle_seat_capacity: number | null }>(
      'SELECT vehicle_seat_capacity FROM users WHERE id = $1',
      [req.user!.id]
    );
    const maxCap = Number(vehicleRes.rows[0]?.vehicle_seat_capacity ?? 8);
    if (body.totalSeats > maxCap) {
      throw new AppError(
        400,
        'SEATS_EXCEED_VEHICLE_CAPACITY',
        `Your registered vehicle supports up to ${maxCap} passenger seat(s).`
      );
    }

    const windowCheck = validateAdvanceBookingWindow(departureDate);
    if (!windowCheck.allowed) {
      throw new AppError(
        400,
        'DEPARTURE_TOO_SOON',
        `Trips must be scheduled at least ${MIN_ADVANCE_BOOKING_HOURS} hours in advance so riders can pre-book.`
      );
    }

    let originName: string;
    let originLat: number;
    let originLng: number;
    let destinationName: string;
    let destinationLat: number;
    let destinationLng: number;

    if (isFromCampus) {
      if (!body.destinationName || body.destinationLat == null || body.destinationLng == null) {
        throw new AppError(400, 'DESTINATION_REQUIRED', 'Please choose your destination when posting a Going Home trip.');
      }
      originName = MAPUA_INTRAMUROS_DESTINATION.shortName;
      originLat = MAPUA_INTRAMUROS_DESTINATION.lat;
      originLng = MAPUA_INTRAMUROS_DESTINATION.lng;
      destinationName = body.destinationName;
      destinationLat = body.destinationLat;
      destinationLng = body.destinationLng;
    } else {
      if (!body.originName || body.originLat == null || body.originLng == null) {
        throw new AppError(400, 'ORIGIN_REQUIRED', 'Please choose your starting point.');
      }
      if (body.pickupPoints.length === 0) {
        throw new AppError(400, 'PICKUPS_REQUIRED', 'Please add at least one along-the-way pick-up point.');
      }
      originName = body.originName;
      originLat = body.originLat;
      originLng = body.originLng;
      destinationName = MAPUA_INTRAMUROS_DESTINATION.name;
      destinationLat = MAPUA_INTRAMUROS_DESTINATION.lat;
      destinationLng = MAPUA_INTRAMUROS_DESTINATION.lng;
    }

    // For FROM_CAMPUS ("Going Home"), automatically include the final destination as a bookable drop-off stop if not already listed
    const finalStops = [...body.pickupPoints];
    if (isFromCampus) {
      const alreadyHasDest = finalStops.some(
        (s) => Math.abs(s.lat - destinationLat) < 0.002 && Math.abs(s.lng - destinationLng) < 0.002
      );
      if (!alreadyHasDest && finalStops.length < 10) {
        finalStops.push({
          label: destinationName,
          address: `Final drop-off · ${destinationName}`,
          lat: destinationLat,
          lng: destinationLng,
          estimatedOffsetMinutes: (finalStops.length + 1) * 15,
        });
      }
    }

    const waypoints = [
      { lat: originLat, lng: originLng },
      ...finalStops.map((p) => ({ lat: p.lat, lng: p.lng })),
      { lat: destinationLat, lng: destinationLng },
    ];
    const route = await computeDrivingRoute(waypoints);
    const distanceKm = Number((route.distanceMeters / 1000).toFixed(2));
    const tier = getTicketTierByDistance(distanceKm);

    const created = await withTransaction(async (client) => {
      const tripRes = await client.query(
        `INSERT INTO trips (
           driver_id, trip_direction, origin_name, origin_lat, origin_lng,
           destination_name, destination_lat, destination_lng,
           departure_time, total_seats, available_seats,
           distance_km, ticket_color, ticket_cost, payout_php,
           status, route_geojson, notes
         ) VALUES (
           $1, $2, $3, $4, $5,
           $6, $7, $8,
           $9, $10, $10,
           $11, $12, $13, $14,
           'SCHEDULED', $15::jsonb, $16
         )
         RETURNING *`,
        [
          req.user!.id,
          body.tripDirection,
          originName,
          originLat,
          originLng,
          destinationName,
          destinationLat,
          destinationLng,
          departureDate.toISOString(),
          body.totalSeats,
          distanceKm,
          tier.color,
          tier.ticketCost,
          tier.payoutPhp,
          JSON.stringify(route.geojson),
          body.notes?.trim() ?? null,
        ]
      );

      const trip = tripRes.rows[0];
      const insertedPickups = [];

      for (let i = 0; i < finalStops.length; i++) {
        const stop = finalStops[i];
        const stopRes = await client.query(
          `INSERT INTO pickup_points (
             trip_id, label, address, lat, lng, sequence_order, estimated_offset_minutes, is_active
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)
           RETURNING *`,
          [
            trip.id,
            stop.label,
            stop.address,
            stop.lat,
            stop.lng,
            i + 1,
            stop.estimatedOffsetMinutes ?? (i + 1) * 10,
          ]
        );
        insertedPickups.push(stopRes.rows[0]);
      }

      return { ...trip, pickup_points: insertedPickups, bookings: [] };
    });

    res.status(201).json({ trip: created });
  } catch (err) {
    next(err);
  }
});

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const rawStatus = typeof req.query.status === 'string' ? req.query.status.trim().toUpperCase() : undefined;
    if (rawStatus && !ALLOWED_TRIP_STATUSES.has(rawStatus)) {
      throw new AppError(400, 'INVALID_STATUS_FILTER', 'Invalid trip status filter.');
    }

    const mineOnly = req.query.mine === 'true';
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 60)));

    const conditions: string[] = [];
    const params: unknown[] = [req.user!.id];

    if (rawStatus) {
      params.push(rawStatus);
      conditions.push(`t.status = $${params.length}`);
    } else if (mineOnly) {
      conditions.push(`t.status IN ('SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')`);
    } else {
      // Only show upcoming/active rides in Explore (hide stale unstarted trips > 90m past departure)
      conditions.push(
        `((t.status = 'SCHEDULED' AND t.departure_time > NOW() - INTERVAL '90 minutes') OR t.status = 'IN_PROGRESS')`
      );
    }

    if (mineOnly) {
      conditions.push(`t.driver_id = $1`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    params.push(limit);

    const tripsRes = await query(
      `SELECT t.*,
              u.full_name AS driver_name,
              u.university_role AS driver_role,
              u.department AS driver_department,
              u.driver_verified,
              u.vehicle_make, u.vehicle_model, u.vehicle_color, u.vehicle_plate_number,
              (SELECT ROUND(AVG(r.stars)::numeric, 1)::float FROM trip_ratings r WHERE r.ratee_id = t.driver_id) AS driver_avg_rating,
              (SELECT COUNT(*)::int FROM trip_ratings r WHERE r.ratee_id = t.driver_id) AS driver_rating_count,
              (SELECT b.id FROM bookings b
               WHERE b.trip_id = t.id AND b.rider_id = $1 AND b.status IN ('CONFIRMED', 'BOARDED')
               LIMIT 1) AS my_booking_id,
              (SELECT b.status FROM bookings b
               WHERE b.trip_id = t.id AND b.rider_id = $1 AND b.status IN ('CONFIRMED', 'BOARDED')
               LIMIT 1) AS my_booking_status,
              COALESCE(
                (SELECT json_agg(p ORDER BY p.sequence_order ASC)
                 FROM pickup_points p WHERE p.trip_id = t.id AND p.is_active = TRUE),
                '[]'::json
              ) AS pickup_points,
              CASE
                WHEN t.driver_id = $1 THEN COALESCE(
                  (SELECT json_agg(
                     json_build_object(
                       'id', b.id,
                       'trip_id', b.trip_id,
                       'rider_id', b.rider_id,
                       'rider_name', ru.full_name,
                       'rider_role', ru.university_role,
                       'rider_department', ru.department,
                       'rider_university_id', ru.university_id_number,
                       'pickup_point_id', b.pickup_point_id,
                       'pickup_label', pp.label,
                       'pickup_address', pp.address,
                       'pickup_sequence', pp.sequence_order,
                       'pickup_lat', pp.lat,
                       'pickup_lng', pp.lng,
                       'seats_booked', b.seats_booked,
                       'distance_km', b.distance_km,
                       'ticket_color', b.ticket_color,
                       'tickets_escrowed', b.tickets_escrowed,
                       'payout_php', b.payout_php,
                       'rider_confirmed', b.rider_confirmed,
                       'driver_redeemed', b.driver_redeemed,
                       'payout_request_id', b.payout_request_id,
                       'status', b.status,
                       'booked_at', b.booked_at,
                       'rider_avg_rating', (SELECT ROUND(AVG(rr.stars)::numeric, 1)::float FROM trip_ratings rr WHERE rr.ratee_id = b.rider_id),
                       'rider_rating_count', (SELECT COUNT(*)::int FROM trip_ratings rr WHERE rr.ratee_id = b.rider_id),
                       'driver_has_rated', EXISTS(SELECT 1 FROM trip_ratings dr WHERE dr.booking_id = b.id AND dr.rater_id = t.driver_id),
                       'driver_rating_stars', (SELECT dr.stars FROM trip_ratings dr WHERE dr.booking_id = b.id AND dr.rater_id = t.driver_id LIMIT 1)
                     ) ORDER BY pp.sequence_order ASC, b.booked_at ASC
                   )
                   FROM bookings b
                   JOIN users ru ON ru.id = b.rider_id
                   JOIN pickup_points pp ON pp.id = b.pickup_point_id
                   WHERE b.trip_id = t.id AND b.status IN ('CONFIRMED', 'BOARDED', 'COMPLETED')),
                  '[]'::json
                )
                ELSE '[]'::json
              END AS bookings
       FROM trips t
       JOIN users u ON u.id = t.driver_id
       ${whereClause}
       ORDER BY t.departure_time ASC
       LIMIT $${params.length}`,
      params
    );

    const now = new Date();
    const enriched = tripsRes.rows.map((trip) => {
      const check = validateAdvanceBookingWindow(trip.departure_time, now);
      return {
        ...trip,
        booking_eligible: trip.status === 'SCHEDULED' && trip.available_seats > 0 && check.allowed,
        hours_until_departure: Number(check.hoursUntilDeparture.toFixed(1)),
        booking_window_reason: check.allowed ? null : check.reason,
      };
    });

    res.json({ trips: enriched });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const tripId = assertUuidParam(req.params.id, 'trip ID');
    const tripRes = await query(
      `SELECT t.*,
              u.full_name AS driver_name,
              u.university_role AS driver_role,
              u.department AS driver_department,
              u.driver_verified,
              u.vehicle_make, u.vehicle_model, u.vehicle_color, u.vehicle_plate_number,
              (SELECT ROUND(AVG(r.stars)::numeric, 1)::float FROM trip_ratings r WHERE r.ratee_id = t.driver_id) AS driver_avg_rating,
              (SELECT COUNT(*)::int FROM trip_ratings r WHERE r.ratee_id = t.driver_id) AS driver_rating_count
       FROM trips t
       JOIN users u ON u.id = t.driver_id
       WHERE t.id = $1`,
      [tripId]
    );

    if (tripRes.rowCount === 0) {
      throw new AppError(404, 'TRIP_NOT_FOUND', 'Trip not found.');
    }

    const trip = tripRes.rows[0];
    const isDriver = trip.driver_id === req.user!.id;
    const isAdmin = req.user!.isAdmin;

    const myBookingCheck = await query<{ id: string }>(
      `SELECT id FROM bookings
       WHERE trip_id = $1 AND rider_id = $2 AND status IN ('CONFIRMED', 'BOARDED', 'COMPLETED')
       LIMIT 1`,
      [tripId, req.user!.id]
    );
    const isParticipant = isDriver || isAdmin || (myBookingCheck.rowCount ?? 0) > 0;

    const pickupsRes = await query(
      'SELECT * FROM pickup_points WHERE trip_id = $1 AND is_active = TRUE ORDER BY sequence_order ASC',
      [tripId]
    );

    // Protect student PII (university IDs, pickup stops) and real-time GPS strictly for confirmed participants
    let bookingsRows: any[] = [];
    let locationsRows: any[] = [];

    if (isParticipant) {
      const [bookingsRes, locationsRes] = await Promise.all([
        query(
          `SELECT b.id, b.trip_id, b.rider_id, b.pickup_point_id, b.seats_booked,
                  b.distance_km, b.ticket_color, b.tickets_escrowed, b.payout_php,
                  b.rider_confirmed, b.driver_redeemed, b.payout_request_id,
                  CASE WHEN b.rider_id = $2 THEN b.completion_pin ELSE NULL END AS completion_pin,
                  b.status, b.booked_at,
                  u.full_name AS rider_name,
                  u.university_role AS rider_role,
                  u.department AS rider_department,
                  CASE WHEN $3::boolean THEN u.university_id_number ELSE NULL END AS rider_university_id,
                  (SELECT ROUND(AVG(rr.stars)::numeric, 1)::float FROM trip_ratings rr WHERE rr.ratee_id = b.rider_id) AS rider_avg_rating,
                  (SELECT COUNT(*)::int FROM trip_ratings rr WHERE rr.ratee_id = b.rider_id) AS rider_rating_count,
                  EXISTS(SELECT 1 FROM trip_ratings dr WHERE dr.booking_id = b.id AND dr.rater_id = $4) AS driver_has_rated,
                  (SELECT dr.stars FROM trip_ratings dr WHERE dr.booking_id = b.id AND dr.rater_id = $4 LIMIT 1) AS driver_rating_stars,
                  p.label AS pickup_label,
                  p.address AS pickup_address,
                  p.sequence_order AS pickup_sequence,
                  p.lat AS pickup_lat,
                  p.lng AS pickup_lng
           FROM bookings b
           JOIN users u ON u.id = b.rider_id
           JOIN pickup_points p ON p.id = b.pickup_point_id
           WHERE b.trip_id = $1 AND b.status IN ('CONFIRMED', 'BOARDED', 'COMPLETED')
           ORDER BY p.sequence_order ASC, b.booked_at ASC`,
          [tripId, req.user!.id, isDriver || isAdmin, trip.driver_id]
        ),
        query(
          `SELECT l.*, u.full_name
           FROM live_locations l
           JOIN users u ON u.id = l.user_id
           WHERE l.trip_id = $1`,
          [tripId]
        ),
      ]);
      bookingsRows = bookingsRes.rows;
      locationsRows = locationsRes.rows;
    }

    let routeGeojson = trip.route_geojson;
    if (!routeGeojson) {
      const waypoints = [
        { lat: trip.origin_lat, lng: trip.origin_lng },
        ...pickupsRes.rows.map((p) => ({ lat: p.lat, lng: p.lng })),
        { lat: trip.destination_lat, lng: trip.destination_lng },
      ];
      const computed = await computeDrivingRoute(waypoints);
      routeGeojson = computed.geojson;
    }

    const driverLoc = locationsRows.find((l) => l.role === 'DRIVER');
    const driverPos = driverLoc
      ? { lat: driverLoc.lat, lng: driverLoc.lng }
      : { lat: trip.origin_lat, lng: trip.origin_lng };

    const myBooking = bookingsRows.find((b) => b.rider_id === req.user!.id);
    const pickupPos = myBooking
      ? { lat: myBooking.pickup_lat, lng: myBooking.pickup_lng }
      : pickupsRes.rows[0]
        ? { lat: pickupsRes.rows[0].lat, lng: pickupsRes.rows[0].lng }
        : null;

    const eta = await calculateDynamicEta({
      driverPos,
      pickupPos,
      destinationPos: { lat: Number(trip.destination_lat), lng: Number(trip.destination_lng) },
      currentSpeedKmh: driverLoc?.speed_kmh ?? null,
    });

    res.json({
      trip: {
        ...trip,
        route_geojson: routeGeojson,
        pickup_points: pickupsRes.rows,
        bookings: bookingsRows,
        live_locations: locationsRows,
        eta,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/start', requireAuth, async (req, res, next) => {
  try {
    const tripId = assertUuidParam(req.params.id, 'trip ID');

    const startedTrip = await withTransaction(async (client) => {
      const existingRes = await client.query<{
        id: string;
        driver_id: string;
        status: string;
        departure_time: string;
      }>(
        `SELECT id, driver_id, status, departure_time
         FROM trips
         WHERE id = $1 AND driver_id = $2
         FOR UPDATE`,
        [tripId, req.user!.id]
      );

      if (existingRes.rowCount === 0) {
        throw new AppError(404, 'TRIP_NOT_FOUND', 'Trip not found or not owned by you.');
      }

      const existing = existingRes.rows[0];
      if (existing.status !== 'SCHEDULED') {
        throw new AppError(400, 'CANNOT_START_TRIP', 'This trip has already started or ended.');
      }

      const startWindow = validateTripStartWindow(existing.departure_time);
      if (!startWindow.allowed) {
        throw new AppError(
          400,
          'TRIP_START_TOO_EARLY',
          startWindow.reason ||
            `Trips can only be started within ${startWindow.earlyWindowMinutes} minutes before scheduled departure.`
        );
      }

      const result = await client.query(
        `UPDATE trips
         SET status = 'IN_PROGRESS'
         WHERE id = $1 AND driver_id = $2 AND status = 'SCHEDULED'
         RETURNING *`,
        [tripId, req.user!.id]
      );

      return result.rows[0];
    });

    await notifyTripParticipants(startedTrip.id, startedTrip.driver_id, 'trip:status', {
      tripId: startedTrip.id,
      status: startedTrip.status,
      originName: startedTrip.origin_name,
    });

    res.json({ trip: startedTrip });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', requireAuth, async (req, res, next) => {
  try {
    const tripId = assertUuidParam(req.params.id, 'trip ID');
    const body = updateTripSchema.parse(req.body || {});

    // Pre-read trip coordinates to compute OSRM route OUTSIDE the PostgreSQL FOR UPDATE lock
    let precomputedRoute: RouteResult | null = null;
    if (
      body.pickupPoints !== undefined ||
      body.originLat !== undefined ||
      body.originLng !== undefined ||
      body.destinationLat !== undefined ||
      body.destinationLng !== undefined
    ) {
      const preTripRes = await query<{
        trip_direction: string;
        origin_lat: number;
        origin_lng: number;
        destination_lat: number;
        destination_lng: number;
      }>(
        'SELECT trip_direction, origin_lat, origin_lng, destination_lat, destination_lng FROM trips WHERE id = $1 AND driver_id = $2',
        [tripId, req.user!.id]
      );
      if (preTripRes.rows[0]) {
        const pt = preTripRes.rows[0];
        const isFromCampusPre = pt.trip_direction === 'FROM_CAMPUS';
        const preStops =
          body.pickupPoints?.map((s) => ({ lat: s.lat, lng: s.lng })) ??
          (
            await query<{ lat: number; lng: number }>(
              'SELECT lat, lng FROM pickup_points WHERE trip_id = $1 AND is_active = TRUE ORDER BY sequence_order ASC',
              [tripId]
            )
          ).rows.map((r) => ({ lat: Number(r.lat), lng: Number(r.lng) }));

        const startLat = isFromCampusPre ? Number(pt.origin_lat) : (body.originLat ?? Number(pt.origin_lat));
        const startLng = isFromCampusPre ? Number(pt.origin_lng) : (body.originLng ?? Number(pt.origin_lng));
        const endLat = isFromCampusPre ? (body.destinationLat ?? Number(pt.destination_lat)) : Number(pt.destination_lat);
        const endLng = isFromCampusPre ? (body.destinationLng ?? Number(pt.destination_lng)) : Number(pt.destination_lng);

        precomputedRoute = await computeDrivingRoute([
          { lat: startLat, lng: startLng },
          ...preStops,
          { lat: endLat, lng: endLng },
        ]);
      }
    }

    const outcome = await withTransaction(async (client) => {
      const tripRes = await client.query(
        `SELECT * FROM trips WHERE id = $1 AND driver_id = $2 FOR UPDATE`,
        [tripId, req.user!.id]
      );
      if (tripRes.rowCount === 0) {
        throw new AppError(404, 'TRIP_NOT_FOUND', 'Trip not found or you are not the driver.');
      }
      const trip = tripRes.rows[0];
      if (trip.status !== 'SCHEDULED') {
        throw new AppError(400, 'TRIP_LOCKED', 'Only scheduled trips can be edited.');
      }

      const editWindow = evaluateTripEditWindow(trip.departure_time);

      const existingStopsRes = await client.query<{
        id: string;
        label: string;
        address: string;
        lat: number;
        lng: number;
        sequence_order: number;
        estimated_offset_minutes: number;
      }>(
        `SELECT * FROM pickup_points
         WHERE trip_id = $1 AND is_active = TRUE
         ORDER BY sequence_order ASC`,
        [trip.id]
      );
      const existingStops = existingStopsRes.rows;

      const activeBookingsRes = await client.query<{
        id: string;
        rider_id: string;
        pickup_point_id: string;
        seats_booked: number;
        tickets_escrowed: number;
        ticket_color: string;
      }>(
        `SELECT id, rider_id, pickup_point_id, seats_booked, tickets_escrowed, ticket_color
         FROM bookings
         WHERE trip_id = $1 AND status IN ('CONFIRMED', 'BOARDED')
         FOR UPDATE`,
        [trip.id]
      );
      const activeBookings = activeBookingsRes.rows;
      const bookedStopIds = new Set(activeBookings.map((b) => b.pickup_point_id));

      const isFromCampus = trip.trip_direction === 'FROM_CAMPUS';
      const originChanged =
        !isFromCampus &&
        ((body.originName !== undefined && body.originName !== trip.origin_name) ||
          (body.originLat !== undefined && Math.abs(body.originLat - Number(trip.origin_lat)) > 1e-5) ||
          (body.originLng !== undefined && Math.abs(body.originLng - Number(trip.origin_lng)) > 1e-5));
      const destinationChanged =
        isFromCampus &&
        ((body.destinationName !== undefined && body.destinationName !== trip.destination_name) ||
          (body.destinationLat !== undefined && Math.abs(body.destinationLat - Number(trip.destination_lat)) > 1e-5) ||
          (body.destinationLng !== undefined && Math.abs(body.destinationLng - Number(trip.destination_lng)) > 1e-5));
      const endpointChanged = originChanged || destinationChanged;

      const oldDepMs = new Date(trip.departure_time).getTime();
      const nextDepDate = body.departureTime ? new Date(body.departureTime) : new Date(trip.departure_time);
      const departureChanged =
        body.departureTime !== undefined && Math.abs(nextDepDate.getTime() - oldDepMs) >= 60 * 1000;

      // Detect whether incoming pickupPoints actually differs from existingStops
      const stopsChanged =
        body.pickupPoints !== undefined &&
        (body.pickupPoints.length !== existingStops.length ||
          body.pickupPoints.some((incoming, idx) => {
            const cur = existingStops[idx];
            if (!cur) return true;
            return (
              incoming.id !== cur.id ||
              incoming.label !== cur.label ||
              incoming.address !== cur.address ||
              Math.abs(incoming.lat - Number(cur.lat)) > 1e-5 ||
              Math.abs(incoming.lng - Number(cur.lng)) > 1e-5
            );
          }));

      if (editWindow.phase === 'PRE_DEPARTURE_LOCK') {
        if (endpointChanged || departureChanged || stopsChanged) {
          throw new AppError(
            400,
            'PRE_DEPARTURE_LOCKED',
            'Within 2 hours of departure, route, stops, and departure time are locked. You can still update trip notes or close unsold seats.'
          );
        }
        if (body.totalSeats !== undefined && body.totalSeats > Number(trip.total_seats)) {
          throw new AppError(
            400,
            'SEATS_INCREASE_LOCKED',
            'Within 2 hours of departure, you can only close unsold seats or update notes.'
          );
        }
      }

      if (editWindow.phase === 'PROTECTED_ADJUSTMENTS') {
        if (endpointChanged) {
          throw new AppError(
            400,
            'ORIGIN_LOCKED',
            `${isFromCampus ? 'Destination' : 'Origin'} cannot be changed within 8 hours of departure.`
          );
        }
        if (departureChanged) {
          const diffMinutes = Math.abs(nextDepDate.getTime() - oldDepMs) / (1000 * 60);
          if (diffMinutes > editWindow.maxShiftMinutes) {
            throw new AppError(
              400,
              'DEPARTURE_SHIFT_TOO_LARGE',
              `Within 8 hours of departure, you can shift departure time by at most ±${editWindow.maxShiftMinutes} minutes.`
            );
          }
          if (nextDepDate.getTime() <= Date.now() + 30 * 60 * 1000) {
            throw new AppError(400, 'DEPARTURE_TOO_SOON', 'New departure time must be at least 30 minutes from now.');
          }
        }
      } else if (editWindow.phase === 'FULL_EDIT' && departureChanged) {
        if (nextDepDate.getTime() <= Date.now() + 2 * 60 * 60 * 1000) {
          throw new AppError(
            400,
            'DEPARTURE_TOO_SOON',
            'Updated departure time must be at least 2 hours in the future.'
          );
        }
      }

      let refundedBookingsCount = 0;
      const refundedRiderIds: string[] = [];

      if (body.pickupPoints && stopsChanged) {
        const incomingById = new Map(
          body.pickupPoints.filter((p) => p.id).map((p) => [p.id as string, p])
        );

        const removedStops = existingStops.filter((s) => !incomingById.has(s.id));
        for (const removed of removedStops) {
          if (bookedStopIds.has(removed.id)) {
            if (editWindow.phase !== 'FULL_EDIT') {
              throw new AppError(
                400,
                'BOOKED_STOP_LOCKED',
                `Cannot remove "${removed.label}" within 8 hours of departure because a rider is booked there.`
              );
            }
            const affected = activeBookings.filter((b) => b.pickup_point_id === removed.id);
            for (const b of affected) {
              await client.query(
                `UPDATE bookings
                 SET status = 'REFUNDED',
                     cancellation_reason = $2,
                     cancelled_at = NOW(),
                     refunded_tickets = $3,
                     driver_compensation_tickets = 0
                 WHERE id = $1`,
                [b.id, `Driver removed pick-up stop "${removed.label}" while editing the trip`, b.tickets_escrowed]
              );
              await applyTicketDelta(client, {
                userId: b.rider_id,
                counterpartyId: req.user!.id,
                tripId: trip.id,
                bookingId: b.id,
                txType: 'BOOKING_REFUND',
                ticketColor: b.ticket_color as 'GREEN' | 'BLUE' | 'GOLD',
                delta: b.tickets_escrowed,
                description: `100% automatic refund — driver removed stop "${removed.label}" during trip edit`,
              });
              refundedBookingsCount += 1;
              refundedRiderIds.push(b.rider_id);
            }
          }
          // Soft-archive removed stop instead of hard DELETE so historical/refunded booking FKs never throw 500
          await client.query(
            `UPDATE pickup_points
             SET is_active = FALSE, sequence_order = sequence_order + 50000
             WHERE id = $1 AND trip_id = $2`,
            [removed.id, trip.id]
          );
        }

        // Check booked stops weren't moved during PROTECTED_ADJUSTMENTS
        if (editWindow.phase !== 'FULL_EDIT') {
          for (const existing of existingStops) {
            if (!bookedStopIds.has(existing.id)) continue;
            const incoming = incomingById.get(existing.id);
            if (!incoming) continue;
            const moved =
              incoming.label !== existing.label ||
              Math.abs(incoming.lat - Number(existing.lat)) > 1e-4 ||
              Math.abs(incoming.lng - Number(existing.lng)) > 1e-4;
            if (moved) {
              throw new AppError(
                400,
                'BOOKED_STOP_LOCKED',
                `Cannot move or rename "${existing.label}" within 8 hours of departure because a rider is booked there.`
              );
            }
          }
        }

        // Shift remaining active stop sequences temporarily (+10000) so reordering/prepending never violates UNIQUE
        await client.query(
          `UPDATE pickup_points
           SET sequence_order = sequence_order + 10000
           WHERE trip_id = $1 AND is_active = TRUE`,
          [trip.id]
        );

        for (let i = 0; i < body.pickupPoints.length; i++) {
          const stop = body.pickupPoints[i];
          const offset = stop.estimatedOffsetMinutes ?? (i + 1) * 10;
          if (stop.id && existingStops.some((e) => e.id === stop.id)) {
            await client.query(
              `UPDATE pickup_points
               SET label = $1, address = $2, lat = $3, lng = $4, sequence_order = $5,
                   estimated_offset_minutes = $6, is_active = TRUE
               WHERE id = $7 AND trip_id = $8`,
              [stop.label, stop.address, stop.lat, stop.lng, i + 1, offset, stop.id, trip.id]
            );
          } else {
            await client.query(
              `INSERT INTO pickup_points (
                 trip_id, label, address, lat, lng, sequence_order, estimated_offset_minutes, is_active
               ) VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)`,
              [trip.id, stop.label, stop.address, stop.lat, stop.lng, i + 1, offset]
            );
          }
        }
      }

      const remainingBookingsRes = await client.query<{ seats_booked: number }>(
        `SELECT COALESCE(SUM(seats_booked), 0)::int AS seats_booked
         FROM bookings
         WHERE trip_id = $1 AND status IN ('CONFIRMED', 'BOARDED')`,
        [trip.id]
      );
      const remainingBookedSeats = Number(remainingBookingsRes.rows[0]?.seats_booked ?? 0);

      const nextTotalSeats = body.totalSeats ?? Number(trip.total_seats);
      if (nextTotalSeats < remainingBookedSeats) {
        throw new AppError(
          400,
          'SEATS_BELOW_BOOKED',
          `Cannot reduce seats below ${remainingBookedSeats} already booked.`
        );
      }

      const nextOriginName = isFromCampus ? trip.origin_name : (body.originName ?? trip.origin_name);
      const nextOriginLat = isFromCampus ? Number(trip.origin_lat) : (body.originLat ?? Number(trip.origin_lat));
      const nextOriginLng = isFromCampus ? Number(trip.origin_lng) : (body.originLng ?? Number(trip.origin_lng));
      const nextDestName = isFromCampus ? (body.destinationName ?? trip.destination_name) : trip.destination_name;
      const nextDestLat = isFromCampus ? (body.destinationLat ?? Number(trip.destination_lat)) : Number(trip.destination_lat);
      const nextDestLng = isFromCampus ? (body.destinationLng ?? Number(trip.destination_lng)) : Number(trip.destination_lng);
      const nextAvailable = nextTotalSeats - remainingBookedSeats;
      const nextNotes = body.notes !== undefined ? body.notes.trim() || null : trip.notes;
      const nextDepartureIso = departureChanged ? nextDepDate.toISOString() : trip.departure_time;

      let nextDistanceKm = Number(trip.distance_km || 0);
      let nextRouteGeojson = trip.route_geojson;
      let nextTicketColor = trip.ticket_color;
      let nextTicketCost = trip.ticket_cost;
      let nextPayoutPhp = trip.payout_php;

      if ((endpointChanged || stopsChanged) && precomputedRoute) {
        nextDistanceKm = Number((precomputedRoute.distanceMeters / 1000).toFixed(2));
        nextRouteGeojson = precomputedRoute.geojson;
        if (remainingBookedSeats === 0) {
          const tier = getTicketTierByDistance(nextDistanceKm);
          nextTicketColor = tier.color;
          nextTicketCost = tier.ticketCost;
          nextPayoutPhp = tier.payoutPhp;
        }
      }

      const materialChangeForRiders =
        remainingBookedSeats > 0 && (endpointChanged || departureChanged || stopsChanged);

      const saveRes = await client.query(
        `UPDATE trips
         SET origin_name = $1,
             origin_lat = $2,
             origin_lng = $3,
             destination_name = $4,
             destination_lat = $5,
             destination_lng = $6,
             total_seats = $7,
             available_seats = $8,
             departure_time = $9,
             notes = $10,
             distance_km = $11,
             ticket_color = $12,
             ticket_cost = $13,
             payout_php = $14,
             route_geojson = $15::jsonb,
             schedule_updated_at = CASE WHEN $16 THEN NOW() ELSE schedule_updated_at END,
             updated_at = NOW()
         WHERE id = $17
         RETURNING *`,
        [
          nextOriginName,
          nextOriginLat,
          nextOriginLng,
          nextDestName,
          nextDestLat,
          nextDestLng,
          nextTotalSeats,
          nextAvailable,
          nextDepartureIso,
          nextNotes,
          nextDistanceKm,
          nextTicketColor,
          nextTicketCost,
          nextPayoutPhp,
          JSON.stringify(nextRouteGeojson),
          materialChangeForRiders,
          trip.id,
        ]
      );

      return {
        trip: saveRes.rows[0],
        materialChangeForRiders,
        refundedBookingsCount,
        refundedRiderIds,
        phase: editWindow.phase,
      };
    });

    await notifyTripParticipants(
      outcome.trip.id,
      outcome.trip.driver_id,
      'trip:updated',
      {
        tripId: outcome.trip.id,
        originName: outcome.trip.origin_name,
        departureTime: outcome.trip.departure_time,
        scheduleUpdated: outcome.materialChangeForRiders,
        refundedCount: outcome.refundedBookingsCount,
      },
      outcome.refundedRiderIds
    );

    const extraMsg =
      outcome.refundedBookingsCount > 0
        ? ` ${outcome.refundedBookingsCount} affected booking(s) were automatically refunded 100%.`
        : outcome.materialChangeForRiders
          ? ' Booked riders were notified and unlocked a 100% free opt-out.'
          : '';

    res.json({
      message: `Trip details updated.${extraMsg}`,
      trip: outcome.trip,
      phase: outcome.phase,
      refundedBookingsCount: outcome.refundedBookingsCount,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/complete', requireAuth, pinVerifyLimiter, async (req, res, next) => {
  try {
    const tripId = assertUuidParam(req.params.id, 'trip ID');
    const body = completeTripSchema.parse(req.body || {});
    const submittedPins = body.pins ?? {};

    const summary = await withTransaction(async (client) => {
      const tripRes = await client.query(
        'SELECT * FROM trips WHERE id = $1 AND driver_id = $2 FOR UPDATE',
        [tripId, req.user!.id]
      );

      if (tripRes.rowCount === 0) {
        throw new AppError(404, 'TRIP_NOT_FOUND', 'Trip not found or you are not the assigned driver.');
      }

      const trip = tripRes.rows[0];
      if (trip.status === 'COMPLETED') {
        throw new AppError(409, 'ALREADY_COMPLETED', 'This trip has already been completed and paid out.');
      }
      if (trip.status === 'CANCELLED') {
        throw new AppError(400, 'TRIP_CANCELLED', 'Cannot complete a cancelled trip.');
      }
      if (trip.status !== 'IN_PROGRESS') {
        throw new AppError(
          400,
          'TRIP_NOT_STARTED',
          'Start the live trip first before completing it and claiming held tickets.'
        );
      }

      const bookingsRes = await client.query(
        `SELECT b.id, b.rider_id, b.tickets_escrowed, b.ticket_color, b.distance_km,
                b.completion_pin, COALESCE(b.pin_attempts, 0) AS pin_attempts,
                b.rider_confirmed, u.full_name AS rider_name
         FROM bookings b
         JOIN users u ON u.id = b.rider_id
         WHERE b.trip_id = $1 AND b.status IN ('CONFIRMED', 'BOARDED')
         FOR UPDATE OF b`,
        [trip.id]
      );

      // Verify all active riders confirmed or matched PIN (with per-booking brute-force lockout)
      for (const booking of bookingsRes.rows) {
        if (!booking.rider_confirmed) {
          if (Number(booking.pin_attempts) >= MAX_COMPLETION_PIN_ATTEMPTS) {
            throw new AppError(
              429,
              'PIN_ATTEMPTS_EXCEEDED',
              `Too many incorrect PIN attempts for ${booking.rider_name}. Please ask ${booking.rider_name} to tap "Confirm arrival" in their app.`
            );
          }
          const pin = String(submittedPins[booking.id] || '').trim();
          if (!booking.completion_pin || pin !== booking.completion_pin) {
            if (pin.length > 0) {
              // Persist failed attempt outside rollback by incrementing via standalone pool query
              await query(
                `UPDATE bookings SET pin_attempts = COALESCE(pin_attempts, 0) + 1 WHERE id = $1`,
                [booking.id]
              );
            }
            throw new AppError(
              400,
              'COMPLETION_CONFIRMATION_REQUIRED',
              `Arrival confirmation required for ${booking.rider_name}: ask them to tap "Confirm arrival" or provide their 4-digit completion PIN.`
            );
          }
        }
      }

      const driverBalRes = await client.query<{ ticket_balance: number }>(
        'SELECT ticket_balance FROM users WHERE id = $1',
        [trip.driver_id]
      );
      let totalTicketsPaid = 0;
      let driverBalanceAfter = Number(driverBalRes.rows[0]?.ticket_balance ?? 0);
      const isFromCampus = trip.trip_direction === 'FROM_CAMPUS';
      const destinationLabel = isFromCampus ? trip.destination_name : 'Mapúa Intramuros';

      for (const booking of bookingsRes.rows) {
        await client.query(
          `UPDATE bookings SET status = 'COMPLETED', rider_confirmed = TRUE WHERE id = $1`,
          [booking.id]
        );

        const payout = await applyTicketDelta(client, {
          userId: trip.driver_id,
          counterpartyId: booking.rider_id,
          tripId: trip.id,
          bookingId: booking.id,
          txType: 'TRIP_PAYOUT',
          ticketColor: booking.ticket_color,
          delta: booking.tickets_escrowed,
          description: `Trip payout (${booking.ticket_color} Ticket, ${Number(booking.distance_km || 0).toFixed(1)} km) from ${booking.rider_name} → ${destinationLabel}`,
        });

        totalTicketsPaid += booking.tickets_escrowed;
        driverBalanceAfter = payout.balanceAfter;
      }

      const updatedTrip = await client.query(
        `UPDATE trips SET status = 'COMPLETED' WHERE id = $1 RETURNING *`,
        [trip.id]
      );

      return {
        trip: updatedTrip.rows[0],
        completedBookingsCount: bookingsRes.rowCount ?? 0,
        totalTicketsPaid,
        driverBalanceAfter,
        destinationLabel,
      };
    });

    await notifyTripParticipants(summary.trip.id, summary.trip.driver_id, 'trip:status', {
      tripId: summary.trip.id,
      status: summary.trip.status,
      originName: summary.trip.origin_name,
    });

    res.json({
      message: `Trip completed at ${summary.destinationLabel}! ${summary.totalTicketsPaid} Cardinal Tickets transferred to your wallet.`,
      trip: summary.trip,
      completedBookingsCount: summary.completedBookingsCount,
      totalTicketsPaid: summary.totalTicketsPaid,
      driverBalanceAfter: summary.driverBalanceAfter,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/cancel', requireAuth, async (req, res, next) => {
  try {
    const tripId = assertUuidParam(req.params.id, 'trip ID');

    const result = await withTransaction(async (client) => {
      const tripRes = await client.query(
        `SELECT * FROM trips WHERE id = $1 AND driver_id = $2 AND status = 'SCHEDULED' FOR UPDATE`,
        [tripId, req.user!.id]
      );

      if (tripRes.rowCount === 0) {
        throw new AppError(400, 'CANNOT_CANCEL_TRIP', 'Scheduled trip not found or already in progress.');
      }

      const trip = tripRes.rows[0];
      const bookingsRes = await client.query(
        `SELECT id, rider_id, tickets_escrowed, ticket_color
         FROM bookings
         WHERE trip_id = $1 AND status IN ('CONFIRMED', 'BOARDED')
         FOR UPDATE`,
        [tripId]
      );

      const destLabel = trip.trip_direction === 'FROM_CAMPUS' ? trip.destination_name : 'Mapúa Intramuros';

      for (const b of bookingsRes.rows) {
        await client.query(
          `UPDATE bookings
           SET status = 'REFUNDED',
               cancellation_reason = 'Driver cancelled scheduled trip',
               cancelled_at = NOW(),
               refunded_tickets = $2,
               driver_compensation_tickets = 0
           WHERE id = $1`,
          [b.id, b.tickets_escrowed]
        );
        await applyTicketDelta(client, {
          userId: b.rider_id,
          counterpartyId: req.user!.id,
          tripId,
          bookingId: b.id,
          txType: 'BOOKING_REFUND',
          ticketColor: b.ticket_color,
          delta: b.tickets_escrowed,
          description: `Automatic 100% ticket refund — driver cancelled scheduled trip to ${destLabel}`,
        });
      }

      const cancelled = await client.query(
        `UPDATE trips SET status = 'CANCELLED' WHERE id = $1 RETURNING *`,
        [tripId]
      );

      return { trip: cancelled.rows[0], refundedBookings: bookingsRes.rowCount ?? 0 };
    });

    await notifyTripParticipants(result.trip.id, result.trip.driver_id, 'trip:status', {
      tripId: result.trip.id,
      status: result.trip.status,
      originName: result.trip.origin_name,
    });

    res.json({
      message: `Trip cancelled and ${result.refundedBookings} rider booking(s) automatically released back to wallet.`,
      ...result,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
