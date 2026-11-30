-- ============================================================================
-- CardiRide Safe In-Place Migration: Tokens -> Distance-Based Color-Coded Tickets
-- Safe to run on an existing PostgreSQL database without wiping data.
-- ============================================================================

DO $$ BEGIN
  CREATE TYPE ticket_color AS ENUM ('GREEN', 'BLUE', 'GOLD');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE payout_request_status AS ENUM ('PENDING', 'VERIFIED', 'DISPENSED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'token_tx_type')
     AND NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ticket_tx_type') THEN
    ALTER TYPE token_tx_type RENAME TO ticket_tx_type;
  END IF;
END $$;

ALTER TYPE ticket_tx_type ADD VALUE IF NOT EXISTS 'PAYOUT_DISPENSED';

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='users' AND column_name='token_balance') THEN
    ALTER TABLE users RENAME COLUMN token_balance TO ticket_balance;
  END IF;
END $$;
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_admin BOOLEAN NOT NULL DEFAULT FALSE;
UPDATE users SET is_admin = TRUE WHERE university_role = 'FACULTY';

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='trips' AND column_name='token_cost') THEN
    ALTER TABLE trips RENAME COLUMN token_cost TO ticket_cost;
  END IF;
END $$;
ALTER TABLE trips ADD COLUMN IF NOT EXISTS distance_km DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE trips ADD COLUMN IF NOT EXISTS ticket_color ticket_color NOT NULL DEFAULT 'GREEN';
ALTER TABLE trips ADD COLUMN IF NOT EXISTS payout_php INTEGER NOT NULL DEFAULT 50;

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

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='bookings' AND column_name='tokens_escrowed') THEN
    ALTER TABLE bookings RENAME COLUMN tokens_escrowed TO tickets_escrowed;
  END IF;
END $$;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS distance_km DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS ticket_color ticket_color NOT NULL DEFAULT 'GREEN';
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS payout_php INTEGER NOT NULL DEFAULT 50;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS completion_pin VARCHAR(4);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS rider_confirmed BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS driver_redeemed BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS payout_request_id UUID REFERENCES payout_requests(id) ON DELETE SET NULL;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name='token_transactions')
     AND NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name='ticket_transactions') THEN
    ALTER TABLE token_transactions RENAME TO ticket_transactions;
  END IF;
END $$;
ALTER TABLE ticket_transactions ADD COLUMN IF NOT EXISTS ticket_color ticket_color;
