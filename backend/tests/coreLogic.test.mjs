import test from 'node:test';
import assert from 'node:assert/strict';

const MIN_ADVANCE_BOOKING_MS = 12 * 60 * 60 * 1000;
const MAPUA_INTRAMUROS = { lat: 14.5902, lng: 120.9787 };

const TICKET_TIERS = [
  { color: 'GREEN', label: 'Short Distance', minKm: 0, maxKm: 5, ticketCost: 10, payoutPhp: 50 },
  { color: 'BLUE', label: 'Medium Distance', minKm: 5, maxKm: 12, ticketCost: 20, payoutPhp: 100 },
  { color: 'GOLD', label: 'Long Distance', minKm: 12, maxKm: null, ticketCost: 35, payoutPhp: 175 },
];

function getTicketTierByDistance(distanceKm) {
  const d = Math.max(0, distanceKm);
  return TICKET_TIERS.find((t) => t.maxKm === null || d <= t.maxKm) ?? TICKET_TIERS[TICKET_TIERS.length - 1];
}

function validateMapuaEmail(email) {
  const normalized = String(email || '').trim().toLowerCase();
  const parts = normalized.split('@');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return { valid: false };
  if (parts[1] === 'mymail.mapua.edu.ph') return { valid: true, inferredRole: 'STUDENT' };
  if (parts[1] === 'mapua.edu.ph') return { valid: true, inferredRole: 'FACULTY' };
  return { valid: false };
}

function validateAdvanceBookingWindow(departureTime, now = new Date()) {
  const dep = new Date(departureTime);
  const msUntilDeparture = dep.getTime() - now.getTime();
  return {
    allowed: msUntilDeparture >= MIN_ADVANCE_BOOKING_MS,
    hoursUntilDeparture: msUntilDeparture / (1000 * 60 * 60),
  };
}

