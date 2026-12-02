-- ============================================================================
-- CardiRide — Mapúa University Intramuros Carpooling Database Schema
-- PostgreSQL 15+
-- Distance-Based Color-Coded Ticket Economy & Driver Cash Payout Workflow
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Custom ENUM types
DO $$ BEGIN
  CREATE TYPE university_role AS ENUM ('STUDENT', 'FACULTY');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE user_mode AS ENUM ('RIDER', 'DRIVER');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE trip_status AS ENUM ('SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE booking_status AS ENUM ('CONFIRMED', 'BOARDED', 'COMPLETED', 'CANCELLED', 'REFUNDED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE ticket_color AS ENUM ('GREEN', 'BLUE', 'GOLD');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE payout_request_status AS ENUM ('PENDING', 'VERIFIED', 'DISPENSED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE ticket_tx_type AS ENUM (
    'WELCOME_BONUS',
    'BOOKING_ESCROW',
    'TRIP_PAYOUT',
    'BOOKING_REFUND',
    'ADMIN_ADJUSTMENT',
    'PAYOUT_DISPENSED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE verification_status AS ENUM ('PENDING', 'VERIFIED', 'REJECTED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ============================================================================
-- 1. USERS TABLE
-- Strictly enforces Mapúa University institutional email domains:
--   - Students: @mymail.mapua.edu.ph
--   - Faculty / Employees: @mapua.edu.ph
-- ============================================================================
CREATE TABLE IF NOT EXISTS users (
  id                            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email                         VARCHAR(255) NOT NULL UNIQUE,
  password_hash                 TEXT NOT NULL,
  full_name                     VARCHAR(150) NOT NULL,
  university_role               university_role NOT NULL,
  department                    VARCHAR(150) NOT NULL,
  university_id_number          VARCHAR(40) NOT NULL UNIQUE,
  active_mode                   user_mode NOT NULL DEFAULT 'RIDER',
  can_drive                     BOOLEAN NOT NULL DEFAULT FALSE,
  is_admin                      BOOLEAN NOT NULL DEFAULT FALSE,
  token_version                 INTEGER NOT NULL DEFAULT 0,

  -- Institutional email verification
  email_verified                BOOLEAN NOT NULL DEFAULT FALSE,
  verification_token            VARCHAR(128),
  verification_token_expires_at TIMESTAMPTZ,
  verification_otp_hash         VARCHAR(128),
  email_verification_attempts   INTEGER NOT NULL DEFAULT 0,
  verification_last_sent_at     TIMESTAMPTZ,

  -- Password reset OTP state
  password_reset_otp_hash       VARCHAR(128),
  password_reset_expires_at     TIMESTAMPTZ,
  password_reset_attempts       INTEGER NOT NULL DEFAULT 0,

  -- Campus ID & Driver verification badges
  campus_id_verified            BOOLEAN NOT NULL DEFAULT FALSE,
  driver_verified               BOOLEAN NOT NULL DEFAULT FALSE,

  -- Ticket-based economy (non-negative balance enforced at DB level)
  ticket_balance                INTEGER NOT NULL DEFAULT 100 CHECK (ticket_balance >= 0),

  -- Driver vehicle details (required when can_drive = TRUE)
  vehicle_make                  VARCHAR(80),
  vehicle_model                 VARCHAR(80),
  vehicle_color                 VARCHAR(40),
  vehicle_plate_number          VARCHAR(20),
  vehicle_seat_capacity         INTEGER CHECK (vehicle_seat_capacity IS NULL OR (vehicle_seat_capacity BETWEEN 1 AND 8)),

  created_at                    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                    TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT chk_mapua_institutional_email CHECK (
    LOWER(email) ~ '^[a-z0-9._%+-]+@(mymail\.)?mapua\.edu\.ph$'
  ),
  CONSTRAINT chk_driver_vehicle_complete CHECK (
    can_drive = FALSE OR (
      vehicle_make IS NOT NULL AND
      vehicle_model IS NOT NULL AND
      vehicle_color IS NOT NULL AND
      vehicle_plate_number IS NOT NULL AND
      vehicle_seat_capacity IS NOT NULL
    )
  )
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users (LOWER(email));
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_university_id_norm ON users (UPPER(TRIM(university_id_number)));
CREATE INDEX IF NOT EXISTS idx_users_verification_token ON users (verification_token) WHERE verification_token IS NOT NULL;

-- ============================================================================
-- 2. TRIPS TABLE
-- Bidirectional Mapúa University Intramuros carpools:
--   - TO_CAMPUS:   Destination is fixed at Mapúa Intramuros (14.5902, 120.9787)
--   - FROM_CAMPUS: Origin is fixed at Mapúa Intramuros (14.5902, 120.9787)
-- ============================================================================
CREATE TABLE IF NOT EXISTS trips (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  driver_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  trip_direction      VARCHAR(20) NOT NULL DEFAULT 'TO_CAMPUS'
                      CHECK (trip_direction IN ('TO_CAMPUS', 'FROM_CAMPUS')),
  origin_name         VARCHAR(200) NOT NULL,
  origin_lat          DOUBLE PRECISION NOT NULL CHECK (origin_lat BETWEEN -90 AND 90),
  origin_lng          DOUBLE PRECISION NOT NULL CHECK (origin_lng BETWEEN -180 AND 180),

  destination_name    VARCHAR(200) NOT NULL DEFAULT 'Mapúa University - Intramuros (658 Muralla St, Intramuros, Manila)',
  destination_lat     DOUBLE PRECISION NOT NULL DEFAULT 14.5902 CHECK (destination_lat BETWEEN -90 AND 90),
  destination_lng     DOUBLE PRECISION NOT NULL DEFAULT 120.9787 CHECK (destination_lng BETWEEN -180 AND 180),

  departure_time      TIMESTAMPTZ NOT NULL,
  schedule_updated_at TIMESTAMPTZ,
  total_seats         INTEGER NOT NULL CHECK (total_seats BETWEEN 1 AND 8),
  available_seats     INTEGER NOT NULL CHECK (available_seats >= 0 AND available_seats <= total_seats),
  distance_km         DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (distance_km >= 0),
  ticket_color        ticket_color NOT NULL DEFAULT 'GREEN',
  ticket_cost         INTEGER NOT NULL CHECK (ticket_cost > 0),
  payout_php          INTEGER NOT NULL DEFAULT 50 CHECK (payout_php > 0),
  status              trip_status NOT NULL DEFAULT 'SCHEDULED',
  route_geojson       JSONB,
  notes               TEXT,

  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT chk_trips_campus_endpoint CHECK (
    (trip_direction = 'TO_CAMPUS' AND ABS(destination_lat - 14.5902) < 0.001 AND ABS(destination_lng - 120.9787) < 0.001)
    OR
    (trip_direction = 'FROM_CAMPUS' AND ABS(origin_lat - 14.5902) < 0.001 AND ABS(origin_lng - 120.9787) < 0.001)
  )
);

CREATE INDEX IF NOT EXISTS idx_trips_status_departure ON trips (status, departure_time);
CREATE INDEX IF NOT EXISTS idx_trips_driver_id ON trips (driver_id);
CREATE INDEX IF NOT EXISTS idx_trips_driver_status ON trips (driver_id, status);

-- ============================================================================
-- 3. PICKUP POINTS TABLE
-- Custom along-the-way pick-up / drop-off stops defined by the driver
-- ============================================================================
CREATE TABLE IF NOT EXISTS pickup_points (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id                   UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  label                     VARCHAR(150) NOT NULL,
  address                   VARCHAR(255) NOT NULL,
  lat                       DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng                       DOUBLE PRECISION NOT NULL CHECK (lng BETWEEN -180 AND 180),
  sequence_order            INTEGER NOT NULL CHECK (sequence_order >= 1),
  estimated_offset_minutes  INTEGER NOT NULL DEFAULT 0 CHECK (estimated_offset_minutes >= 0),
  is_active                 BOOLEAN NOT NULL DEFAULT TRUE,
  created_at                TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_pickup_points_active_order
  ON pickup_points (trip_id, sequence_order)
  WHERE is_active = TRUE;
CREATE INDEX IF NOT EXISTS idx_pickup_points_trip_id ON pickup_points (trip_id, sequence_order);

-- ============================================================================
-- 4. PAYOUT REQUESTS TABLE (Driver Ticket Turn-In & Admin Cash Dispensing)
-- ============================================================================
CREATE TABLE IF NOT EXISTS payout_requests (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  driver_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  green_count         INTEGER NOT NULL DEFAULT 0 CHECK (green_count >= 0),
  blue_count          INTEGER NOT NULL DEFAULT 0 CHECK (blue_count >= 0),
  gold_count          INTEGER NOT NULL DEFAULT 0 CHECK (gold_count >= 0),
  total_ticket_cards  INTEGER NOT NULL CHECK (total_ticket_cards > 0),
  total_tickets       INTEGER NOT NULL CHECK (total_tickets > 0),
  total_cash_php      INTEGER NOT NULL CHECK (total_cash_php > 0),
  status              payout_request_status NOT NULL DEFAULT 'PENDING',
  verified_by         UUID REFERENCES users(id) ON DELETE SET NULL,
  dispensed_by        UUID REFERENCES users(id) ON DELETE SET NULL,
  verified_at         TIMESTAMPTZ,
  dispensed_at        TIMESTAMPTZ,
  notes               TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payout_requests_driver ON payout_requests (driver_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payout_requests_status ON payout_requests (status, created_at ASC);

-- ============================================================================
-- 5. BOOKINGS TABLE
-- Links a verified Mapúa rider to a trip and their chosen pick-up point.
-- Tickets are held in escrow upon booking and released to the driver on completion.
-- ============================================================================
CREATE TABLE IF NOT EXISTS bookings (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id                     UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  rider_id                    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  pickup_point_id             UUID NOT NULL REFERENCES pickup_points(id) ON DELETE RESTRICT,
  seats_booked                INTEGER NOT NULL DEFAULT 1 CHECK (seats_booked >= 1),
  distance_km                 DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (distance_km >= 0),
  ticket_color                ticket_color NOT NULL DEFAULT 'GREEN',
  tickets_escrowed            INTEGER NOT NULL CHECK (tickets_escrowed > 0),
  payout_php                  INTEGER NOT NULL DEFAULT 50 CHECK (payout_php > 0),
  completion_pin              VARCHAR(4),
  pin_attempts                INTEGER NOT NULL DEFAULT 0,
  rider_confirmed             BOOLEAN NOT NULL DEFAULT FALSE,
  driver_redeemed             BOOLEAN NOT NULL DEFAULT FALSE,
  payout_request_id           UUID REFERENCES payout_requests(id) ON DELETE SET NULL,
  status                      booking_status NOT NULL DEFAULT 'CONFIRMED',
  cancellation_reason         TEXT,
  cancelled_at                TIMESTAMPTZ,
  refunded_tickets            INTEGER,
  driver_compensation_tickets INTEGER,
  booked_at                   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Prevent duplicate active bookings by the same rider on the same trip
CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_rider_booking
  ON bookings (trip_id, rider_id)
  WHERE status IN ('CONFIRMED', 'BOARDED');

CREATE INDEX IF NOT EXISTS idx_bookings_rider_id ON bookings (rider_id);
CREATE INDEX IF NOT EXISTS idx_bookings_trip_id ON bookings (trip_id);
CREATE INDEX IF NOT EXISTS idx_bookings_pickup_point ON bookings (pickup_point_id);
CREATE INDEX IF NOT EXISTS idx_bookings_trip_status ON bookings (trip_id, status);
CREATE INDEX IF NOT EXISTS idx_bookings_rider_status ON bookings (rider_id, status);
CREATE INDEX IF NOT EXISTS idx_bookings_payout_request ON bookings (payout_request_id) WHERE payout_request_id IS NOT NULL;

-- ============================================================================
-- 6. TICKET TRANSACTIONS TABLE (Immutable Ledger)
-- ============================================================================
CREATE TABLE IF NOT EXISTS ticket_transactions (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  counterparty_id   UUID REFERENCES users(id) ON DELETE SET NULL,
  trip_id           UUID REFERENCES trips(id) ON DELETE SET NULL,
  booking_id        UUID REFERENCES bookings(id) ON DELETE SET NULL,
  tx_type           ticket_tx_type NOT NULL,
  ticket_color      ticket_color,
  amount            INTEGER NOT NULL CHECK (amount <> 0),
  balance_after     INTEGER NOT NULL CHECK (balance_after >= 0),
  description       TEXT NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ticket_tx_user_created ON ticket_transactions (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ticket_tx_trip_id ON ticket_transactions (trip_id);
CREATE INDEX IF NOT EXISTS idx_ticket_tx_booking ON ticket_transactions (booking_id) WHERE booking_id IS NOT NULL;

-- ============================================================================
-- 7. LIVE LOCATIONS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS live_locations (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id     UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role        user_mode NOT NULL,
  lat         DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng         DOUBLE PRECISION NOT NULL CHECK (lng BETWEEN -180 AND 180),
  heading     DOUBLE PRECISION,
  speed_kmh   DOUBLE PRECISION CHECK (speed_kmh IS NULL OR speed_kmh >= 0),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  UNIQUE (trip_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_live_locations_trip_id ON live_locations (trip_id);

-- ============================================================================
-- 8. TRIP CHAT MESSAGES TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS trip_messages (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id     UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  sender_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sender_role user_mode NOT NULL,
  message     TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_trip_messages_trip_created ON trip_messages (trip_id, created_at ASC);

-- ============================================================================
-- 9. TWO-WAY RIDER & DRIVER RATING SYSTEM
-- ============================================================================
CREATE TABLE IF NOT EXISTS trip_ratings (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id     UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  booking_id  UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  rater_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ratee_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rater_role  user_mode NOT NULL,
  stars       INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5),
  comment     TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  UNIQUE (booking_id, rater_id),
  CONSTRAINT chk_no_self_rating CHECK (rater_id <> ratee_id)
);

CREATE INDEX IF NOT EXISTS idx_trip_ratings_ratee ON trip_ratings (ratee_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_trip_ratings_trip ON trip_ratings (trip_id);

-- ============================================================================
-- 9B. CAMPUS ID & DRIVER DOCUMENT VERIFICATION REQUESTS
-- ============================================================================
CREATE TABLE IF NOT EXISTS verification_requests (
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
);

CREATE INDEX IF NOT EXISTS idx_verification_requests_user ON verification_requests (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_verification_requests_status ON verification_requests (status, created_at ASC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_pending_verification
  ON verification_requests (user_id, verification_type)
  WHERE status = 'PENDING';

-- ============================================================================
-- 9C. SUPPORT, SAFETY & DATA ERASURE REPORTS
-- ============================================================================
CREATE TABLE IF NOT EXISTS support_reports (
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
);

CREATE INDEX IF NOT EXISTS idx_support_reports_user ON support_reports (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_reports_status ON support_reports (status, created_at DESC);

-- ============================================================================
-- 10. DB-LEVEL GUARDRAIL TRIGGER FOR 12-HOUR ADVANCE BOOKING RULE
-- ============================================================================
CREATE OR REPLACE FUNCTION enforce_24h_advance_booking()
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

  IF v_departure_time - NEW.booked_at < INTERVAL '12 hours' THEN
    RAISE EXCEPTION 'BOOKING_WINDOW_CLOSED: Rides must be booked at least 12 hours before scheduled departure.';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_enforce_24h_advance_booking ON bookings;
CREATE TRIGGER trg_enforce_24h_advance_booking
  BEFORE INSERT ON bookings
  FOR EACH ROW
  EXECUTE FUNCTION enforce_24h_advance_booking();

-- Updated-at auto-maintenance trigger
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_users_updated_at ON users;
CREATE TRIGGER trg_users_updated_at BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_trips_updated_at ON trips;
CREATE TRIGGER trg_trips_updated_at BEFORE UPDATE ON trips FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_bookings_updated_at ON bookings;
CREATE TRIGGER trg_bookings_updated_at BEFORE UPDATE ON bookings FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_payout_requests_updated_at ON payout_requests;
CREATE TRIGGER trg_payout_requests_updated_at BEFORE UPDATE ON payout_requests FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_verification_requests_updated_at ON verification_requests;
CREATE TRIGGER trg_verification_requests_updated_at BEFORE UPDATE ON verification_requests FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_support_reports_updated_at ON support_reports;
CREATE TRIGGER trg_support_reports_updated_at BEFORE UPDATE ON support_reports FOR EACH ROW EXECUTE FUNCTION set_updated_at();
