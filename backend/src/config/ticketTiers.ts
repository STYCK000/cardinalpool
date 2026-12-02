import crypto from 'crypto';

export type TicketColor = 'GREEN' | 'BLUE' | 'GOLD';

export interface TicketTierConfig {
  color: TicketColor;
  name: string;
  label: string;
  distanceBracket: string;
  minKm: number;
  maxKm: number | null;
  ticketCost: number;
  payoutPhp: number;
}

export const TICKET_TIERS: readonly TicketTierConfig[] = [
  {
    color: 'GREEN',
    name: 'Green Ticket',
    label: 'Short Distance',
    distanceBracket: '0 – 5 km',
    minKm: 0,
    maxKm: 5,
    ticketCost: 10,
    payoutPhp: 50,
  },
  {
    color: 'BLUE',
    name: 'Blue Ticket',
    label: 'Medium Distance',
    distanceBracket: '5 – 12 km',
    minKm: 5,
    maxKm: 12,
    ticketCost: 20,
    payoutPhp: 100,
  },
  {
    color: 'GOLD',
    name: 'Gold Ticket',
    label: 'Long Distance',
    distanceBracket: '12+ km',
    minKm: 12,
    maxKm: null,
    ticketCost: 35,
    payoutPhp: 175,
  },
] as const;

export function getTicketTierByDistance(distanceKm: number): TicketTierConfig {
  const safeDistance = Number.isFinite(distanceKm) ? Math.max(0, distanceKm) : 0;
  return (
    TICKET_TIERS.find((tier) => tier.maxKm === null || safeDistance <= tier.maxKm) ??
    TICKET_TIERS[TICKET_TIERS.length - 1]
  );
}

export function getTicketTierByColor(color: string | null | undefined): TicketTierConfig {
  return TICKET_TIERS.find((tier) => tier.color === color) ?? TICKET_TIERS[0];
}

export function generateCompletionPin(): string {
  return String(crypto.randomInt(1000, 10000));
}
