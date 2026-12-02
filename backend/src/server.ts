import fs from 'fs';
import path from 'path';
import http from 'http';
import { createApp } from './app';
import { env, validateProductionEnv } from './config/env';
import { pool, query, withTransaction } from './config/db';
import { ADMIN_EMAILS, MIN_ADVANCE_BOOKING_HOURS } from './config/constants';
import { applyTicketDelta } from './services/ticketService';
import { initTrackingSocket } from './sockets/trackingSocket';

function resolveSchemaSqlPath(): string | null {
  const candidates = [
    path.resolve(__dirname, '../../database/schema.sql'),
    path.resolve(__dirname, '../../../database/schema.sql'),
    path.resolve(process.cwd(), 'database/schema.sql'),
    path.resolve(process.cwd(), '../database/schema.sql'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

/**
 * Ensures a fresh PostgreSQL database initializes cleanly and existing databases receive
 * all required columns, constraints, indexes, and triggers BEFORE accepting traffic.
 */
async function ensureDatabaseSchema(): Promise<void> {
  const safeHours = Math.max(1, Math.floor(MIN_ADVANCE_BOOKING_HOURS));

  // 1. If fresh database (users table doesn't exist yet), apply consolidated database/schema.sql
  const regRes = await query<{ tbl: string | null }>(`SELECT to_regclass('public.users') AS tbl`);
  if (!regRes.rows[0]?.tbl) {
    const schemaPath = resolveSchemaSqlPath();
    if (!schemaPath) {
      throw new Error('Fresh database detected, but database/schema.sql could not be found.');
    }
    const sql = fs.readFileSync(schemaPath, 'utf8');
    console.log(`[CardiRide] Initializing fresh PostgreSQL schema from ${schemaPath}...`);
    await query(sql);
  }

  // 2. Idempotent runtime migrations for already-provisioned databases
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

  await query(
    `ALTER TABLE users
       ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 0,
       ADD COLUMN IF NOT EXISTS verification_otp_hash VARCHAR(128),
       ADD COLUMN IF NOT EXISTS email_verification_attempts INTEGER NOT NULL DEFAULT 0,
       ADD COLUMN IF NOT EXISTS verification_last_sent_at TIMESTAMPTZ,
       ADD COLUMN IF NOT EXISTS password_reset_otp_hash VARCHAR(128),
       ADD COLUMN IF NOT EXISTS password_reset_expires_at TIMESTAMPTZ,
       ADD COLUMN IF NOT EXISTS password_reset_attempts INTEGER NOT NULL DEFAULT 0,
       ADD COLUMN IF NOT EXISTS campus_id_verified BOOLEAN NOT NULL DEFAULT FALSE,
       ADD COLUMN IF NOT EXISTS driver_verified BOOLEAN NOT NULL DEFAULT FALSE`
  );

  await query(
    `ALTER TABLE trips
       ADD COLUMN IF NOT EXISTS schedule_updated_at TIMESTAMPTZ,
       ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
       ADD COLUMN IF NOT EXISTS trip_direction VARCHAR(20) NOT NULL DEFAULT 'TO_CAMPUS'`
  );

  // Drop legacy TO_CAMPUS-only CHECK constraints on trips if they still exist from older schema versions
  await query(
    `DO $$
     DECLARE r RECORD;
     BEGIN
       FOR r IN
         SELECT conname
         FROM pg_constraint
         WHERE conrelid = 'trips'::regclass
           AND contype = 'c'
           AND (
             pg_get_constraintdef(oid) LIKE '%destination_name =%'
             OR pg_get_constraintdef(oid) LIKE '%destination_lat =%'
             OR pg_get_constraintdef(oid) LIKE '%destination_lng =%'
           )
       LOOP
         EXECUTE format('ALTER TABLE trips DROP CONSTRAINT IF EXISTS %I', r.conname);
       END LOOP;
     END $$`
  );

  await query(
    `DO $$ BEGIN
       ALTER TABLE trips ADD CONSTRAINT chk_trips_direction
         CHECK (trip_direction IN ('TO_CAMPUS', 'FROM_CAMPUS'));
     EXCEPTION WHEN duplicate_object THEN NULL; END $$`
  );

  await query(
    `DO $$ BEGIN
       ALTER TABLE trips ADD CONSTRAINT chk_trips_campus_endpoint CHECK (
         (trip_direction = 'TO_CAMPUS' AND ABS(destination_lat - 14.5902) < 0.001 AND ABS(destination_lng - 120.9787) < 0.001)
         OR
         (trip_direction = 'FROM_CAMPUS' AND ABS(origin_lat - 14.5902) < 0.001 AND ABS(origin_lng - 120.9787) < 0.001)
       );
     EXCEPTION WHEN duplicate_object THEN NULL; END $$`
  );

  // Soft-archivable pickup stops + partial active sequence index (prevents 409/500 on edit)
  await query(
    `ALTER TABLE pickup_points
       ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE`
  );
  await query(
    `ALTER TABLE pickup_points DROP CONSTRAINT IF EXISTS pickup_points_trip_id_sequence_order_key`
  );
  await query(
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_pickup_points_active_order
     ON pickup_points (trip_id, sequence_order)
     WHERE is_active = TRUE`
  );

  await query(
    `ALTER TABLE bookings
       ADD COLUMN IF NOT EXISTS cancellation_reason TEXT,
       ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
       ADD COLUMN IF NOT EXISTS refunded_tickets INTEGER,
       ADD COLUMN IF NOT EXISTS driver_compensation_tickets INTEGER,
       ADD COLUMN IF NOT EXISTS pin_attempts INTEGER NOT NULL DEFAULT 0`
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
    `CREATE TABLE IF NOT EXISTS support_reports (
       id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
       user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
       trip_id      UUID REFERENCES trips(id) ON DELETE SET NULL,
       category     VARCHAR(30) NOT NULL CHECK (
         category IN ('SAFETY', 'LOST_ITEM', 'TICKET_ISSUE', 'DRIVER_CONCERN', 'ACCOUNT_ERASURE', 'TECHNICAL', 'OTHER')
       ),
       details      TEXT NOT NULL,
       status       VARCHAR(20) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'IN_REVIEW', 'RESOLVED')),
       admin_notes  TEXT,
       resolved_by  UUID REFERENCES users(id) ON DELETE SET NULL,
       resolved_at  TIMESTAMPTZ,
       created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
       updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
     )`
  );

  // Hot-path performance & uniqueness indexes
  await query(`CREATE INDEX IF NOT EXISTS idx_bookings_pickup_point ON bookings (pickup_point_id)`);
  await query(`CREATE INDEX IF NOT EXISTS idx_bookings_trip_status ON bookings (trip_id, status)`);
  await query(`CREATE INDEX IF NOT EXISTS idx_bookings_rider_status ON bookings (rider_id, status)`);
  await query(`CREATE INDEX IF NOT EXISTS idx_trips_driver_status ON trips (driver_id, status)`);
  await query(
    `CREATE INDEX IF NOT EXISTS idx_ticket_tx_booking ON ticket_transactions (booking_id) WHERE booking_id IS NOT NULL`
  );
  await query(
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_pending_verification
     ON verification_requests (user_id, verification_type)
     WHERE status = 'PENDING'`
  );
  await query(`CREATE INDEX IF NOT EXISTS idx_support_reports_user ON support_reports (user_id, created_at DESC)`);
  await query(`CREATE INDEX IF NOT EXISTS idx_support_reports_status ON support_reports (status, created_at DESC)`);

  if (ADMIN_EMAILS.length > 0) {
    await query(
      `UPDATE users SET is_admin = TRUE WHERE LOWER(email) = ANY($1::text[]) AND is_admin = FALSE`,
      [ADMIN_EMAILS]
    );
  }
}

/**
 * Periodically cancels abandoned SCHEDULED trips (> 90 minutes past departure and never started)
 * and automatically refunds 100% of escrowed tickets back to riders.
 */
async function sweepAbandonedTrips(): Promise<void> {
  try {
    const staleRes = await query<{ id: string; driver_id: string; origin_name: string }>(
      `SELECT id, driver_id, origin_name
       FROM trips
       WHERE status = 'SCHEDULED'
         AND departure_time < NOW() - INTERVAL '90 minutes'
       LIMIT 25`
    );

    for (const stale of staleRes.rows) {
      await withTransaction(async (client) => {
        const locked = await client.query(
          `SELECT id FROM trips WHERE id = $1 AND status = 'SCHEDULED' FOR UPDATE SKIP LOCKED`,
          [stale.id]
        );
        if (locked.rowCount === 0) return;

        const bookingsRes = await client.query<{
          id: string;
          rider_id: string;
          tickets_escrowed: number;
          ticket_color: 'GREEN' | 'BLUE' | 'GOLD';
        }>(
          `SELECT id, rider_id, tickets_escrowed, ticket_color
           FROM bookings
           WHERE trip_id = $1 AND status IN ('CONFIRMED', 'BOARDED')
           FOR UPDATE`,
          [stale.id]
        );

        for (const b of bookingsRes.rows) {
          await client.query(
            `UPDATE bookings
             SET status = 'REFUNDED',
                 cancellation_reason = 'Trip expired without departing (automatic 100% refund)',
                 cancelled_at = NOW(),
                 refunded_tickets = $2,
                 driver_compensation_tickets = 0
             WHERE id = $1`,
            [b.id, b.tickets_escrowed]
          );
          await applyTicketDelta(client, {
            userId: b.rider_id,
            counterpartyId: stale.driver_id,
            tripId: stale.id,
            bookingId: b.id,
            txType: 'BOOKING_REFUND',
            ticketColor: b.ticket_color,
            delta: b.tickets_escrowed,
            description: `Automatic 100% refund — trip from ${stale.origin_name} expired without starting`,
          });
        }

        await client.query(`UPDATE trips SET status = 'CANCELLED' WHERE id = $1`, [stale.id]);
      });
    }
  } catch (err) {
    console.warn('[CardiRide] Abandoned trip sweep warning:', (err as Error).message);
  }
}

process.on('unhandledRejection', (reason) => {
  console.error('[CardiRide] Unhandled promise rejection:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('[CardiRide] Uncaught exception:', err);
  process.exit(1);
});

validateProductionEnv();

const app = createApp();
const server = http.createServer(app);
const io = initTrackingSocket(server);

let sweepInterval: NodeJS.Timeout | null = null;

async function bootstrap() {
  try {
    await ensureDatabaseSchema();
    console.log('[CardiRide] PostgreSQL schema & runtime rules verified.');
  } catch (err) {
    if (env.isProduction) {
      console.error('[CardiRide] FATAL: Database initialization failed in production:', err);
      process.exit(1);
    }
    console.warn('[CardiRide] Database unavailable at startup (dev mode):', (err as Error).message);
  }

  server.listen(env.port, () => {
    console.log(`[CardiRide] API & Socket.IO server running on port ${env.port} (${env.nodeEnv})`);
    console.log(`[CardiRide] Fixed Destination: Mapúa University Intramuros (14.5902, 120.9787)`);
    console.log(`[CardiRide] Advance Booking Window: ${MIN_ADVANCE_BOOKING_HOURS} hours`);
  });

  // Run first sweep 30s after boot, then every 15 minutes
  setTimeout(() => void sweepAbandonedTrips(), 30_000).unref();
  sweepInterval = setInterval(() => void sweepAbandonedTrips(), 15 * 60 * 1000);
  sweepInterval.unref();
}

void bootstrap();

let shuttingDown = false;
function gracefulShutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[CardiRide] Received ${signal} — closing HTTP, Socket.IO, and PostgreSQL pool...`);

  if (sweepInterval) clearInterval(sweepInterval);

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
    // Close idle keep-alive sockets immediately (Node 20+)
    if (typeof (server as any).closeIdleConnections === 'function') {
      (server as any).closeIdleConnections();
    }
  });
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
