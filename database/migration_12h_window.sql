-- Migration: Reduce advance booking window from 24 hours to 12 hours
-- and grant admin privileges to brcdelacruz@mymail.mapua.edu.ph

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

UPDATE users
SET is_admin = TRUE
WHERE LOWER(email) = 'brcdelacruz@mymail.mapua.edu.ph';
