import {
  MIN_ADVANCE_BOOKING_HOURS,
  MIN_ADVANCE_BOOKING_MS,
  TRIP_START_EARLY_WINDOW_MINUTES,
  TRIP_START_EARLY_WINDOW_MS,
} from '../config/constants';

export interface AdvanceBookingCheck {
  allowed: boolean;
  msUntilDeparture: number;
  hoursUntilDeparture: number;
  requiredHours: number;
  reason?: string;
}

/**
 * Enforces the mandatory advance booking rule (default 12 hours).
 * Any booking attempt strictly less than MIN_ADVANCE_BOOKING_HOURS before scheduled departure is rejected.
 */
export function validateAdvanceBookingWindow(
  departureTime: Date | string,
  now: Date = new Date()
): AdvanceBookingCheck {
  const dep = departureTime instanceof Date ? departureTime : new Date(departureTime);
  if (Number.isNaN(dep.getTime())) {
    return {
      allowed: false,
      msUntilDeparture: 0,
      hoursUntilDeparture: 0,
      requiredHours: MIN_ADVANCE_BOOKING_HOURS,
      reason: 'Invalid scheduled departure time.',
    };
  }

  const msUntilDeparture = dep.getTime() - now.getTime();
  const hoursUntilDeparture = msUntilDeparture / (1000 * 60 * 60);

  if (msUntilDeparture < MIN_ADVANCE_BOOKING_MS) {
    const remainingText =
      msUntilDeparture <= 0
        ? 'This trip has already departed.'
        : `Only ${hoursUntilDeparture.toFixed(1)} hours remain before departure; bookings must be made at least ${MIN_ADVANCE_BOOKING_HOURS} hours in advance.`;

    return {
      allowed: false,
      msUntilDeparture,
      hoursUntilDeparture,
      requiredHours: MIN_ADVANCE_BOOKING_HOURS,
      reason: remainingText,
    };
  }

  return {
    allowed: true,
    msUntilDeparture,
    hoursUntilDeparture,
    requiredHours: MIN_ADVANCE_BOOKING_HOURS,
  };
}

export type CancellationTier =
  | 'DRIVER_MODIFIED_OPT_OUT'
  | 'DRIVER_NO_SHOW_GRACE'
  | 'FREE_6H'
  | 'MODERATE_50'
  | 'LATE_25'
  | 'LAST_MINUTE_0'
  | 'LOCKED';

export interface CancellationPolicyEvaluation {
  allowed: boolean;
  tier: CancellationTier;
  refundPercent: number;
  refundTickets: number;
  driverCompensationTickets: number;
  hoursUntilDeparture: number;
  reason: string;
}

export function evaluateCancellationPolicy(params: {
  departureTime: Date | string;
  bookedAt?: Date | string | null;
  scheduleUpdatedAt?: Date | string | null;
  ticketsEscrowed: number;
  tripStatus: string;
  bookingStatus: string;
  now?: Date;
}): CancellationPolicyEvaluation {
  const now = params.now ?? new Date();
  const dep = params.departureTime instanceof Date ? params.departureTime : new Date(params.departureTime);
  const tickets = Math.max(0, Math.floor(Number(params.ticketsEscrowed || 0)));
  const hoursUntilDeparture = Number.isNaN(dep.getTime())
    ? 0
    : (dep.getTime() - now.getTime()) / (1000 * 60 * 60);

  if (params.tripStatus !== 'SCHEDULED' || params.bookingStatus !== 'CONFIRMED') {
    return {
      allowed: false,
      tier: 'LOCKED',
      refundPercent: 0,
      refundTickets: 0,
      driverCompensationTickets: 0,
      hoursUntilDeparture,
      reason: 'Cancellation is locked once the trip has started or you have been picked up.',
    };
  }

  const bookedAtMs = params.bookedAt ? new Date(params.bookedAt).getTime() : 0;
  const scheduleUpdatedMs = params.scheduleUpdatedAt ? new Date(params.scheduleUpdatedAt).getTime() : 0;

  if (scheduleUpdatedMs > 0 && scheduleUpdatedMs > bookedAtMs) {
    return {
      allowed: true,
      tier: 'DRIVER_MODIFIED_OPT_OUT',
      refundPercent: 100,
      refundTickets: tickets,
      driverCompensationTickets: 0,
      hoursUntilDeparture,
      reason: 'Driver updated the trip after you booked — 100% penalty-free opt-out unlocked.',
    };
  }

  // If scheduled departure passed by > 30 minutes and the driver still never started the trip,
  // grant a full 100% refund instead of rewarding a no-show driver.
  if (hoursUntilDeparture < -0.5) {
    return {
      allowed: true,
      tier: 'DRIVER_NO_SHOW_GRACE',
      refundPercent: 100,
      refundTickets: tickets,
      driverCompensationTickets: 0,
      hoursUntilDeparture,
      reason: 'Scheduled departure passed by 30+ minutes without starting — 100% ticket refund unlocked.',
    };
  }

  if (hoursUntilDeparture >= 6) {
    return {
      allowed: true,
      tier: 'FREE_6H',
      refundPercent: 100,
      refundTickets: tickets,
      driverCompensationTickets: 0,
      hoursUntilDeparture,
      reason: 'Cancelled 6+ hours before departure — 100% ticket refund.',
    };
  }

  if (hoursUntilDeparture >= 2) {
    const refundTickets = Math.floor(tickets * 0.5);
    return {
      allowed: true,
      tier: 'MODERATE_50',
      refundPercent: 50,
      refundTickets,
      driverCompensationTickets: tickets - refundTickets,
      hoursUntilDeparture,
      reason: 'Cancelled 2–6 hours before departure — 50% refunded, 50% compensated to driver.',
    };
  }

  if (hoursUntilDeparture >= 1) {
    const refundTickets = Math.floor(tickets * 0.25);
    return {
      allowed: true,
      tier: 'LATE_25',
      refundPercent: 25,
      refundTickets,
      driverCompensationTickets: tickets - refundTickets,
      hoursUntilDeparture,
      reason: 'Cancelled 1–2 hours before departure — 25% refunded, 75% compensated to driver.',
    };
  }

  return {
    allowed: true,
    tier: 'LAST_MINUTE_0',
    refundPercent: 0,
    refundTickets: 0,
    driverCompensationTickets: tickets,
    hoursUntilDeparture,
    reason: 'Cancelled under 1 hour before departure — seat released with 0% refund (100% to driver).',
  };
}

