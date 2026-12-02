/**
 * CardiRide admin privilege and release-build gating helpers.
 * Mirrors backend/src/config/constants.ts ADMIN_EMAILS.
 */

export const ADMIN_EMAILS: readonly string[] = ['brcdelacruz@mymail.mapua.edu.ph'];

export function isAdminAccount(
  user?: {
    email?: string | null;
    is_admin?: boolean | null;
    university_role?: string | null;
  } | null
): boolean {
  if (!user) return false;
  const email = user.email?.trim().toLowerCase() || '';
  return Boolean(
    user.is_admin ||
      user.university_role === 'FACULTY' ||
      (email && ADMIN_EMAILS.includes(email))
  );
}

/**
 * Public Sign-In demo buttons and demo autofill credentials are ONLY bundled
 * in local development or when explicitly opted into via VITE_ENABLE_DEMO_ACCOUNTS=true.
 * Production release builds strip these out completely via Vite static replacement.
 */
export const ALLOW_PUBLIC_DEMO =
  import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEMO_ACCOUNTS === 'true';

/**
 * Skipping email verification is gated to local dev or explicit VITE_ALLOW_SKIP_VERIFY=true.
 */
export const ALLOW_SKIP_VERIFY =
  import.meta.env.DEV || import.meta.env.VITE_ALLOW_SKIP_VERIFY === 'true';
