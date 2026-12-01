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

const router = Router();

const createBookingSchema = z.object({
  tripId: z.string().uuid(),
  pickupPointId: z.string().uuid(),
  seatsBooked: z.number().int().min(1).max(4).default(1),
});

router.post('/', requireAuth, async (req, res, next) => {
  try {
    const body = createBookingSchema.parse(req.body);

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
        'SELECT id, label, address, lat, lng FROM pickup_points WHERE id = $1 AND trip_id = $2',
        [body.pickupPointId, trip.id]
      );

      if (pickupRes.rowCount === 0) {
        throw new AppError(400, 'INVALID_PICKUP_POINT', 'Selected pick-up point does not belong to this trip.');
      }

      const pickupPoint = pickupRes.rows[0];
      const isFromCampus = trip.trip_direction === 'FROM_CAMPUS';

      const legWaypoints = isFromCampus
        ? [
            { lat: MAPUA_INTRAMUROS_DESTINATION.lat, lng: MAPUA_INTRAMUROS_DESTINATION.lng },
            { lat: pickupPoint.lat, lng: pickupPoint.lng },
          ]
        : [
            { lat: pickupPoint.lat, lng: pickupPoint.lng },
            { lat: MAPUA_INTRAMUROS_DESTINATION.lat, lng: MAPUA_INTRAMUROS_DESTINATION.lng },
          ];
      const routeToCampus = await computeDrivingRoute(legWaypoints);
      const distanceKm = Number((routeToCampus.distanceMeters / 1000).toFixed(2));
      const tier = getTicketTierByDistance(distanceKm);
      const totalTicketCost = tier.ticketCost * body.seatsBooked;
      const totalPayoutPhp = tier.payoutPhp * body.seatsBooked;
      const completionPin = generateCompletionPin();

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
      const payload = { tripId: outcome.booking.trip_id, bookingId: outcome.booking.id, status: outcome.booking.status };
      io.to(`trip:${outcome.booking.trip_id}`).emit('booking:updated', payload);
      io.to(`user:${outcome.driverId}`).emit('booking:updated', payload);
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
    const result = await query(
      `UPDATE bookings b
       SET status = 'BOARDED'
       FROM trips t
       WHERE b.id = $1
         AND b.trip_id = t.id
         AND t.driver_id = $2
         AND b.status = 'CONFIRMED'
       RETURNING b.*`,
      [req.params.id, req.user!.id]
    );

    if (result.rowCount === 0) {
      throw new AppError(400, 'CANNOT_BOARD', 'Confirmed booking not found or you are not the driver.');
    }

    const boarded = result.rows[0];
    const io = getIo();
    if (io) {
      const payload = { tripId: boarded.trip_id, bookingId: boarded.id, status: boarded.status };
      io.to(`trip:${boarded.trip_id}`).emit('booking:updated', payload);
      io.to(`user:${boarded.rider_id}`).emit('booking:updated', payload);
    }

    res.json({ message: 'Passenger marked as picked up!', booking: boarded });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/confirm-completion', requireAuth, async (req, res, next) => {
  try {
    const result = await query(
      `UPDATE bookings b
       SET rider_confirmed = TRUE
       FROM trips t
       WHERE b.id = $1
         AND b.trip_id = t.id
         AND b.rider_id = $2
         AND b.status IN ('CONFIRMED', 'BOARDED')
         AND t.status = 'IN_PROGRESS'
       RETURNING b.*`,
      [req.params.id, req.user!.id]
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
      io.to(`trip:${confirmedBooking.trip_id}`).emit('booking:updated', {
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
    const body = cancelBookingSchema.parse(req.body || {});
    const cleanReason = body.reason?.trim() || null;

    const outcome = await withTransaction(async (client) => {
      const bookingRes = await client.query(
        `SELECT b.*, t.departure_time, t.driver_id, t.status AS trip_status,
                t.schedule_updated_at, t.origin_name, u.full_name AS rider_name
         FROM bookings b
         JOIN trips t ON t.id = b.trip_id
         JOIN users u ON u.id = b.rider_id
         WHERE b.id = $1 AND b.rider_id = $2
         FOR UPDATE OF b`,
        [req.params.id, req.user!.id]
      );

      if (bookingRes.rowCount === 0) {
        throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found.');
      }

      const booking = bookingRes.rows[0];
      const policy = evaluateCancellationPolicy({
        departureTime: booking.departure_time,
        bookedAt: booking.booked_at,
        scheduleUpdatedAt: booking.schedule_updated_at,
        ticketsEscrowed: Number(booking.tickets_escrowed || 0),
        tripStatus: booking.trip_status,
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
        'UPDATE trips SET available_seats = available_seats + $1 WHERE id = $2',
        [booking.seats_booked, booking.trip_id]
      );

      let riderBalanceAfter: number | null = null;
      if (policy.refundTickets > 0) {
        const wallet = await applyTicketDelta(client, {
          userId: req.user!.id,
          counterpartyId: booking.driver_id,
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
          userId: booking.driver_id,
          counterpartyId: req.user!.id,
          tripId: booking.trip_id,
          bookingId: booking.id,
          txType: 'TRIP_PAYOUT',
          ticketColor: booking.ticket_color,
          delta: policy.driverCompensationTickets,
          description: `Late-cancel compensation (${100 - policy.refundPercent}%) from ${booking.rider_name} on ${booking.origin_name}`,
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
        driverId: booking.driver_id,
        riderName: booking.rider_name,
        originName: booking.origin_name,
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
      io.to(`trip:${outcome.tripId}`).emit('booking:updated', payload);
      io.to(`user:${outcome.driverId}`).emit('booking:updated', payload);
    }

    const message =
      outcome.refundPercent === 100
        ? `Booking cancelled (${outcome.tier === 'DRIVER_MODIFIED_OPT_OUT' ? 'free opt-out' : '100% refund'}). ${outcome.refundedTickets} Cardinal Tickets returned to your wallet.`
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
