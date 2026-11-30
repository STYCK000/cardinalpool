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
