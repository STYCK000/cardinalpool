export type CancellationTier =
  | 'DRIVER_MODIFIED_OPT_OUT'
  | 'FREE_6H'
  | 'MODERATE_50'
  | 'LATE_25'
  | 'LAST_MINUTE_0'
  | 'LOCKED';

export interface CancellationPolicyPreview {
  allowed: boolean;
  tier: CancellationTier;
  refundPercent: number;
  refundTickets: number;
  driverCompensationTickets: number;
  hoursUntilDeparture: number;
  badgeLabel: string;
  badgeTone: 'green' | 'sky' | 'amber' | 'rose' | 'neutral';
  summary: string;
}

export function evaluateClientCancellationPolicy(params: {
  departureTime?: string | null;
  bookedAt?: string | null;
  scheduleUpdatedAt?: string | null;
  ticketsEscrowed: number;
  tripStatus?: string | null;
  bookingStatus: string;
}): CancellationPolicyPreview {
  const tickets = Math.max(0, Math.floor(Number(params.ticketsEscrowed || 0)));
  const depMs = params.departureTime ? new Date(params.departureTime).getTime() : NaN;
  const hoursUntilDeparture = Number.isNaN(depMs) ? 0 : (depMs - Date.now()) / (1000 * 60 * 60);

  if (params.tripStatus !== 'SCHEDULED' || params.bookingStatus !== 'CONFIRMED') {
    return {
      allowed: false,
      tier: 'LOCKED',
      refundPercent: 0,
      refundTickets: 0,
      driverCompensationTickets: 0,
      hoursUntilDeparture,
      badgeLabel: 'Cancellation locked',
      badgeTone: 'neutral',
      summary: 'Cancellation is locked once the trip has started or you have been picked up.',
    };
  }

  const bookedMs = params.bookedAt ? new Date(params.bookedAt).getTime() : 0;
  const updatedMs = params.scheduleUpdatedAt ? new Date(params.scheduleUpdatedAt).getTime() : 0;

  if (updatedMs > 0 && updatedMs > bookedMs) {
    return {
      allowed: true,
      tier: 'DRIVER_MODIFIED_OPT_OUT',
      refundPercent: 100,
      refundTickets: tickets,
      driverCompensationTickets: 0,
      hoursUntilDeparture,
      badgeLabel: 'Driver updated trip · Free opt-out',
      badgeTone: 'sky',
      summary: 'Your driver edited this trip after you booked, so you can cancel for a 100% refund.',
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
      badgeLabel: 'Free cancel · 100% refund',
      badgeTone: 'green',
      summary: '6+ hours before departure — 100% of your held tickets return to your wallet.',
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
      badgeLabel: '50% refund window',
      badgeTone: 'amber',
      summary: '2–6 hours before departure — 50% refunded to you and 50% compensated to the driver.',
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
      badgeLabel: 'Late cancel · 25% refund',
      badgeTone: 'amber',
      summary: '1–2 hours before departure — 25% refunded to you and 75% compensated to the driver.',
    };
  }

  return {
    allowed: true,
    tier: 'LAST_MINUTE_0',
    refundPercent: 0,
    refundTickets: 0,
    driverCompensationTickets: tickets,
    hoursUntilDeparture,
    badgeLabel: '0% refund · Release seat',
    badgeTone: 'rose',
    summary: 'Under 1 hour before departure — seat is released for the driver with 0% refund.',
  };
}

export type TripEditPhase = 'FULL_EDIT' | 'PROTECTED_ADJUSTMENTS' | 'PRE_DEPARTURE_LOCK';

export interface TripEditPhaseInfo {
  phase: TripEditPhase;
  hoursUntilDeparture: number;
  maxShiftMinutes: number;
  label: string;
  description: string;
}

