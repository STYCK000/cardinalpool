import dotenv from 'dotenv';

dotenv.config();

const DEFAULT_JWT_SECRET = 'dev-cardiride-secret-change-me';
const DEFAULT_DB_URL = 'postgresql://cardiride:cardiride_dev_password@localhost:5432/cardiride';

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';

function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, '');
}

const rawFrontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
const frontendOrigins = rawFrontendUrl
  .split(',')
  .map(normalizeOrigin)
  .filter(Boolean);

export const env = {
  port: Number(process.env.PORT || 4000),
  nodeEnv,
  isProduction,
  frontendUrl: frontendOrigins[0] || 'http://localhost:5173',
  frontendOrigins,
  serveFrontend: process.env.SERVE_FRONTEND === 'true',
  databaseUrl: process.env.DATABASE_URL || DEFAULT_DB_URL,
  pgSslRejectUnauthorized: process.env.PG_SSL_REJECT_UNAUTHORIZED !== 'false',
  pgSslEnabled:
    process.env.PG_SSL === 'true' ||
    (process.env.DATABASE_URL || '').includes('sslmode=require'),
  jwtSecret: process.env.JWT_SECRET || DEFAULT_JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  smtpHost: process.env.SMTP_HOST || 'localhost',
  smtpPort: Number(process.env.SMTP_PORT || 1025),
  smtpSecure: process.env.SMTP_SECURE === 'true',
  smtpUser: process.env.SMTP_USER || '',
  smtpPass: process.env.SMTP_PASS || '',
  emailFrom: process.env.EMAIL_FROM || 'CardiRide Mapúa <no-reply@cardiride.mapua.edu.ph>',
  osrmBaseUrl: process.env.OSRM_BASE_URL || 'https://router.project-osrm.org',
  // Security escape hatches are strictly opt-in and ONLY permitted outside production
  allowVerificationSkip: !isProduction && process.env.ALLOW_VERIFICATION_SKIP === 'true',
  allowDirectPasswordReset: !isProduction && process.env.ALLOW_DIRECT_PASSWORD_RESET === 'true',
  // Require admin-approved driver's license before posting trips (default true in production, configurable)
  requireVerifiedDriverToPost: process.env.REQUIRE_VERIFIED_DRIVER_TO_POST !== 'false',
};

/**
 * Fails fast on startup in production if critical secrets, origins, or database configuration
 * are still using local development defaults.
 */
export function validateProductionEnv(): void {
  if (!env.isProduction) return;

  const missing: string[] = [];
  if (!process.env.DATABASE_URL || env.databaseUrl === DEFAULT_DB_URL) {
    missing.push('DATABASE_URL must be set to a production PostgreSQL connection string.');
  }
  if (
    !process.env.JWT_SECRET ||
    env.jwtSecret === DEFAULT_JWT_SECRET ||
    env.jwtSecret.length < 32
  ) {
    missing.push('JWT_SECRET must be set to a strong secret (at least 32 characters).');
  }
  if (
    !process.env.FRONTEND_URL ||
    env.frontendOrigins.some((o) => o.includes('localhost') || o.includes('127.0.0.1'))
  ) {
    missing.push(
      'FRONTEND_URL must be set to your production HTTPS domain (e.g. https://cardiride.mapua.edu.ph).'
    );
  }

  if (missing.length > 0) {
    console.error('[CardiRide] Refusing to start in production mode due to unsafe configuration:');
    for (const msg of missing) console.error(`  - ${msg}`);
    process.exit(1);
  }

  if (env.smtpHost === 'localhost' || env.smtpHost === '127.0.0.1') {
    console.warn(
      '[CardiRide] WARNING: SMTP_HOST is pointing to localhost in production. Verification & password reset emails will fail until a production SMTP provider is configured.'
    );
  }
}
