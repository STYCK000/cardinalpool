import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../config/db';
import { MAPUA_INTRAMUROS_DESTINATION, MIN_ADVANCE_BOOKING_HOURS } from '../config/constants';
import { getTicketTierByDistance } from '../config/ticketTiers';
import { requireAuth, requireDriverCapability } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { validateAdvanceBookingWindow } from '../services/bookingRules';
import { computeDrivingRoute, calculateDynamicEta } from '../services/etaService';
import { suggestPickupPointsForRoute } from '../services/autoPickupService';
import { applyTicketDelta } from '../services/ticketService';
import { getIo } from '../sockets/trackingSocket';

const router = Router();

const pickupPointSchema = z.object({
  label: z.string().min(2).max(150),
  address: z.string().min(2).max(255),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  estimatedOffsetMinutes: z.number().int().min(0).max(300).optional(),
});

const createTripSchema = z.object({
  originName: z.string().min(2).max(200),
  originLat: z.number().min(-90).max(90),
  originLng: z.number().min(-180).max(180),
  departureTime: z.string().datetime({ offset: true }),
  totalSeats: z.number().int().min(1).max(8),
  ticketCost: z.number().int().min(1).max(500).optional(),
  notes: z.string().max(500).optional(),
  pickupPoints: z
    .array(pickupPointSchema)
    .min(1, 'Please add at least one along-the-way pick-up point.')
    .max(10),
});

const completeTripSchema = z.object({
  pins: z.record(z.string(), z.string().trim()).optional(),
});

const updateTripSchema = z.object({
  totalSeats: z.number().int().min(1).max(8).optional(),
  notes: z.string().max(500).optional(),
  departureTime: z.string().datetime({ offset: true }).optional(),
});

const suggestPickupsSchema = z.object({
  originLat: z.number().min(-90).max(90),
  originLng: z.number().min(-180).max(180),
  totalSeats: z.number().int().min(1).max(8).default(3),
});

async function notifyTripParticipants(tripId: string, driverId: string, event: string, payload: Record<string, unknown>) {
  const io = getIo();
  if (!io) return;
  io.to(`trip:${tripId}`).emit(event, payload);
  io.to(`user:${driverId}`).emit(event, payload);
  const ridersRes = await query<{ rider_id: string }>(
    `SELECT DISTINCT rider_id FROM bookings WHERE trip_id = $1 AND status IN ('CONFIRMED', 'BOARDED', 'COMPLETED', 'REFUNDED')`,
    [tripId]
  );
  for (const r of ridersRes.rows) {
    io.to(`user:${r.rider_id}`).emit(event, payload);
  }
}

