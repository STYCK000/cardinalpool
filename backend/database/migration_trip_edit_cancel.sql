-- CardiRide Migration: Fair Driver Trip Editing & Tiered Passenger Cancellation
ALTER TABLE trips
  ADD COLUMN IF NOT EXISTS schedule_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS cancellation_reason TEXT,
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS refunded_tickets INT,
  ADD COLUMN IF NOT EXISTS driver_compensation_tickets INT;
