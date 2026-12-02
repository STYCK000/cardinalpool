import { Trip, TripBookingItem } from '../types';

export interface ShareTripOptions {
  trip: Trip;
  booking?: TripBookingItem | null;
  etaText?: string | null;
}

/**
 * Shares live ride safety details (driver, vehicle/plate, route, stop, ETA)
 * via native Web Share API when available, falling back cleanly to clipboard copy.
 */
export async function shareLiveTripDetails({
  trip,
  booking,
  etaText,
}: ShareTripOptions): Promise<'shared' | 'copied' | 'failed'> {
  const vehicleParts = [trip.vehicle_color, trip.vehicle_make, trip.vehicle_model]
    .filter(Boolean)
    .join(' ');
  const plate = trip.vehicle_plate_number ? `Plate ${trip.vehicle_plate_number}` : null;
  const vehicleLine = [vehicleParts, plate].filter(Boolean).join(' · ');

  const lines = [
    `CardiRide Live Trip (Mapúa University Intramuros)`,
    `Route: ${trip.origin_name} → 658 Muralla St, Intramuros`,
    booking?.pickup_label ? `My Pick-Up Stop: ${booking.pickup_label}` : null,
    `Driver: ${trip.driver_name}`,
    vehicleLine ? `Vehicle: ${vehicleLine}` : null,
    etaText ? `Live ETA: ${etaText}` : null,
    `Status: ${booking?.status === 'BOARDED' ? 'Picked up — on the way to campus' : 'En route'}`,
  ].filter(Boolean);

  const text = lines.join('\n');
  const url = `${window.location.origin}/#activity/live/${trip.id}`;

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: 'CardiRide Live Trip',
        text,
        url,
      });
      return 'shared';
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return 'failed';
    }
  }

  try {
    await navigator.clipboard.writeText(`${text}\n${url}`);
    return 'copied';
  } catch {
    return 'failed';
  }
}
