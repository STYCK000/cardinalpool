-- CardiRide Migration: Bidirectional "Going Home" (FROM_CAMPUS) Trips
ALTER TABLE trips
  ADD COLUMN IF NOT EXISTS trip_direction VARCHAR(20) NOT NULL DEFAULT 'TO_CAMPUS'
  CHECK (trip_direction IN ('TO_CAMPUS', 'FROM_CAMPUS'));