export function evaluateClientTripEditWindow(departureTime: string): TripEditPhaseInfo {
  const depMs = new Date(departureTime).getTime();
  const hoursUntilDeparture = Number.isNaN(depMs) ? 0 : (depMs - Date.now()) / (1000 * 60 * 60);

  if (hoursUntilDeparture >= 8) {
    return {
      phase: 'FULL_EDIT',
      hoursUntilDeparture,
      maxShiftMinutes: Infinity,
      label: `Full edit window · ${hoursUntilDeparture.toFixed(1)}h left`,
      description:
        '8+ hours before departure — you can edit origin, stops, time, seats, and notes. Removing a booked stop auto-refunds that rider 100%; other changes unlock a 100% free opt-out for booked riders.',
    };
  }
  if (hoursUntilDeparture >= 2) {
    return {
      phase: 'PROTECTED_ADJUSTMENTS',
      hoursUntilDeparture,
      maxShiftMinutes: 60,
      label: `Protected adjustments · ${hoursUntilDeparture.toFixed(1)}h left`,
      description:
        '2–8 hours before departure — origin and booked stops are locked. You can shift departure by up to ±60 min (notifies riders + free opt-out), edit notes, adjust open seats, or add/edit unbooked stops.',
    };
  }
  return {
    phase: 'PRE_DEPARTURE_LOCK',
    hoursUntilDeparture,
    maxShiftMinutes: 0,
    label: `Pre-departure lock · ${Math.max(0, hoursUntilDeparture).toFixed(1)}h left`,
    description:
      'Under 2 hours before departure — route, pickup stops, and departure time are locked so riders en route are not blindsided. You can still update trip notes or close unsold seats.',
  };
}

export interface DepartureCountdownDisplay {
  timeLabel: string;
  dateLabel: string;
  countdownLabel: string;
  hoursRemaining: number;
  tone: 'green' | 'amber' | 'rose' | 'neutral';
}

export function formatDepartureCountdown(
  departureTime?: string | null,
  status?: string,
  now: Date = new Date()
): DepartureCountdownDisplay {
  if (!departureTime) {
    return {
      timeLabel: '—',
      dateLabel: '',
      countdownLabel: '',
      hoursRemaining: 0,
      tone: 'neutral',
    };
  }

  const dep = new Date(departureTime);
  if (Number.isNaN(dep.getTime())) {
    return {
      timeLabel: '—',
      dateLabel: '',
      countdownLabel: '',
      hoursRemaining: 0,
      tone: 'neutral',
    };
  }

  const timeLabel = dep.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });

  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const dateLabel = sameDay(dep, now)
    ? 'Today'
    : sameDay(dep, tomorrow)
      ? 'Tomorrow'
      : dep.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

  if (status === 'IN_PROGRESS') {
    return { timeLabel, dateLabel, countdownLabel: 'Live now', hoursRemaining: 0, tone: 'green' };
  }
  if (status === 'COMPLETED' || status === 'CANCELLED') {
    return { timeLabel, dateLabel, countdownLabel: '', hoursRemaining: 0, tone: 'neutral' };
  }

  const diffMs = dep.getTime() - now.getTime();
  const hoursRemaining = diffMs / (1000 * 60 * 60);

  if (diffMs <= 0) {
    return { timeLabel, dateLabel, countdownLabel: 'Departing now', hoursRemaining: 0, tone: 'rose' };
  }

  const totalMinutes = Math.round(diffMs / 60000);
  const wholeHours = Math.floor(totalMinutes / 60);
  const remMinutes = totalMinutes % 60;

  let countdownLabel: string;
  if (wholeHours >= 24) {
    countdownLabel = `In ${wholeHours}h`;
  } else if (wholeHours >= 1) {
    countdownLabel = remMinutes > 0 ? `In ${wholeHours}h ${remMinutes}m` : `In ${wholeHours}h`;
  } else {
    countdownLabel = `In ${Math.max(1, remMinutes)}m`;
  }

  const tone: DepartureCountdownDisplay['tone'] =
    hoursRemaining >= 12 ? 'green' : hoursRemaining >= 2 ? 'amber' : 'rose';

  return { timeLabel, dateLabel, countdownLabel, hoursRemaining, tone };
}

