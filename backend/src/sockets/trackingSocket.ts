import { Server as HttpServer } from 'http';
import { Server, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { query } from '../config/db';
import { calculateDynamicEta, LiveEtaSummary } from '../services/etaService';
import { isValidLatLng, isValidUuid, sanitizeSpeedKmh } from '../utils/validation';

interface AuthedSocket extends Socket {
  userId?: string;
  userName?: string;
}

interface LocationPayload {
  tripId: string;
  role?: 'DRIVER' | 'RIDER';
  lat: number;
  lng: number;
  heading?: number | null;
  speedKmh?: number | null;
}

let ioInstance: Server | null = null;

// Per-trip OSRM ETA recalculation throttle (minimum 10s between recalculations per active trip)
const lastEtaCalcByTrip = new Map<string, number>();
const ETA_MIN_INTERVAL_MS = 10_000;

export function getIo(): Server | null {
  return ioInstance;
}

async function resolveSocketParticipantRole(
  tripId: string,
  userId: string
): Promise<{
  role: 'DRIVER' | 'RIDER';
  originLat: number;
  originLng: number;
  destinationLat: number;
  destinationLng: number;
  tripStatus: string;
} | null> {
  const tripRes = await query<{
    driver_id: string;
    origin_lat: number;
    origin_lng: number;
    destination_lat: number;
    destination_lng: number;
    status: string;
  }>(
    `SELECT driver_id, origin_lat, origin_lng, destination_lat, destination_lng, status
     FROM trips WHERE id = $1`,
    [tripId]
  );
  if (tripRes.rowCount === 0) return null;

  const trip = tripRes.rows[0];
  const base = {
    originLat: Number(trip.origin_lat),
    originLng: Number(trip.origin_lng),
    destinationLat: Number(trip.destination_lat),
    destinationLng: Number(trip.destination_lng),
    tripStatus: trip.status,
  };

  if (trip.driver_id === userId) {
    return { role: 'DRIVER', ...base };
  }

  const bookingRes = await query(
    `SELECT id FROM bookings
     WHERE trip_id = $1 AND rider_id = $2 AND status IN ('CONFIRMED', 'BOARDED', 'COMPLETED')
     LIMIT 1`,
    [tripId, userId]
  );
  if ((bookingRes.rowCount ?? 0) > 0) {
    return { role: 'RIDER', ...base };
  }

  return null;
}

/**
 * Sets up real-time Socket.IO rooms per trip for live driver & rider GPS markers,
 * dynamically recalculated ETAs, and real-time driver <-> rider trip chat.
 */
export function initTrackingSocket(httpServer: HttpServer): Server {
  const io = new Server(httpServer, {
    cors: {
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        const normalized = origin.trim().replace(/\/+$/, '');
        if (env.frontendOrigins.includes(normalized) || env.frontendOrigins.includes('*')) {
          return callback(null, true);
        }
        return callback(new Error(`Socket CORS origin blocked: ${origin}`));
      },
      methods: ['GET', 'POST'],
      credentials: true,
    },
  });
  ioInstance = io;

  io.use(async (socket: AuthedSocket, next) => {
    try {
      const token =
        (socket.handshake.auth?.token as string) ||
        socket.handshake.headers.authorization?.replace('Bearer ', '');

      if (!token) {
        return next(new Error('UNAUTHORIZED'));
      }

      const payload = jwt.verify(token, env.jwtSecret, {
        algorithms: ['HS256'],
      }) as { sub: string; tv?: number };

      const userRes = await query<{
        id: string;
        full_name: string;
        email_verified: boolean;
        token_version: number;
      }>(
        `SELECT id, full_name, email_verified, COALESCE(token_version, 0) AS token_version
         FROM users WHERE id = $1`,
        [payload.sub]
      );

      if (userRes.rowCount === 0) {
        return next(new Error('UNAUTHORIZED'));
      }

      const user = userRes.rows[0];
      if (typeof payload.tv === 'number' && payload.tv !== Number(user.token_version ?? 0)) {
        return next(new Error('UNAUTHORIZED'));
      }
      if (!user.email_verified && !env.allowVerificationSkip) {
        return next(new Error('UNAUTHORIZED'));
      }

      socket.userId = user.id;
      socket.userName = user.full_name;
      next();
    } catch {
      next(new Error('INVALID_TOKEN'));
    }
  });

  io.on('connection', (socket: AuthedSocket) => {
    if (socket.userId) {
      socket.join(`user:${socket.userId}`);
    }

    socket.on('trip:join', async (tripId: string) => {
      if (!socket.userId || !isValidUuid(tripId)) return;

      try {
        const participant = await resolveSocketParticipantRole(tripId, socket.userId);
        if (!participant) {
          socket.emit('trip:access_denied', {
            tripId,
            message: 'Only the driver and confirmed riders can subscribe to live trip telemetry.',
          });
          return;
        }

        socket.join(`trip:${tripId}`);

        const locRes = await query(
          `SELECT l.trip_id, l.user_id, l.role, l.lat, l.lng, l.heading, l.speed_kmh, l.updated_at, u.full_name
           FROM live_locations l
           JOIN users u ON u.id = l.user_id
           WHERE l.trip_id = $1`,
          [tripId]
        );
        socket.emit('trip:locations_snapshot', locRes.rows);

        // Immediately emit current ETAs so Driver & Rider maps sync on first frame
        const driverRow = locRes.rows.find((r) => r.role === 'DRIVER');
        const driverPos = driverRow
          ? { lat: Number(driverRow.lat), lng: Number(driverRow.lng) }
          : { lat: participant.originLat, lng: participant.originLng };
        const destinationPos = {
          lat: participant.destinationLat,
          lng: participant.destinationLng,
        };
        const speedKmh = sanitizeSpeedKmh(
          driverRow?.speed_kmh != null ? Number(driverRow.speed_kmh) : null
        );

        const pickupsRes = await query(
          `SELECT id, label, lat, lng
           FROM pickup_points
           WHERE trip_id = $1 AND is_active = TRUE
           ORDER BY sequence_order ASC`,
          [tripId]
        );
        const pickupEtas: Record<string, LiveEtaSummary> = {};
        for (const stop of pickupsRes.rows) {
          pickupEtas[stop.id] = await calculateDynamicEta({
            driverPos,
            pickupPos: { lat: Number(stop.lat), lng: Number(stop.lng) },
            destinationPos,
            currentSpeedKmh: speedKmh,
          });
        }
        const campusEta = await calculateDynamicEta({
          driverPos,
          destinationPos,
          currentSpeedKmh: speedKmh,
        });
        socket.emit('eta:update', {
          tripId,
          campusEta,
          pickupEtas,
        });
      } catch (err) {
        console.error('[Socket] trip:join snapshot failed:', err);
      }
    });

    socket.on('trip:leave', (tripId: string) => {
      if (isValidUuid(tripId)) socket.leave(`trip:${tripId}`);
    });

    socket.on('location:update', async (payload: LocationPayload) => {
      try {
        if (!socket.userId || !payload || !isValidUuid(payload.tripId)) return;
        if (!isValidLatLng(payload.lat, payload.lng)) return;

        const participant = await resolveSocketParticipantRole(payload.tripId, socket.userId);
        if (!participant) return;
        if (participant.tripStatus === 'COMPLETED' || participant.tripStatus === 'CANCELLED') return;

        // Always derive role server-side so riders cannot spoof DRIVER markers
        const safeRole = participant.role;
        const safeSpeedKmh = sanitizeSpeedKmh(payload.speedKmh);
        const safeHeading =
          typeof payload.heading === 'number' &&
          Number.isFinite(payload.heading) &&
          payload.heading >= 0 &&
          payload.heading <= 360
            ? payload.heading
            : null;

        await query(
          `INSERT INTO live_locations (trip_id, user_id, role, lat, lng, heading, speed_kmh, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
           ON CONFLICT (trip_id, user_id)
           DO UPDATE SET
             role = EXCLUDED.role,
             lat = EXCLUDED.lat,
             lng = EXCLUDED.lng,
             heading = EXCLUDED.heading,
             speed_kmh = EXCLUDED.speed_kmh,
             updated_at = NOW()`,
          [
            payload.tripId,
            socket.userId,
            safeRole,
            payload.lat,
            payload.lng,
            safeHeading,
            safeSpeedKmh,
          ]
        );

        io.to(`trip:${payload.tripId}`).emit('location:broadcast', {
          trip_id: payload.tripId,
          user_id: socket.userId,
          full_name: socket.userName,
          role: safeRole,
          lat: payload.lat,
          lng: payload.lng,
          heading: safeHeading,
          speed_kmh: safeSpeedKmh,
          updated_at: new Date().toISOString(),
        });

        if (safeRole === 'DRIVER') {
          const now = Date.now();
          const lastCalc = lastEtaCalcByTrip.get(payload.tripId) || 0;
          if (now - lastCalc < ETA_MIN_INTERVAL_MS) {
            return;
          }
          lastEtaCalcByTrip.set(payload.tripId, now);

          const destinationPos = {
            lat: participant.destinationLat,
            lng: participant.destinationLng,
          };

          const pickupsRes = await query(
            `SELECT id, label, lat, lng
             FROM pickup_points
             WHERE trip_id = $1 AND is_active = TRUE
             ORDER BY sequence_order ASC`,
            [payload.tripId]
          );

          const pickupEtas: Record<string, LiveEtaSummary> = {};
          for (const stop of pickupsRes.rows) {
            pickupEtas[stop.id] = await calculateDynamicEta({
              driverPos: { lat: payload.lat, lng: payload.lng },
              pickupPos: { lat: Number(stop.lat), lng: Number(stop.lng) },
              destinationPos,
              currentSpeedKmh: safeSpeedKmh,
            });
          }

          const campusEta = await calculateDynamicEta({
            driverPos: { lat: payload.lat, lng: payload.lng },
            destinationPos,
            currentSpeedKmh: safeSpeedKmh,
          });

          io.to(`trip:${payload.tripId}`).emit('eta:update', {
            tripId: payload.tripId,
            campusEta,
            pickupEtas,
          });
        }
      } catch (err) {
        console.error('[Socket] location:update failed:', err);
      }
    });
  });

  return io;
}
