-- ============================================================================
-- CardiRide — Seed Data for Local Development
-- Demo password for all seeded accounts: Cardinal2026!
-- (bcrypt hash of "Cardinal2026!" with 10 rounds)
-- ============================================================================

INSERT INTO users (
  id, email, password_hash, full_name, university_role, department,
  university_id_number, active_mode, can_drive, is_admin, email_verified,
  ticket_balance, vehicle_make, vehicle_model, vehicle_color,
  vehicle_plate_number, vehicle_seat_capacity
) VALUES
(
  '11111111-1111-1111-1111-111111111111',
  'engr.santos@mapua.edu.ph',
  '$2a$10$8K1p/a0dL1LXMIgoEDFrwOfMQ0G6F7gY8c6qS3gN2oT8n0p3Z5w2W',
  'Engr. Marco Santos',
  'FACULTY',
  'School of Civil, Environmental, and Geological Engineering (SCEGE)',
  'FAC-2019-0412',
  'DRIVER',
  TRUE,
  TRUE,
  TRUE,
  145,
  'Toyota',
  'Vios 1.3 XLE',
  'Silver Metallic',
  'NGA 4821',
  4
),
(
  '22222222-2222-2222-2222-222222222222',
  'jdelacruz@mymail.mapua.edu.ph',
  '$2a$10$8K1p/a0dL1LXMIgoEDFrwOfMQ0G6F7gY8c6qS3gN2oT8n0p3Z5w2W',
  'Juan Dela Cruz',
  'STUDENT',
  'School of Information Technology (SOIT)',
  '2023104821',
  'RIDER',
  FALSE,
  FALSE,
  TRUE,
  90,
  NULL, NULL, NULL, NULL, NULL
),
(
  '33333333-3333-3333-3333-333333333333',
  'mreyes@mymail.mapua.edu.ph',
  '$2a$10$8K1p/a0dL1LXMIgoEDFrwOfMQ0G6F7gY8c6qS3gN2oT8n0p3Z5w2W',
  'Mikaela Reyes',
  'STUDENT',
  'School of Electrical, Electronics, and Computer Engineering (EECE)',
  '2022108934',
  'DRIVER',
  TRUE,
  FALSE,
  TRUE,
  120,
  'Honda',
  'City RS',
  'Ignite Red',
  'NBC 7734',
  3
)
ON CONFLICT (email) DO NOTHING;

INSERT INTO ticket_transactions (user_id, tx_type, amount, balance_after, description)
VALUES
  ('11111111-1111-1111-1111-111111111111', 'WELCOME_BONUS', 100, 100, 'Welcome to CardiRide — Mapúa University starter ticket grant'),
  ('22222222-2222-2222-2222-222222222222', 'WELCOME_BONUS', 100, 100, 'Welcome to CardiRide — Mapúa University starter ticket grant'),
  ('33333333-3333-3333-3333-333333333333', 'WELCOME_BONUS', 100, 100, 'Welcome to CardiRide — Mapúa University starter ticket grant')
ON CONFLICT DO NOTHING;

INSERT INTO trips (
  id, driver_id, origin_name, origin_lat, origin_lng,
  departure_time, total_seats, available_seats, distance_km, ticket_color, ticket_cost, payout_php, status, notes
) VALUES
(
  'aaaa1111-1111-1111-1111-111111111111',
  '11111111-1111-1111-1111-111111111111',
  'SM North EDSA Sky Dome, Quezon City',
  14.6565,
  121.0305,
  NOW() + INTERVAL '36 hours',
  4,
  3,
  11.4,
  'BLUE',
  20,
  100,
  'SCHEDULED',
  'Taking Quezon Ave -> España Blvd -> Lerma -> Quezon Bridge -> Mapúa Intramuros. Please be at your stop 5 mins early.'
),
(
  'bbbb2222-2222-2222-2222-222222222222',
  '33333333-3333-3333-3333-333333333333',
  'Ayala Triangle Gardens, Makati',
  14.5570,
  121.0232,
  NOW() + INTERVAL '12 hours',
  3,
  3,
  7.8,
  'BLUE',
  20,
  100,
  'SCHEDULED',
  'Taking Gil Puyat -> Taft Ave -> Padre Burgos -> Intramuros. Booking window closed (<24h).'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO pickup_points (id, trip_id, label, address, lat, lng, sequence_order, estimated_offset_minutes)
VALUES
  ('c1111111-1111-1111-1111-111111111111', 'aaaa1111-1111-1111-1111-111111111111', 'MRT Quezon Ave Station', 'EDSA cor. Quezon Ave, Quezon City', 14.6426, 121.0386, 1, 10),
  ('c2222222-2222-2222-2222-222222222222', 'aaaa1111-1111-1111-1111-111111111111', 'Welcome Rotonda', 'Quezon Ave cor. España Blvd, Manila', 14.6182, 121.0002, 2, 24),
  ('c3333333-3333-3333-3333-333333333333', 'aaaa1111-1111-1111-1111-111111111111', 'UST España Gate 2', 'España Blvd, Sampaloc, Manila', 14.6095, 120.9896, 3, 32)
ON CONFLICT DO NOTHING;

INSERT INTO pickup_points (id, trip_id, label, address, lat, lng, sequence_order, estimated_offset_minutes)
VALUES
  ('d1111111-1111-1111-1111-111111111111', 'bbbb2222-2222-2222-2222-222222222222', 'LRT Gil Puyat Station', 'Taft Ave cor. Sen. Gil Puyat Ave, Pasay', 14.5542, 120.9972, 1, 12),
  ('d2222222-2222-2222-2222-222222222222', 'bbbb2222-2222-2222-2222-222222222222', 'DLSU / Vito Cruz', 'Taft Ave, Malate, Manila', 14.5648, 120.9932, 2, 18),
  ('d3333333-3333-3333-3333-333333333333', 'bbbb2222-2222-2222-2222-222222222222', 'UN Avenue LRT Station', 'Taft Ave cor. United Nations Ave, Ermita', 14.5825, 120.9846, 3, 27)
ON CONFLICT DO NOTHING;

INSERT INTO bookings (
  id, trip_id, rider_id, pickup_point_id, seats_booked, distance_km, ticket_color, tickets_escrowed, payout_php, completion_pin, status, booked_at
) VALUES (
  'e1111111-1111-1111-1111-111111111111',
  'aaaa1111-1111-1111-1111-111111111111',
  '22222222-2222-2222-2222-222222222222',
  'c2222222-2222-2222-2222-222222222222',
  1,
  4.9,
  'GREEN',
  10,
  50,
  '4829',
  'CONFIRMED',
  NOW()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO ticket_transactions (user_id, counterparty_id, trip_id, booking_id, tx_type, ticket_color, amount, balance_after, description)
VALUES (
  '22222222-2222-2222-2222-222222222222',
  '11111111-1111-1111-1111-111111111111',
  'aaaa1111-1111-1111-1111-111111111111',
  'e1111111-1111-1111-1111-111111111111',
  'BOOKING_ESCROW',
  'GREEN',
  -10,
  90,
  'Held 10 Green Tickets (Short Distance, 4.9 km) for ride from Welcome Rotonda to Mapúa Intramuros'
)
ON CONFLICT DO NOTHING;
