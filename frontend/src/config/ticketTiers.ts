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
  badgeClass: string;
  dotClass: string;
  borderClass: string;
  surfaceClass: string;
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
    badgeClass:
      'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 ring-1 ring-inset ring-emerald-500/35',
    dotClass: 'bg-emerald-400',
    borderClass: 'border-emerald-500/30 dark:border-emerald-400/25',
    surfaceClass: 'bg-emerald-50/80 dark:bg-emerald-500/[0.08]',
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
    badgeClass: 'bg-sky-500/15 text-sky-800 dark:text-sky-300 ring-1 ring-inset ring-sky-500/35',
    dotClass: 'bg-sky-400',
    borderClass: 'border-sky-500/30 dark:border-sky-400/25',
    surfaceClass: 'bg-sky-50/80 dark:bg-sky-500/[0.08]',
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
    badgeClass: 'bg-amber-500/15 text-amber-900 dark:text-amber-300 ring-1 ring-inset ring-amber-500/35',
    dotClass: 'bg-amber-400',
    borderClass: 'border-amber-500/30 dark:border-amber-400/25',
    surfaceClass: 'bg-amber-50/80 dark:bg-amber-500/[0.08]',
  },
] as const;

export function getTicketTierByDistance(distanceKm: number): TicketTierConfig {
  const safe = Number.isFinite(distanceKm) ? Math.max(0, distanceKm) : 0;
  return (
    TICKET_TIERS.find((t) => t.maxKm === null || safe <= t.maxKm) ??
    TICKET_TIERS[TICKET_TIERS.length - 1]
  );
}

export function getTicketTierByColor(color: string | null | undefined): TicketTierConfig {
  return TICKET_TIERS.find((t) => t.color === color) ?? TICKET_TIERS[0];
}

export function estimateRoadDistanceKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  const straightKm = 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
  return Number((straightKm * 1.28).toFixed(1));
}
