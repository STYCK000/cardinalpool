import { Router } from 'express';
import { z } from 'zod';
import { query } from '../config/db';
import { requireAuth } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { getIo } from '../sockets/trackingSocket';
import { assertUuidParam } from '../utils/validation';

const router = Router();

const sendMessageSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, 'Message cannot be empty.')
    .max(500, 'Message is too long (max 500 chars).'),
});

async function resolveTripParticipantRole(
  tripId: string,
  userId: string
): Promise<'DRIVER' | 'RIDER' | null> {
  const tripRes = await query<{ driver_id: string }>('SELECT driver_id FROM trips WHERE id = $1', [
    tripId,
  ]);
  if (tripRes.rowCount === 0) {
    throw new AppError(404, 'TRIP_NOT_FOUND', 'Trip not found.');
  }
  if (tripRes.rows[0].driver_id === userId) {
    return 'DRIVER';
  }

  const bookingRes = await query(
    `SELECT id FROM bookings
     WHERE trip_id = $1 AND rider_id = $2 AND status IN ('CONFIRMED', 'BOARDED', 'COMPLETED')
     LIMIT 1`,
    [tripId, userId]
  );
  if ((bookingRes.rowCount ?? 0) > 0) {
    return 'RIDER';
  }

  return null;
}

/**
 * GET /api/chat/threads
 * Returns all trip chat threads the current user participates in (as driver or active/completed rider),
 * ordered by most recent message or upcoming departure.
 */
router.get('/threads', requireAuth, async (req, res, next) => {
  try {
    const result = await query(
      `SELECT t.id AS trip_id,
              t.origin_name,
              t.destination_name,
              t.trip_direction,
              t.departure_time,
              t.status AS trip_status,
              CASE WHEN t.driver_id = $1 THEN 'DRIVER' ELSE 'RIDER' END AS my_role,
              du.full_name AS driver_name,
              (SELECT COUNT(*)::int FROM bookings b2
               WHERE b2.trip_id = t.id AND b2.status IN ('CONFIRMED', 'BOARDED', 'COMPLETED')) AS rider_count,
              lm.message AS last_message,
              lm.created_at AS last_message_at,
              lu.full_name AS last_sender_name,
              lm.sender_id AS last_sender_id
       FROM trips t
       JOIN users du ON du.id = t.driver_id
       LEFT JOIN LATERAL (
         SELECT m.message, m.created_at, m.sender_id
         FROM trip_messages m
         WHERE m.trip_id = t.id
         ORDER BY m.created_at DESC
         LIMIT 1
       ) lm ON TRUE
       LEFT JOIN users lu ON lu.id = lm.sender_id
       WHERE t.status IN ('SCHEDULED', 'IN_PROGRESS', 'COMPLETED')
         AND (
           t.driver_id = $1
           OR EXISTS (
             SELECT 1 FROM bookings b
             WHERE b.trip_id = t.id AND b.rider_id = $1 AND b.status IN ('CONFIRMED', 'BOARDED', 'COMPLETED')
           )
         )
       ORDER BY COALESCE(lm.created_at, t.departure_time) DESC
       LIMIT 30`,
      [req.user!.id]
    );

    res.json({ threads: result.rows });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/chat/:tripId
 * Returns the latest 200 messages chronologically (accessible only to the trip's driver and booked riders).
 */
router.get('/:tripId', requireAuth, async (req, res, next) => {
  try {
    const tripId = assertUuidParam(req.params.tripId, 'trip ID');
    const role = await resolveTripParticipantRole(tripId, req.user!.id);
    if (!role) {
      throw new AppError(
        403,
        'CHAT_ACCESS_DENIED',
        'Book a seat on this carpool to chat with the driver and fellow riders.'
      );
    }

    const msgRes = await query(
      `SELECT m.id, m.trip_id, m.sender_id, m.sender_role, m.message, m.created_at,
              u.full_name AS sender_name, u.university_role AS sender_university_role
       FROM trip_messages m
       JOIN users u ON u.id = m.sender_id
       WHERE m.trip_id = $1
       ORDER BY m.created_at DESC
       LIMIT 200`,
      [tripId]
    );

    res.json({ role, messages: msgRes.rows.reverse() });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/chat/:tripId
 * Persists a chat message and broadcasts it in real time via Socket.IO (deduplicated across trip + user rooms).
 */
router.post('/:tripId', requireAuth, async (req, res, next) => {
  try {
    const tripId = assertUuidParam(req.params.tripId, 'trip ID');
    const body = sendMessageSchema.parse(req.body);
    const role = await resolveTripParticipantRole(tripId, req.user!.id);

    if (!role) {
      throw new AppError(
        403,
        'CHAT_ACCESS_DENIED',
        'Only the driver and booked riders on this trip can send messages.'
      );
    }

    const insertRes = await query(
      `INSERT INTO trip_messages (trip_id, sender_id, sender_role, message)
       VALUES ($1, $2, $3, $4)
       RETURNING id, trip_id, sender_id, sender_role, message, created_at`,
      [tripId, req.user!.id, role, body.message]
    );

    const saved = {
      ...insertRes.rows[0],
      sender_name: req.user!.fullName,
      sender_university_role: req.user!.universityRole,
    };

    const io = getIo();
    if (io) {
      const participantsRes = await query<{ user_id: string }>(
        `SELECT driver_id AS user_id FROM trips WHERE id = $1
         UNION
         SELECT rider_id AS user_id FROM bookings WHERE trip_id = $1 AND status IN ('CONFIRMED', 'BOARDED', 'COMPLETED')`,
        [tripId]
      );
      // Chain rooms in a single broadcast operator so sockets in both trip & user rooms receive exactly one event
      let broadcast = io.to(`trip:${tripId}`);
      for (const row of participantsRes.rows) {
        broadcast = broadcast.to(`user:${row.user_id}`);
      }
      broadcast.emit('chat:message', saved);
    }

    res.status(201).json({ message: saved });
  } catch (err) {
    next(err);
  }
});

export default router;