function haversineKm(a, b) {
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

test('Institutional Email Validation: allows Mapúa student & faculty domains only', () => {
  assert.deepEqual(validateMapuaEmail('jdelacruz@mymail.mapua.edu.ph'), {
    valid: true,
    inferredRole: 'STUDENT',
  });
  assert.deepEqual(validateMapuaEmail('engr.santos@mapua.edu.ph'), {
    valid: true,
    inferredRole: 'FACULTY',
  });
  assert.equal(validateMapuaEmail('student@gmail.com').valid, false);
  assert.equal(validateMapuaEmail('fake@mymail.mapua.edu.ph.evil.com').valid, false);
});

test('12-Hour Advance Booking Rule: rejects < 12h and accepts >= 12h', () => {
  const now = new Date('2026-11-26T08:00:00Z');
  const elevenHoursLater = new Date(now.getTime() + 11 * 60 * 60 * 1000);
  const twelveHoursLater = new Date(now.getTime() + 12 * 60 * 60 * 1000);
  const twentyFourHoursLater = new Date(now.getTime() + 24 * 60 * 60 * 1000);

  assert.equal(validateAdvanceBookingWindow(elevenHoursLater, now).allowed, false);
  assert.equal(validateAdvanceBookingWindow(twelveHoursLater, now).allowed, true);
  assert.equal(validateAdvanceBookingWindow(twentyFourHoursLater, now).allowed, true);
});

test('Distance & ETA Geometry: Welcome Rotonda to Mapúa Intramuros is ~3.9 km', () => {
  const welcomeRotonda = { lat: 14.6182, lng: 121.0002 };
  const km = haversineKm(welcomeRotonda, MAPUA_INTRAMUROS);
  assert.ok(km > 3.0 && km < 5.0, `Expected ~3.9km, got ${km.toFixed(2)}km`);
});

test('Distance-Based Color-Coded Ticket Tiers assign Green/Blue/Gold accurately', () => {
  assert.equal(getTicketTierByDistance(3.2).color, 'GREEN');
  assert.equal(getTicketTierByDistance(5.0).color, 'GREEN');
  assert.equal(getTicketTierByDistance(8.5).color, 'BLUE');
  assert.equal(getTicketTierByDistance(12.0).color, 'BLUE');
  assert.equal(getTicketTierByDistance(15.4).color, 'GOLD');
  assert.equal(getTicketTierByDistance(15.4).payoutPhp, 175);
});

test('Seat-Aware Auto-Pickup Count scales by seats and caps on short routes', () => {
  const computeTargetStopCount = (seats, routeKm) => {
    const seatTarget = Math.max(1, Math.min(Math.floor(seats || 1), 5));
    const distanceCap = Math.max(1, Math.floor(Math.max(1.5, routeKm) / 1.5));
    return Math.min(seatTarget, distanceCap);
  };
  assert.equal(computeTargetStopCount(3, 11.4), 3);
  assert.equal(computeTargetStopCount(2, 11.4), 2);
  assert.equal(computeTargetStopCount(7, 15.0), 5);
  assert.equal(computeTargetStopCount(4, 3.1), 2);
});

function evaluateCancellationPolicy({
  departureTime,
  bookedAt,
  scheduleUpdatedAt,
  ticketsEscrowed,
  tripStatus,
  bookingStatus,
  now,
}) {
  const hours = (new Date(departureTime).getTime() - now.getTime()) / (1000 * 60 * 60);
  if (tripStatus !== 'SCHEDULED' || bookingStatus !== 'CONFIRMED') {
    return { allowed: false, tier: 'LOCKED', refundPercent: 0, refundTickets: 0, driverCompensationTickets: 0 };
  }
  if (scheduleUpdatedAt && new Date(scheduleUpdatedAt).getTime() > new Date(bookedAt || 0).getTime()) {
    return {
      allowed: true,
      tier: 'DRIVER_MODIFIED_OPT_OUT',
      refundPercent: 100,
      refundTickets: ticketsEscrowed,
      driverCompensationTickets: 0,
    };
  }
  if (hours >= 6) {
    return { allowed: true, tier: 'FREE_6H', refundPercent: 100, refundTickets: ticketsEscrowed, driverCompensationTickets: 0 };
  }
  if (hours >= 2) {
    const r = Math.floor(ticketsEscrowed * 0.5);
    return { allowed: true, tier: 'MODERATE_50', refundPercent: 50, refundTickets: r, driverCompensationTickets: ticketsEscrowed - r };
  }
  if (hours >= 1) {
    const r = Math.floor(ticketsEscrowed * 0.25);
    return { allowed: true, tier: 'LATE_25', refundPercent: 25, refundTickets: r, driverCompensationTickets: ticketsEscrowed - r };
  }
  return { allowed: true, tier: 'LAST_MINUTE_0', refundPercent: 0, refundTickets: 0, driverCompensationTickets: ticketsEscrowed };
}

function evaluateTripEditWindow(departureTime, now) {
  const hours = (new Date(departureTime).getTime() - now.getTime()) / (1000 * 60 * 60);
  if (hours >= 8) return { phase: 'FULL_EDIT', maxShiftMinutes: Infinity };
  if (hours >= 2) return { phase: 'PROTECTED_ADJUSTMENTS', maxShiftMinutes: 60 };
  return { phase: 'PRE_DEPARTURE_LOCK', maxShiftMinutes: 0 };
}

test('Tiered Passenger Cancellation Policy: 6h+ 100%, 2-6h 50%, 1-2h 25%, <1h 0% + Free Opt-Out', () => {
  const now = new Date('2026-12-01T08:00:00Z');
  const h = (hrs) => new Date(now.getTime() + hrs * 60 * 60 * 1000);

  assert.deepEqual(
    evaluateCancellationPolicy({ departureTime: h(8), ticketsEscrowed: 12, tripStatus: 'SCHEDULED', bookingStatus: 'CONFIRMED', now }),
    { allowed: true, tier: 'FREE_6H', refundPercent: 100, refundTickets: 12, driverCompensationTickets: 0 }
  );
  assert.deepEqual(
    evaluateCancellationPolicy({ departureTime: h(4), ticketsEscrowed: 12, tripStatus: 'SCHEDULED', bookingStatus: 'CONFIRMED', now }),
    { allowed: true, tier: 'MODERATE_50', refundPercent: 50, refundTickets: 6, driverCompensationTickets: 6 }
  );
  assert.deepEqual(
    evaluateCancellationPolicy({ departureTime: h(1.5), ticketsEscrowed: 12, tripStatus: 'SCHEDULED', bookingStatus: 'CONFIRMED', now }),
    { allowed: true, tier: 'LATE_25', refundPercent: 25, refundTickets: 3, driverCompensationTickets: 9 }
  );
  assert.deepEqual(
    evaluateCancellationPolicy({ departureTime: h(0.5), ticketsEscrowed: 12, tripStatus: 'SCHEDULED', bookingStatus: 'CONFIRMED', now }),
    { allowed: true, tier: 'LAST_MINUTE_0', refundPercent: 0, refundTickets: 0, driverCompensationTickets: 12 }
  );
  assert.deepEqual(
    evaluateCancellationPolicy({
      departureTime: h(0.5),
      bookedAt: new Date('2026-12-01T05:00:00Z'),
      scheduleUpdatedAt: new Date('2026-12-01T07:00:00Z'),
      ticketsEscrowed: 12,
      tripStatus: 'SCHEDULED',
      bookingStatus: 'CONFIRMED',
      now,
    }),
    { allowed: true, tier: 'DRIVER_MODIFIED_OPT_OUT', refundPercent: 100, refundTickets: 12, driverCompensationTickets: 0 }
  );
  assert.equal(
    evaluateCancellationPolicy({ departureTime: h(8), ticketsEscrowed: 12, tripStatus: 'IN_PROGRESS', bookingStatus: 'CONFIRMED', now }).allowed,
    false
  );
});

test('3-Phase Driver Trip Edit Window: 8h+ Full Edit, 2-8h Protected (+/-60m), <2h Pre-Departure Lock', () => {
  const now = new Date('2026-12-01T08:00:00Z');
  const h = (hrs) => new Date(now.getTime() + hrs * 60 * 60 * 1000);

  assert.equal(evaluateTripEditWindow(h(10), now).phase, 'FULL_EDIT');
  assert.deepEqual(evaluateTripEditWindow(h(5), now), { phase: 'PROTECTED_ADJUSTMENTS', maxShiftMinutes: 60 });
  assert.deepEqual(evaluateTripEditWindow(h(1.2), now), { phase: 'PRE_DEPARTURE_LOCK', maxShiftMinutes: 0 });
});

test('Bidirectional Going Home (FROM_CAMPUS) leg distance matches TO_CAMPUS symmetry', () => {
  const smNorth = { lat: 14.6565, lng: 121.0305 };
  const toCampusKm = haversineKm(smNorth, MAPUA_INTRAMUROS);
  const fromCampusKm = haversineKm(MAPUA_INTRAMUROS, smNorth);
  assert.equal(Number(toCampusKm.toFixed(4)), Number(fromCampusKm.toFixed(4)));
  assert.equal(getTicketTierByDistance(fromCampusKm * 1.28).color, 'BLUE');
});

function validateTripStartWindow(departureTime, now = new Date(), earlyWindowMinutes = 20) {
  const dep = new Date(departureTime);
  const earlyWindowMs = earlyWindowMinutes * 60 * 1000;
  const msUntilDeparture = dep.getTime() - now.getTime();
  return {
    allowed: msUntilDeparture <= earlyWindowMs,
    msUntilUnlock: Math.max(0, msUntilDeparture - earlyWindowMs),
  };
}

test('Pre-Departure Start Window: blocks >20m early, unlocks at -20m and stays open after departure', () => {
  const now = new Date('2026-12-02T06:40:00Z');
  const min = (m) => new Date(now.getTime() + m * 60 * 1000);

  assert.equal(validateTripStartWindow(min(120), now).allowed, false);
  assert.equal(validateTripStartWindow(min(21), now).allowed, false);
  assert.equal(validateTripStartWindow(min(20), now).allowed, true);
  assert.equal(validateTripStartWindow(min(5), now).allowed, true);
  assert.equal(validateTripStartWindow(min(0), now).allowed, true);
  assert.equal(validateTripStartWindow(min(-15), now).allowed, true);
});

// Direct tests against compiled backend production modules (backend/dist)
import { isAdminUser } from '../dist/config/constants.js';
import { evaluateCancellationPolicy as realEvalCancel } from '../dist/services/bookingRules.js';
import {
  sanitizeSpeedKmh,
  validateDocumentImageDataUrl,
  isValidUuid,
  isValidLatLng,
  escapeHtml,
} from '../dist/utils/validation.js';

test('Admin Authorization: denies regular FACULTY, allows explicit is_admin & ADMIN_EMAILS only', () => {
  assert.equal(isAdminUser({ email: 'engr.santos@mapua.edu.ph', university_role: 'FACULTY', is_admin: false }), false);
  assert.equal(isAdminUser({ email: 'jdelacruz@mymail.mapua.edu.ph', university_role: 'STUDENT', is_admin: false }), false);
  assert.equal(isAdminUser({ email: 'brcdelacruz@mymail.mapua.edu.ph', university_role: 'STUDENT', is_admin: false }), true);
  assert.equal(isAdminUser({ email: 'staff@mapua.edu.ph', university_role: 'FACULTY', is_admin: true }), true);
});

test('Ghosting-Driver Grace Policy: grants 100% refund if unstarted trip is >30m past departure', () => {
  const now = new Date('2026-12-02T09:00:00Z');
  const fortyMinAgo = new Date(now.getTime() - 40 * 60 * 1000);
  const res = realEvalCancel({
    departureTime: fortyMinAgo,
    ticketsEscrowed: 20,
    tripStatus: 'SCHEDULED',
    bookingStatus: 'CONFIRMED',
    now,
  });
  assert.equal(res.allowed, true);
  assert.equal(res.tier, 'DRIVER_NO_SHOW_GRACE');
  assert.equal(res.refundPercent, 100);
  assert.equal(res.refundTickets, 20);
  assert.equal(res.driverCompensationTickets, 0);
});

test('Document Image & GPS Validation: rejects SVG/URLs/oversized uploads and mobile speed === -1', () => {
  assert.equal(validateDocumentImageDataUrl('data:image/jpeg;base64,/9j/4AAQSkZJRg==').valid, true);
  assert.equal(validateDocumentImageDataUrl('data:image/png;base64,iVBORw0KGgo=').valid, true);
  assert.equal(validateDocumentImageDataUrl('data:image/svg+xml;base64,PHN2Zz4=').valid, false);
  assert.equal(validateDocumentImageDataUrl('https://evil.example/tracker.png').valid, false);
  assert.equal(validateDocumentImageDataUrl('').valid, false);

  // iOS Safari / Android WebView often report -1 or NaN when speed unavailable
  assert.equal(sanitizeSpeedKmh(-1), null);
  assert.equal(sanitizeSpeedKmh(-3.6), null);
  assert.equal(sanitizeSpeedKmh(Number.NaN), null);
  assert.equal(sanitizeSpeedKmh(0), 0);
  assert.equal(sanitizeSpeedKmh(34.56), 34.6);

  assert.equal(isValidUuid('550e8400-e29b-41d4-a716-446655440000'), true);
  assert.equal(isValidUuid('not-a-uuid'), false);
  assert.equal(isValidLatLng(14.5902, 120.9787), true);
  assert.equal(isValidLatLng(999, 120), false);
  assert.equal(escapeHtml('<script>alert("x")</script>'), '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
});
