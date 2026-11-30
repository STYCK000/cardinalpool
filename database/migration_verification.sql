-- Migration: Email OTP verification + Campus ID / Driver Verification System

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS verification_otp_hash VARCHAR(128),
  ADD COLUMN IF NOT EXISTS verification_last_sent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS campus_id_verified BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS driver_verified BOOLEAN NOT NULL DEFAULT FALSE;

DO $$ BEGIN
  CREATE TYPE verification_status AS ENUM ('PENDING', 'VERIFIED', 'REJECTED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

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