export function isGoingHomeTrip(trip?: { trip_direction?: string | null } | null): boolean {
  return trip?.trip_direction === 'FROM_CAMPUS';
}

export const TRIP_START_EARLY_WINDOW_MINUTES = 20;
export const TRIP_START_EARLY_WINDOW_MS = TRIP_START_EARLY_WINDOW_MINUTES * 60 * 1000;

export interface TripStartWindowInfo {
  allowed: boolean;
  earlyWindowMinutes: number;
  msUntilDeparture: number;
  msUntilUnlock: number;
  unlockAt: Date | null;
  unlockTimeLabel: string;
  buttonLabel: string;
  hint: string;
}

/**
 * Mirrors backend validateTripStartWindow: drivers can only start a live trip
 * within TRIP_START_EARLY_WINDOW_MINUTES (20 min) before scheduled departure
 * (or at/after scheduled departure so Manila traffic delays never block departure).
 */
export function evaluateClientTripStartWindow(
  departureTime?: string | null,
  now: Date = new Date()
): TripStartWindowInfo {
  if (!departureTime) {
    return {
      allowed: false,
      earlyWindowMinutes: TRIP_START_EARLY_WINDOW_MINUTES,
      msUntilDeparture: 0,
      msUntilUnlock: 0,
      unlockAt: null,
      unlockTimeLabel: '',
      buttonLabel: 'Unavailable',
      hint: 'Missing scheduled departure time.',
    };
  }

  const dep = new Date(departureTime);
  if (Number.isNaN(dep.getTime())) {
    return {
      allowed: false,
      earlyWindowMinutes: TRIP_START_EARLY_WINDOW_MINUTES,
      msUntilDeparture: 0,
      msUntilUnlock: 0,
      unlockAt: null,
      unlockTimeLabel: '',
      buttonLabel: 'Unavailable',
      hint: 'Invalid scheduled departure time.',
    };
  }

  const msUntilDeparture = dep.getTime() - now.getTime();
  const unlockAt = new Date(dep.getTime() - TRIP_START_EARLY_WINDOW_MS);
  const msUntilUnlock = Math.max(0, unlockAt.getTime() - now.getTime());

  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const clockLabel = unlockAt.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
  const unlockTimeLabel = sameDay(unlockAt, now)
    ? clockLabel
    : sameDay(unlockAt, tomorrow)
      ? `Tomorrow, ${clockLabel}`
      : `${unlockAt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ${clockLabel}`;

  if (msUntilDeparture > TRIP_START_EARLY_WINDOW_MS) {
    return {
      allowed: false,
      earlyWindowMinutes: TRIP_START_EARLY_WINDOW_MINUTES,
      msUntilDeparture,
      msUntilUnlock,
      unlockAt,
      unlockTimeLabel,
      buttonLabel: `Unlocks ${unlockTimeLabel}`,
      hint: `Live departure unlocks ${TRIP_START_EARLY_WINDOW_MINUTES} min before departure (${unlockTimeLabel}).`,
    };
  }

  return {
    allowed: true,
    earlyWindowMinutes: TRIP_START_EARLY_WINDOW_MINUTES,
    msUntilDeparture,
    msUntilUnlock: 0,
    unlockAt,
    unlockTimeLabel,
    buttonLabel: 'Start Live Trip',
    hint: 'Ready to start live departure.',
  };
}

export function getTripHeadline(trip: {
  origin_name?: string;
  destination_name?: string;
  trip_direction?: string | null;
}): { primary: string; secondary: string; isGoingHome: boolean } {
  const goingHome = trip.trip_direction === 'FROM_CAMPUS';
  if (goingHome) {
    return {
      primary: trip.destination_name || 'Destination',
      secondary: 'from Mapúa Intramuros',
      isGoingHome: true,
    };
  }
  return {
    primary: trip.origin_name || 'Origin',
    secondary: 'to Mapúa Intramuros',
    isGoingHome: false,
  };
}
