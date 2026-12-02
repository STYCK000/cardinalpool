import { Trip, TripBookingItem } from '../types';

export interface ShareTripOptions {
  trip: Trip;
  booking?: TripBookingItem | null;
  etaText?: string | null;
}

/**
 * Shares plain-text live ride safety details (driver, vehicle/plate, route, stop, ETA)
 * via native Web Share API when available, falling back cleanly to clipboard copy.
 * Intentionally omits internal login-walled URLs so family/friends can read all details immediately.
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
  const destinationLabel =
    trip.trip_direction === 'FROM_CAMPUS'
      ? trip.destination_name || 'Drop-Off Corridor'
      : '658 Muralla St, Mapúa Intramuros';

  const lines = [
    `CardiRide Live Trip (Mapúa University Intramuros)`,
    `Route: ${trip.origin_name} → ${destinationLabel}`,
    booking?.pickup_label ? `My Pick-Up Stop: ${booking.pickup_label}` : null,
    `Driver: ${trip.driver_name}`,
    vehicleLine ? `Vehicle: ${vehicleLine}` : null,
    etaText ? `Live ETA: ${etaText}` : null,
    `Status: ${
      booking?.status === 'BOARDED'
        ? 'Picked up — on the way to destination'
        : trip.status === 'IN_PROGRESS'
          ? 'En route'
          : 'Scheduled'
    }`,
    `Shared at ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`,
  ].filter(Boolean);

  const text = lines.join('\n');

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: 'CardiRide Live Trip Safety Details',
        text,
      });
      return 'shared';
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return 'failed';
    }
  }

  try {
    await navigator.clipboard.writeText(text);
    return 'copied';
  } catch {
    return 'failed';
  }
}