export type TripEditPhase = 'FULL_EDIT' | 'PROTECTED_ADJUSTMENTS' | 'PRE_DEPARTURE_LOCK';

export interface TripEditWindowEvaluation {
  phase: TripEditPhase;
  hoursUntilDeparture: number;
  maxShiftMinutes: number;
}

export function evaluateTripEditWindow(
  departureTime: Date | string,
  now: Date = new Date()
): TripEditWindowEvaluation {
  const dep = departureTime instanceof Date ? departureTime : new Date(departureTime);
  const hoursUntilDeparture = Number.isNaN(dep.getTime())
    ? 0
    : (dep.getTime() - now.getTime()) / (1000 * 60 * 60);

  if (hoursUntilDeparture >= 8) {
    return {
      phase: 'FULL_EDIT',
      hoursUntilDeparture,
      maxShiftMinutes: Infinity,
    };
  }
  if (hoursUntilDeparture >= 2) {
    return {
      phase: 'PROTECTED_ADJUSTMENTS',
      hoursUntilDeparture,
      maxShiftMinutes: 60,
    };
  }
  return {
    phase: 'PRE_DEPARTURE_LOCK',
    hoursUntilDeparture,
    maxShiftMinutes: 0,
  };
}

export interface TripStartWindowEvaluation {
  allowed: boolean;
  earlyWindowMinutes: number;
  msUntilDeparture: number;
  msUntilUnlock: number;
  unlockAt: Date | null;
  reason?: string;
}

/**
 * Prevents drivers from starting a live trip hours/days early.
 * Unlocks live departure starting TRIP_START_EARLY_WINDOW_MINUTES before scheduled departure
 * (default 20 minutes) and stays open at/after scheduled departure so slight delays never lock out a ride.
 */
export function validateTripStartWindow(
  departureTime: Date | string,
  now: Date = new Date()
): TripStartWindowEvaluation {
  const dep = departureTime instanceof Date ? departureTime : new Date(departureTime);
  if (Number.isNaN(dep.getTime())) {
    return {
      allowed: false,
      earlyWindowMinutes: TRIP_START_EARLY_WINDOW_MINUTES,
      msUntilDeparture: 0,
      msUntilUnlock: 0,
      unlockAt: null,
      reason: 'Invalid scheduled departure time.',
    };
  }

  const msUntilDeparture = dep.getTime() - now.getTime();
  const unlockAt = new Date(dep.getTime() - TRIP_START_EARLY_WINDOW_MS);
  const msUntilUnlock = Math.max(0, unlockAt.getTime() - now.getTime());

  if (msUntilDeparture > TRIP_START_EARLY_WINDOW_MS) {
    const unlockLabel = unlockAt.toLocaleTimeString('en-PH', {
      hour: 'numeric',
      minute: '2-digit',
    });
    return {
      allowed: false,
      earlyWindowMinutes: TRIP_START_EARLY_WINDOW_MINUTES,
      msUntilDeparture,
      msUntilUnlock,
      unlockAt,
      reason: `You can start this live trip starting at ${unlockLabel} (${TRIP_START_EARLY_WINDOW_MINUTES} minutes before scheduled departure).`,
    };
  }

  return {
    allowed: true,
    earlyWindowMinutes: TRIP_START_EARLY_WINDOW_MINUTES,
    msUntilDeparture,
    msUntilUnlock: 0,
    unlockAt,
  };
}
