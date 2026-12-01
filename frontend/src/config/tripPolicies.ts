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