router.post('/suggest-pickups', requireAuth, async (req, res, next) => {
  try {
    const body = suggestPickupsSchema.parse(req.body);
    const outcome = await suggestPickupPointsForRoute({
      origin: { lat: body.originLat, lng: body.originLng },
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

    const windowCheck = validateAdvanceBookingWindow(departureDate);
    if (!windowCheck.allowed) {
      throw new AppError(
        400,
        'DEPARTURE_TOO_SOON',
        `Trips must be scheduled at least ${MIN_ADVANCE_BOOKING_HOURS} hours in advance so riders can pre-book.`
      );
    }

    const waypoints = [
      { lat: body.originLat, lng: body.originLng },
      ...body.pickupPoints.map((p) => ({ lat: p.lat, lng: p.lng })),
      { lat: MAPUA_INTRAMUROS_DESTINATION.lat, lng: MAPUA_INTRAMUROS_DESTINATION.lng },
    ];
    const route = await computeDrivingRoute(waypoints);
    const distanceKm = Number((route.distanceMeters / 1000).toFixed(2));
    const tier = getTicketTierByDistance(distanceKm);

    const created = await withTransaction(async (client) => {
      const tripRes = await client.query(
        `INSERT INTO trips (
           driver_id, origin_name, origin_lat, origin_lng,
           destination_name, destination_lat, destination_lng,
           departure_time, total_seats, available_seats,
           distance_km, ticket_color, ticket_cost, payout_php,
           status, route_geojson, notes
         ) VALUES (
           $1, $2, $3, $4,
           $5, $6, $7,
           $8, $9, $9,
           $10, $11, $12, $13,
           'SCHEDULED', $14::jsonb, $15
         )
         RETURNING *`,
        [
          req.user!.id,
          body.originName.trim(),
          body.originLat,
          body.originLng,
          MAPUA_INTRAMUROS_DESTINATION.name,
          MAPUA_INTRAMUROS_DESTINATION.lat,
          MAPUA_INTRAMUROS_DESTINATION.lng,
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

      for (let i = 0; i < body.pickupPoints.length; i++) {
        const stop = body.pickupPoints[i];
        const stopRes = await client.query(
          `INSERT INTO pickup_points (
             trip_id, label, address, lat, lng, sequence_order, estimated_offset_minutes
           ) VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING *`,
          [
            trip.id,
            stop.label.trim(),
            stop.address.trim(),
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
    const statusFilter = req.query.status as string | undefined;
    const mineOnly = req.query.mine === 'true';

    const conditions: string[] = [];
    const params: unknown[] = [req.user!.id];

    if (statusFilter) {
      params.push(statusFilter);
      conditions.push(`t.status = $${params.length}`);
    } else if (mineOnly) {
      conditions.push(`t.status IN ('SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')`);
    } else {
      conditions.push(`t.status IN ('SCHEDULED', 'IN_PROGRESS')`);
    }

    if (mineOnly) {
      conditions.push(`t.driver_id = $1`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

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
                 FROM pickup_points p WHERE p.trip_id = t.id),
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
       ORDER BY t.departure_time ASC`,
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
    const tripId = req.params.id;
    const tripRes = await query(
      `SELECT t.*,
              u.full_name AS driver_name,
              u.university_role AS driver_role,
              u.department AS driver_department,
              u.vehicle_make, u.vehicle_model, u.vehicle_color, u.vehicle_plate_number
       FROM trips t
       JOIN users u ON u.id = t.driver_id
       WHERE t.id = $1`,
      [tripId]
    );

    if (tripRes.rowCount === 0) {
      throw new AppError(404, 'TRIP_NOT_FOUND', 'Trip not found.');
    }

    const trip = tripRes.rows[0];

    const [pickupsRes, bookingsRes, locationsRes] = await Promise.all([
      query('SELECT * FROM pickup_points WHERE trip_id = $1 ORDER BY sequence_order ASC', [tripId]),
      query(
        `SELECT b.id, b.trip_id, b.rider_id, b.pickup_point_id, b.seats_booked,
                b.distance_km, b.ticket_color, b.tickets_escrowed, b.payout_php,
                b.rider_confirmed, b.driver_redeemed, b.payout_request_id,
                CASE WHEN b.rider_id = $2 THEN b.completion_pin ELSE NULL END AS completion_pin,
                b.status, b.booked_at,
                u.full_name AS rider_name,
                u.university_role AS rider_role,
                u.department AS rider_department,
                u.university_id_number AS rider_university_id,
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
        [tripId, req.user!.id]
      ),
      query(
        `SELECT l.*, u.full_name
         FROM live_locations l
         JOIN users u ON u.id = l.user_id
         WHERE l.trip_id = $1`,
        [tripId]
      ),
    ]);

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

    const driverLoc = locationsRes.rows.find((l) => l.role === 'DRIVER');
    const driverPos = driverLoc
      ? { lat: driverLoc.lat, lng: driverLoc.lng }
      : { lat: trip.origin_lat, lng: trip.origin_lng };

    const myBooking = bookingsRes.rows.find((b) => b.rider_id === req.user!.id);
    const pickupPos = myBooking
      ? { lat: myBooking.pickup_lat, lng: myBooking.pickup_lng }
      : pickupsRes.rows[0]
        ? { lat: pickupsRes.rows[0].lat, lng: pickupsRes.rows[0].lng }
        : null;

    const eta = await calculateDynamicEta({
      driverPos,
      pickupPos,
      currentSpeedKmh: driverLoc?.speed_kmh ?? null,
    });

    res.json({
      trip: {
        ...trip,
        route_geojson: routeGeojson,
        pickup_points: pickupsRes.rows,
        bookings: bookingsRes.rows,
        live_locations: locationsRes.rows,
        eta,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/start', requireAuth, async (req, res, next) => {
  try {
    const result = await query(
      `UPDATE trips
       SET status = 'IN_PROGRESS'
       WHERE id = $1 AND driver_id = $2 AND status = 'SCHEDULED'
       RETURNING *`,
      [req.params.id, req.user!.id]
    );

    if (result.rowCount === 0) {
      throw new AppError(400, 'CANNOT_START_TRIP', 'Trip not found, not owned by you, or already started.');
    }

    const startedTrip = result.rows[0];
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
    const body = updateTripSchema.parse(req.body || {});
    const updated = await withTransaction(async (client) => {
      const tripRes = await client.query(
        `SELECT * FROM trips WHERE id = $1 AND driver_id = $2 FOR UPDATE`,
        [req.params.id, req.user!.id]
      );
      if (tripRes.rowCount === 0) {
        throw new AppError(404, 'TRIP_NOT_FOUND', 'Trip not found or you are not the driver.');
      }
      const trip = tripRes.rows[0];
      if (trip.status !== 'SCHEDULED') {
        throw new AppError(400, 'TRIP_LOCKED', 'Only scheduled trips can be edited.');
      }

      const bookedSeats = Number(trip.total_seats) - Number(trip.available_seats);
      const nextTotalSeats = body.totalSeats ?? trip.total_seats;
      if (nextTotalSeats < bookedSeats) {
        throw new AppError(
          400,
          'SEATS_BELOW_BOOKED',
          `Cannot reduce seats below ${bookedSeats} already booked.`
        );
      }

      let nextDeparture = trip.departure_time;
      if (body.departureTime) {
        if (bookedSeats > 0) {
          throw new AppError(
            400,
            'DEPARTURE_LOCKED',
            'Cannot change departure time once riders have already booked.'
          );
        }
        const depDate = new Date(body.departureTime);
        const check = validateAdvanceBookingWindow(depDate);
        if (!check.allowed) {
          throw new AppError(
            400,
            'DEPARTURE_TOO_SOON',
            `Trips must be scheduled at least ${MIN_ADVANCE_BOOKING_HOURS} hours in advance.`
          );
        }
        nextDeparture = depDate.toISOString();
      }

      const nextAvailable = nextTotalSeats - bookedSeats;
      const nextNotes = body.notes !== undefined ? body.notes.trim() || null : trip.notes;

      const saveRes = await client.query(
        `UPDATE trips
         SET total_seats = $1, available_seats = $2, departure_time = $3, notes = $4
         WHERE id = $5
         RETURNING *`,
        [nextTotalSeats, nextAvailable, nextDeparture, nextNotes, trip.id]
      );
      return saveRes.rows[0];
    });

    res.json({ message: 'Trip details updated.', trip: updated });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/complete', requireAuth, async (req, res, next) => {
  try {
    const body = completeTripSchema.parse(req.body || {});
    const submittedPins = body.pins ?? {};

    const summary = await withTransaction(async (client) => {
      const tripRes = await client.query(
        'SELECT * FROM trips WHERE id = $1 AND driver_id = $2 FOR UPDATE',
        [req.params.id, req.user!.id]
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

      const bookingsRes = await client.query(
        `SELECT b.id, b.rider_id, b.tickets_escrowed, b.ticket_color, b.distance_km,
                b.completion_pin, b.rider_confirmed, u.full_name AS rider_name
         FROM bookings b
         JOIN users u ON u.id = b.rider_id
         WHERE b.trip_id = $1 AND b.status IN ('CONFIRMED', 'BOARDED')
         FOR UPDATE OF b`,
        [trip.id]
      );

      for (const booking of bookingsRes.rows) {
        if (!booking.rider_confirmed) {
          const pin = String(submittedPins[booking.id] || '').trim();
          if (!booking.completion_pin || pin !== booking.completion_pin) {
            throw new AppError(
              400,
              'COMPLETION_CONFIRMATION_REQUIRED',
              `Arrival confirmation required for ${booking.rider_name}: ask them to tap "Confirm arrival" or provide their 4-digit completion PIN.`
            );
          }
        }
      }

      let totalTicketsPaid = 0;
      let driverBalanceAfter = 0;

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
          description: `Trip payout (${booking.ticket_color} Ticket, ${Number(booking.distance_km || 0).toFixed(1)} km) from ${booking.rider_name} to Mapúa Intramuros`,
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
      };
    });

    await notifyTripParticipants(summary.trip.id, summary.trip.driver_id, 'trip:status', {
      tripId: summary.trip.id,
      status: summary.trip.status,
      originName: summary.trip.origin_name,
    });

    res.json({
      message: `Trip completed at Mapúa Intramuros! ${summary.totalTicketsPaid} Cardinal Tickets transferred to your wallet.`,
      ...summary,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/cancel', requireAuth, async (req, res, next) => {
  try {
    const result = await withTransaction(async (client) => {
      const tripRes = await client.query(
        `SELECT * FROM trips WHERE id = $1 AND driver_id = $2 AND status = 'SCHEDULED' FOR UPDATE`,
        [req.params.id, req.user!.id]
      );

      if (tripRes.rowCount === 0) {
        throw new AppError(400, 'CANNOT_CANCEL_TRIP', 'Scheduled trip not found or already in progress.');
      }

      const bookingsRes = await client.query(
        `SELECT id, rider_id, tickets_escrowed, ticket_color
         FROM bookings
         WHERE trip_id = $1 AND status IN ('CONFIRMED', 'BOARDED')
         FOR UPDATE`,
        [req.params.id]
      );

      for (const b of bookingsRes.rows) {
        await client.query(`UPDATE bookings SET status = 'REFUNDED' WHERE id = $1`, [b.id]);
        await applyTicketDelta(client, {
          userId: b.rider_id,
          counterpartyId: req.user!.id,
          tripId: req.params.id,
          bookingId: b.id,
          txType: 'BOOKING_REFUND',
          ticketColor: b.ticket_color,
          delta: b.tickets_escrowed,
          description: 'Automatic ticket refund — driver cancelled scheduled trip to Mapúa Intramuros',
        });
      }

      const cancelled = await client.query(
        `UPDATE trips SET status = 'CANCELLED' WHERE id = $1 RETURNING *`,
        [req.params.id]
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
