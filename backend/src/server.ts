import http from 'http';
import { createApp } from './app';
import { env, validateProductionEnv } from './config/env';
import { pool, query } from './config/db';
import { ADMIN_EMAILS, MIN_ADVANCE_BOOKING_HOURS } from './config/constants';
import { initTrackingSocket } from './sockets/trackingSocket';

async function syncDatabaseRuntimeRules() {
  const safeHours = Math.max(1, Math.floor(MIN_ADVANCE_BOOKING_HOURS));
  try {
    await query(
      `CREATE OR REPLACE FUNCTION enforce_24h_advance_booking()
       RETURNS TRIGGER AS $$
       DECLARE
         v_departure_time TIMESTAMPTZ;
       BEGIN
         SELECT departure_time INTO v_departure_time
         FROM trips
         WHERE id = NEW.trip_id;

         IF v_departure_time IS NULL THEN
           RAISE EXCEPTION 'Trip not found for booking';
         END IF;

         IF v_departure_time - NEW.booked_at < INTERVAL '${safeHours} hours' THEN
           RAISE EXCEPTION 'BOOKING_WINDOW_CLOSED: Rides must be booked at least ${safeHours} hours before scheduled departure.';
         END IF;

         RETURN NEW;
       END;
       $$ LANGUAGE plpgsql`
    );

    if (ADMIN_EMAILS.length > 0) {
      await query(
        `UPDATE users SET is_admin = TRUE WHERE LOWER(email) = ANY($1::text[]) AND is_admin = FALSE`,
        [ADMIN_EMAILS]
      );
    }

    await query(
      `ALTER TABLE users
         ADD COLUMN IF NOT EXISTS verification_otp_hash VARCHAR(128),
         ADD COLUMN IF NOT EXISTS verification_last_sent_at TIMESTAMPTZ,
         ADD COLUMN IF NOT EXISTS campus_id_verified BOOLEAN NOT NULL DEFAULT FALSE,
         ADD COLUMN IF NOT EXISTS driver_verified BOOLEAN NOT NULL DEFAULT FALSE`
    );

    await query(
      `DO $$ BEGIN
         CREATE TYPE verification_status AS ENUM ('PENDING', 'VERIFIED', 'REJECTED');
       EXCEPTION WHEN duplicate_object THEN NULL; END $$`
    );

    await query(
      `CREATE TABLE IF NOT EXISTS verification_requests (
         id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
         user_id            UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
         verification_type  VARCHAR(20) NOT NULL CHECK (verification_type IN ('CAMPUS_ID', 'DRIVER_LICENSE')),
         document_number    VARCHAR(80) NOT NULL,
         document_image     TEXT,
         status             verification_status NOT NULL DEFAULT 'PENDING',
         reviewed_by        UUID REFERENCES users(id) ON DELETE SET NULL,
         reviewed_at        TIMESTAMPTZ,
         rejection_reason   TEXT,
         created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
         updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
       )`
    );

    await query(
      `ALTER TABLE trips
         ADD COLUMN IF NOT EXISTS schedule_updated_at TIMESTAMPTZ,
         ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
         ADD COLUMN IF NOT EXISTS trip_direction VARCHAR(20) NOT NULL DEFAULT 'TO_CAMPUS'`
    );

    await query(
      `ALTER TABLE bookings
         ADD COLUMN IF NOT EXISTS cancellation_reason TEXT,
         ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
         ADD COLUMN IF NOT EXISTS refunded_tickets INT,
         ADD COLUMN IF NOT EXISTS driver_compensation_tickets INT`
    );
  } catch (err) {
    console.warn('[CardiRide] Startup DB sync skipped:', (err as Error).message);
  }
}

validateProductionEnv();

const app = createApp();
const server = http.createServer(app);

const io = initTrackingSocket(server);

server.listen(env.port, () => {
  console.log(`[CardiRide] API & Socket.IO server running on port ${env.port} (${env.nodeEnv})`);
  console.log(`[CardiRide] Fixed Destination: Mapúa University Intramuros (14.5902, 120.9787)`);
  console.log(`[CardiRide] Advance Booking Window: ${MIN_ADVANCE_BOOKING_HOURS} hours`);
  void syncDatabaseRuntimeRules();
});

let shuttingDown = false;
function gracefulShutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[CardiRide] Received ${signal} — closing HTTP, Socket.IO, and PostgreSQL pool...`);

  const forceExitTimer = setTimeout(() => {
    console.error('[CardiRide] Forced exit after 10s shutdown timeout.');
    process.exit(1);
  }, 10_000);
  forceExitTimer.unref();

  io.close(() => {
    server.close(async () => {
      try {
        await pool.end();
      } catch (err) {
        console.error('[CardiRide] Error closing DB pool:', err);
      } finally {
        clearTimeout(forceExitTimer);
        process.exit(0);
      }
    });
  });
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
