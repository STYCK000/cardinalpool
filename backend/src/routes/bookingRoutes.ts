import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../config/db';
import { MAPUA_INTRAMUROS_DESTINATION, MIN_ADVANCE_BOOKING_HOURS } from '../config/constants';
import { generateCompletionPin, getTicketTierByDistance } from '../config/ticketTiers';
import { requireAuth } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { evaluateCancellationPolicy, validateAdvanceBookingWindow } from '../services/bookingRules';
import { computeDrivingRoute } from '../services/etaService';
import { applyTicketDelta } from '../services/ticketService';
import { getIo } from '../sockets/trackingSocket';
import { assertUuidParam } from '../utils/validation';

const router = Router();

const createBookingSchema = z.object({
  tripId: z.string().uuid(),
  pickupPointId: z.string().uuid(),
  seatsBooked: z.number().int().min(1).max(4).default(1),
});

router.post('/', requireAuth, async (req, res, next) => {
  try {
    const body = createBookingSchema.parse(req.body);

    // Pre-read coordinates and compute OSRM distance OUTSIDE the DB lock so network latency never stalls PostgreSQL
    const preCheck = await query<{
      trip_direction: string;
      lat: number;
      lng: number;
    }>(
      `SELECT t.trip_direction, p.lat, p.lng
       FROM trips t
       JOIN pickup_points p ON p.trip_id = t.id
       WHERE t.id = $1 AND p.id = $2 AND p.is_active = TRUE`,
      [body.tripId, body.pickupPointId]
    );
    if (preCheck.rowCount === 0) {
      throw new AppError(404, 'TRIP_OR_STOP_NOT_FOUND', 'Trip or active pick-up stop not found.');
    }

    const preRow = preCheck.rows[0];
    const isFromCampusPre = preRow.trip_direction === 'FROM_CAMPUS';
    const legWaypoints = isFromCampusPre
      ? [
          { lat: MAPUA_INTRAMUROS_DESTINATION.lat, lng: MAPUA_INTRAMUROS_DESTINATION.lng },
          { lat: Number(preRow.lat), lng: Number(preRow.lng) },
        ]
      : [
          { lat: Number(preRow.lat), lng: Number(preRow.lng) },
          { lat: MAPUA_INTRAMUROS_DESTINATION.lat, lng: MAPUA_INTRAMUROS_DESTINATION.lng },
        ];
    const routeToCampus = await computeDrivingRoute(legWaypoints);
    const distanceKm = Number((routeToCampus.distanceMeters / 1000).toFixed(2));
    const tier = getTicketTierByDistance(distanceKm);
    const totalTicketCost = tier.ticketCost * body.seatsBooked;
    const totalPayoutPhp = tier.payoutPhp * body.seatsBooked;
    const completionPin = generateCompletionPin();

    const outcome = await withTransaction(async (client) => {
      const tripRes = await client.query(
        `SELECT t.*, u.full_name AS driver_name
         FROM trips t
         JOIN users u ON u.id = t.driver_id
         WHERE t.id = $1
         FOR UPDATE OF t`,
        [body.tripId]
      );

      if (tripRes.rowCount === 0) {
        throw new AppError(404, 'TRIP_NOT_FOUND', 'Trip not found.');
      }

      const trip = tripRes.rows[0];

      if (trip.driver_id === req.user!.id) {
        throw new AppError(400, 'SELF_BOOKING_NOT_ALLOWED', 'You cannot book a seat on your own trip.');
      }

      if (trip.status !== 'SCHEDULED') {
        throw new AppError(400, 'TRIP_NOT_BOOKABLE', 'This trip is no longer accepting bookings.');
      }

      const windowCheck = validateAdvanceBookingWindow(trip.departure_time);
      if (!windowCheck.allowed) {
        throw new AppError(
          400,
          'BOOKING_WINDOW_CLOSED',
          windowCheck.reason || `Must book at least ${MIN_ADVANCE_BOOKING_HOURS} hours ahead.`,
          {
            hoursUntilDeparture: Number(windowCheck.hoursUntilDeparture.toFixed(2)),
            requiredHours: windowCheck.requiredHours,
          }
        );
      }

      const existingActive = await client.query(
        `SELECT id FROM bookings
         WHERE trip_id = $1 AND rider_id = $2 AND status IN ('CONFIRMED', 'BOARDED')
         LIMIT 1`,
        [trip.id, req.user!.id]
      );
      if ((existingActive.rowCount ?? 0) > 0) {
        throw new AppError(
          409,
          'ALREADY_BOOKED',
          'You already have an active seat booked on this trip.'
        );
      }

      if (trip.available_seats < body.seatsBooked) {
        throw new AppError(
          409,
          'INSUFFICIENT_SEATS',
          `Only ${trip.available_seats} seat(s) left on this carpool.`
        );
      }

      const pickupRes = await client.query(
        `SELECT id, label, address, lat, lng
         FROM pickup_points
         WHERE id = $1 AND trip_id = $2 AND is_active = TRUE`,
        [body.pickupPointId, trip.id]
      );

      if (pickupRes.rowCount === 0) {
        throw new AppError(400, 'INVALID_PICKUP_POINT', 'Selected pick-up point is no longer available on this trip.');
      }

      const pickupPoint = pickupRes.rows[0];
      const isFromCampus = trip.trip_direction === 'FROM_CAMPUS';

      const bookingRes = await client.query(
        `INSERT INTO bookings (
           trip_id, rider_id, pickup_point_id, seats_booked,
           distance_km, ticket_color, tickets_escrowed, payout_php, completion_pin,
           status, booked_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'CONFIRMED', NOW())
         RETURNING *`,
        [
          trip.id,
          req.user!.id,
          pickupPoint.id,
          body.seatsBooked,
          distanceKm,
          tier.color,
          totalTicketCost,
          totalPayoutPhp,
          completionPin,
        ]
      );
      const booking = bookingRes.rows[0];

      const legDescription = isFromCampus
        ? `from Mapúa Intramuros to ${pickupPoint.label}`
        : `from ${pickupPoint.label} to Mapúa Intramuros`;

      const walletUpdate = await applyTicketDelta(client, {
        userId: req.user!.id,
        counterpartyId: trip.driver_id,
        tripId: trip.id,
        bookingId: booking.id,
        txType: 'BOOKING_ESCROW',
        ticketColor: tier.color,
        delta: -totalTicketCost,
        description: `Held ${totalTicketCost} ${tier.name}s (${tier.label}, ${distanceKm} km) for ${body.seatsBooked} seat(s) ${legDescription} (Driver: ${trip.driver_name})`,
      });

      await client.query(
        'UPDATE trips SET available_seats = available_seats - $1 WHERE id = $2',
        [body.seatsBooked, trip.id]
      );

      return {
        booking,
        driverId: trip.driver_id,
        tier,
        distanceKm,
        balanceAfter: walletUpdate.balanceAfter,
        pickupLabel: pickupPoint.label,
      };
    });

    const io = getIo();
    if (io) {
      const payload = {
        tripId: outcome.booking.trip_id,
        bookingId: outcome.booking.id,
        status: outcome.booking.status,
      };
      io.to(`trip:${outcome.booking.trip_id}`).to(`user:${outcome.driverId}`).emit('booking:updated', payload);
    }

    res.status(201).json({
      message: `Seat confirmed at ${outcome.pickupLabel}! ${outcome.booking.tickets_escrowed} ${outcome.tier.name}s placed in Held Tickets. Completion PIN: ${outcome.booking.completion_pin}`,
      booking: outcome.booking,
      ticketBalance: outcome.balanceAfter,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const result = await query(
      `SELECT b.*,
              t.origin_name, t.destination_name, t.trip_direction, t.departure_time, t.status AS trip_status,
              t.ticket_cost, t.schedule_updated_at,
              u.full_name AS driver_name, u.vehicle_make, u.vehicle_model, u.vehicle_color, u.vehicle_plate_number,
              u.driver_verified,
              (SELECT ROUND(AVG(r.stars)::numeric, 1)::float FROM trip_ratings r WHERE r.ratee_id = t.driver_id) AS driver_avg_rating,
              (SELECT COUNT(*)::int FROM trip_ratings r WHERE r.ratee_id = t.driver_id) AS driver_rating_count,
              EXISTS(SELECT 1 FROM trip_ratings r WHERE r.booking_id = b.id AND r.rater_id = b.rider_id) AS rider_has_rated,
              (SELECT r.stars FROM trip_ratings r WHERE r.booking_id = b.id AND r.rater_id = b.rider_id LIMIT 1) AS rider_rating_stars,
              p.label AS pickup_label, p.address AS pickup_address, p.lat AS pickup_lat, p.lng AS pickup_lng,
              pr.status AS payout_status
       FROM bookings b
       JOIN trips t ON t.id = b.trip_id
       JOIN users u ON u.id = t.driver_id
       JOIN pickup_points p ON p.id = b.pickup_point_id
       LEFT JOIN payout_requests pr ON pr.id = b.payout_request_id
       WHERE b.rider_id = $1
       ORDER BY t.departure_time DESC`,
      [req.user!.id]
    );

    res.json({ bookings: result.rows });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/board', requireAuth, async (req, res, next) => {
  try {
    const bookingId = assertUuidParam(req.params.id, 'booking ID');
    const result = await query(
      `UPDATE bookings b
       SET status = 'BOARDED'
       FROM trips t
       WHERE b.id = $1
         AND b.trip_id = t.id
         AND t.driver_id = $2
         AND t.status = 'IN_PROGRESS'
         AND b.status = 'CONFIRMED'
       RETURNING b.*`,
      [bookingId, req.user!.id]
    );

    if (result.rowCount === 0) {
      throw new AppError(
        400,
        'CANNOT_BOARD',
        'Cannot mark picked up: trip must be live (IN_PROGRESS) and the booking must be confirmed.'
      );
    }

    const boarded = result.rows[0];
    const io = getIo();
    if (io) {
      const payload = { tripId: boarded.trip_id, bookingId: boarded.id, status: boarded.status };
      io.to(`trip:${boarded.trip_id}`).to(`user:${boarded.rider_id}`).emit('booking:updated', payload);
    }

    res.json({ message: 'Passenger marked as picked up!', booking: boarded });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/bookings/:id/no-show
 * Allows the driver during an active IN_PROGRESS trip (at least 10 min after scheduled departure)
 * to mark an unboarded CONFIRMED rider as a no-show so one absent rider never deadlocks trip completion.
 */
router.post('/:id/no-show', requireAuth, async (req, res, next) => {
  try {
    const bookingId = assertUuidParam(req.params.id, 'booking ID');

    const outcome = await withTransaction(async (client) => {
      const tripRowRes = await client.query<{
        trip_id: string;
        departure_time: string;
        status: string;
        origin_name: string;
      }>(
        `SELECT t.id AS trip_id, t.departure_time, t.status, t.origin_name
         FROM bookings b
         JOIN trips t ON t.id = b.trip_id
         WHERE b.id = $1 AND t.driver_id = $2
         FOR UPDATE OF t`,
        [bookingId, req.user!.id]
      );

      if (tripRowRes.rowCount === 0) {
        throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found or you are not the assigned driver.');
      }

      const tripRow = tripRowRes.rows[0];
      if (tripRow.status !== 'IN_PROGRESS') {
        throw new AppError(400, 'TRIP_NOT_LIVE', 'No-show can only be marked during a live in-progress trip.');
      }

      const minutesSinceDep = (Date.now() - new Date(tripRow.departure_time).getTime()) / (1000 * 60);
      if (minutesSinceDep < 10) {
        throw new AppError(
          400,
          'NO_SHOW_GRACE_ACTIVE',
          `Wait until at least 10 minutes past scheduled departure before marking a rider as no-show (${Math.ceil(10 - minutesSinceDep)} min left).`
        );
      }

      const bookingRes = await client.query<{
        id: string;
        rider_id: string;
        seats_booked: number;
        tickets_escrowed: number;
        ticket_color: 'GREEN' | 'BLUE' | 'GOLD';
        rider_name: string;
      }>(
        `SELECT b.id, b.rider_id, b.seats_booked, b.tickets_escrowed, b.ticket_color, u.full_name AS rider_name
         FROM bookings b
         JOIN users u ON u.id = b.rider_id
         WHERE b.id = $1 AND b.trip_id = $2 AND b.status = 'CONFIRMED'
         FOR UPDATE OF b`,
        [bookingId, tripRow.trip_id]
      );

      if (bookingRes.rowCount === 0) {
        throw new AppError(400, 'CANNOT_MARK_NO_SHOW', 'Only unboarded confirmed riders can be marked no-show.');
      }

      const b = bookingRes.rows[0];
      await client.query(
        `UPDATE bookings
         SET status = 'CANCELLED',
             cancellation_reason = 'Marked as passenger no-show at pick-up point',
             cancelled_at = NOW(),
             refunded_tickets = 0,
             driver_compensation_tickets = $2
         WHERE id = $1`,
        [b.id, b.tickets_escrowed]
      );

      await client.query(
        'UPDATE trips SET available_seats = LEAST(total_seats, available_seats + $1) WHERE id = $2',
        [b.seats_booked, tripRow.trip_id]
      );

      await applyTicketDelta(client, {
        userId: req.user!.id,
        counterpartyId: b.rider_id,
        tripId: tripRow.trip_id,
        bookingId: b.id,
        txType: 'TRIP_PAYOUT',
        ticketColor: b.ticket_color,
        delta: b.tickets_escrowed,
        description: `Passenger no-show compensation from ${b.rider_name} on ${tripRow.origin_name}`,
      });

      return {
        tripId: tripRow.trip_id,
        bookingId: b.id,
        riderId: b.rider_id,
        riderName: b.rider_name,
        tickets: b.tickets_escrowed,
      };
    });

    const io = getIo();
    if (io) {
      io.to(`trip:${outcome.tripId}`).to(`user:${outcome.riderId}`).emit('booking:updated', {
        tripId: outcome.tripId,
        bookingId: outcome.bookingId,
        status: 'CANCELLED',
        markedNoShow: true,
      });
    }

    res.json({
      message: `${outcome.riderName} marked as no-show. You can now complete the trip for your boarded riders.`,
      ...outcome,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/confirm-completion', requireAuth, async (req, res, next) => {
  try {
    const bookingId = assertUuidParam(req.params.id, 'booking ID');
    const result = await query(
      `UPDATE bookings b
       SET rider_confirmed = TRUE
       FROM trips t
       WHERE b.id = $1
         AND b.trip_id = t.id
         AND b.rider_id = $2
         AND b.status IN ('CONFIRMED', 'BOARDED')
         AND t.status = 'IN_PROGRESS'
       RETURNING b.*, t.driver_id`,
      [bookingId, req.user!.id]
    );

    if (result.rowCount === 0) {
      throw new AppError(
        400,
        'CANNOT_CONFIRM_ARRIVAL',
        'Active in-progress booking not found. You can confirm arrival once the driver has started the trip.'
      );
    }

    const confirmedBooking = result.rows[0];
    const io = getIo();
    if (io) {
      io.to(`trip:${confirmedBooking.trip_id}`)
        .to(`user:${confirmedBooking.driver_id}`)
        .emit('booking:updated', {
          tripId: confirmedBooking.trip_id,
          bookingId: confirmedBooking.id,
          riderConfirmed: true,
        });
    }

    res.json({
      message: 'Arrival confirmed! The driver can now complete the trip and receive the held tickets.',
      booking: confirmedBooking,
    });
  } catch (err) {
    next(err);
  }
});

const cancelBookingSchema = z.object({
  reason: z.string().trim().max(200).optional(),
});

router.post('/:id/cancel', requireAuth, async (req, res, next) => {
  try {
    const bookingId = assertUuidParam(req.params.id, 'booking ID');
    const body = cancelBookingSchema.parse(req.body || {});
    const cleanReason = body.reason?.trim() || null;

    const outcome = await withTransaction(async (client) => {
      // Lock trips FIRST, then bookings (matches tripRoutes lock order to eliminate PG 40P01 deadlocks)
      const tripLockRes = await client.query<{
        trip_id: string;
        departure_time: string;
        driver_id: string;
        trip_status: string;
        schedule_updated_at: string | null;
        origin_name: string;
      }>(
        `SELECT t.id AS trip_id, t.departure_time, t.driver_id, t.status AS trip_status,
                t.schedule_updated_at, t.origin_name
         FROM bookings b
         JOIN trips t ON t.id = b.trip_id
         WHERE b.id = $1 AND b.rider_id = $2
         FOR UPDATE OF t`,
        [bookingId, req.user!.id]
      );

      if (tripLockRes.rowCount === 0) {
        throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found.');
      }

      const tripInfo = tripLockRes.rows[0];
      const bookingRes = await client.query(
        `SELECT b.*, u.full_name AS rider_name, u.ticket_balance AS rider_balance
         FROM bookings b
         JOIN users u ON u.id = b.rider_id
         WHERE b.id = $1 AND b.rider_id = $2
         FOR UPDATE OF b`,
        [bookingId, req.user!.id]
      );

      if (bookingRes.rowCount === 0) {
        throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found.');
      }

      const booking = bookingRes.rows[0];
      const policy = evaluateCancellationPolicy({
        departureTime: tripInfo.departure_time,
        bookedAt: booking.booked_at,
        scheduleUpdatedAt: tripInfo.schedule_updated_at,
        ticketsEscrowed: Number(booking.tickets_escrowed || 0),
        tripStatus: tripInfo.trip_status,
        bookingStatus: booking.status,
      });

      if (!policy.allowed) {
        throw new AppError(400, 'CANCELLATION_LOCKED', policy.reason);
      }

      const nextStatus = policy.refundPercent === 100 ? 'REFUNDED' : 'CANCELLED';

      await client.query(
        `UPDATE bookings
         SET status = $2,
             cancellation_reason = $3,
             cancelled_at = NOW(),
             refunded_tickets = $4,
             driver_compensation_tickets = $5
         WHERE id = $1`,
        [
          booking.id,
          nextStatus,
          cleanReason,
          policy.refundTickets,
          policy.driverCompensationTickets,
        ]
      );

      await client.query(
        'UPDATE trips SET available_seats = LEAST(total_seats, available_seats + $1) WHERE id = $2',
        [booking.seats_booked, booking.trip_id]
      );

      let riderBalanceAfter: number = Number(booking.rider_balance ?? 0);
      if (policy.refundTickets > 0) {
        const wallet = await applyTicketDelta(client, {
          userId: req.user!.id,
          counterpartyId: tripInfo.driver_id,
          tripId: booking.trip_id,
          bookingId: booking.id,
          txType: 'BOOKING_REFUND',
          ticketColor: booking.ticket_color,
          delta: policy.refundTickets,
          description: `Refunded ${policy.refundTickets} held Cardinal Tickets (${policy.refundPercent}%) for cancelled booking`,
        });
        riderBalanceAfter = wallet.balanceAfter;
      }

      if (policy.driverCompensationTickets > 0) {
        await applyTicketDelta(client, {
          userId: tripInfo.driver_id,
          counterpartyId: req.user!.id,
          tripId: booking.trip_id,
          bookingId: booking.id,
          txType: 'TRIP_PAYOUT',
          ticketColor: booking.ticket_color,
          delta: policy.driverCompensationTickets,
          description: `Late-cancel compensation (${100 - policy.refundPercent}%) from ${booking.rider_name} on ${tripInfo.origin_name}`,
        });
      }

      return {
        status: nextStatus,
        tier: policy.tier,
        refundPercent: policy.refundPercent,
        refundedTickets: policy.refundTickets,
        driverCompensationTickets: policy.driverCompensationTickets,
        ticketBalance: riderBalanceAfter,
        tripId: booking.trip_id,
        bookingId: booking.id,
        driverId: tripInfo.driver_id,
        riderName: booking.rider_name,
        originName: tripInfo.origin_name,
        reason: cleanReason,
      };
    });

    const io = getIo();
    if (io) {
      const payload = {
        tripId: outcome.tripId,
        bookingId: outcome.bookingId,
        status: outcome.status,
        cancelledByRider: true,
        riderName: outcome.riderName,
        originName: outcome.originName,
        reason: outcome.reason,
        refundPercent: outcome.refundPercent,
        driverCompensationTickets: outcome.driverCompensationTickets,
      };
      io.to(`trip:${outcome.tripId}`).to(`user:${outcome.driverId}`).emit('booking:updated', payload);
    }

    const message =
      outcome.refundPercent === 100
        ? `Booking cancelled (${outcome.tier === 'DRIVER_MODIFIED_OPT_OUT' ? 'free opt-out' : outcome.tier === 'DRIVER_NO_SHOW_GRACE' ? 'late departure grace' : '100% refund'}). ${outcome.refundedTickets} Cardinal Tickets returned to your wallet.`
        : outcome.refundedTickets > 0
          ? `Booking cancelled and seat released. ${outcome.refundedTickets} tickets (${outcome.refundPercent}%) refunded to your wallet; ${outcome.driverCompensationTickets} tickets compensated to the driver.`
          : `Seat released for the driver (0% refund under 1h). ${outcome.driverCompensationTickets} held tickets compensated to the driver.`;

    res.json({
      message,
      tier: outcome.tier,
      refundPercent: outcome.refundPercent,
      refundedTickets: outcome.refundedTickets,
      driverCompensationTickets: outcome.driverCompensationTickets,
      ticketBalance: outcome.ticketBalance,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
