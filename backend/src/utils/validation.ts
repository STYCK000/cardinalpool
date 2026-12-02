import { AppError } from '../middleware/errorHandler';

export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

export function assertUuidParam(value: string | undefined, label = 'Resource ID'): string {
  const trimmed = (value || '').trim();
  if (!UUID_REGEX.test(trimmed)) {
    throw new AppError(400, 'INVALID_ID', `Invalid ${label} format.`);
  }
  return trimmed;
}

const ALLOWED_IMAGE_DATA_URL_REGEX =
  /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/]+=*$/;

export const MAX_DOCUMENT_IMAGE_LENGTH = 900_000;

/**
 * Strictly validates an uploaded Campus ID or Driver's License photo as a
 * base64 JPEG, PNG, or WebP data URL within a safe payload ceiling (rejects SVG/HTML/external URLs).
 */
export function validateDocumentImageDataUrl(
  value: unknown,
  maxLength = MAX_DOCUMENT_IMAGE_LENGTH
): { valid: boolean; reason?: string } {
  if (typeof value !== 'string' || !value.trim()) {
    return { valid: false, reason: 'Please upload a clear photo of your ID or driver\'s license.' };
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    return {
      valid: false,
      reason: 'Uploaded photo is too large. Please choose an image under 900 KB.',
    };
  }
  if (!ALLOWED_IMAGE_DATA_URL_REGEX.test(trimmed)) {
    return {
      valid: false,
      reason: 'Only JPEG, PNG, or WebP image uploads are accepted.',
    };
  }
  return { valid: true };
}

/**
 * Sanitizes client-reported GPS speed (iOS Safari / Android WebViews often emit -1 or NaN when unavailable).
 * Ensures PostgreSQL CHECK (speed_kmh IS NULL OR speed_kmh >= 0) never fails on mobile devices.
 */
export function sanitizeSpeedKmh(speed: unknown): number | null {
  if (typeof speed !== 'number' || !Number.isFinite(speed) || speed < 0) {
    return null;
  }
  return Math.min(200, Math.round(speed * 10) / 10);
}

export function isValidLatLng(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
