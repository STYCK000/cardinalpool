import http from 'http';
import { createApp } from './app';
import { env } from './config/env';
import { query } from './config/db';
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
  } catch (err) {
    console.warn('[CardiRide] Startup DB sync skipped:', (err as Error).message);
  }
}

const app = createApp();
const server = http.createServer(app);

initTrackingSocket(server);

server.listen(env.port, () => {
  console.log(`[CardiRide] API & Socket.IO server running on http://localhost:${env.port}`);
  console.log(`[CardiRide] Fixed Destination: Mapúa University Intramuros (14.5902, 120.9787)`);
  console.log(`[CardiRide] Advance Booking Window: ${MIN_ADVANCE_BOOKING_HOURS} hours`);
  void syncDatabaseRuntimeRules();
});
