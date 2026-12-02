import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { query, withTransaction } from '../config/db';
import { env } from '../config/env';
import { STARTING_TICKET_BALANCE, isAdminUser } from '../config/constants';
import { AppError } from '../middleware/errorHandler';
import { requireAuth } from '../middleware/auth';
import { authStrictLimiter } from '../middleware/rateLimit';
import {
  sendPasswordResetEmail,
  sendVerificationEmail,
  validateMapuaEmail,
} from '../services/emailService';

const router = Router();

const MAX_OTP_ATTEMPTS = 5;
const EMAIL_VERIFY_OTP_TTL_MS = 30 * 60 * 1000;
const PASSWORD_RESET_OTP_TTL_MS = 15 * 60 * 1000;

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .max(128, 'Password cannot exceed 128 characters.');

const registerSchema = z.object({
  email: z.string().email('Enter a valid Mapúa email address.'),
  password: passwordSchema,
  fullName: z.string().trim().min(2, 'Enter your full name.').max(150),
  department: z.string().trim().min(2, 'Select your school or department.').max(150),
  universityIdNumber: z.string().trim().min(4, 'Enter your Mapúa ID number.').max(40),
  initialMode: z.enum(['RIDER', 'DRIVER']).default('RIDER'),
  vehicle: z
    .object({
      make: z.string().trim().min(2).max(80),
      model: z.string().trim().min(1).max(80),
      color: z.string().trim().min(2).max(40),
      plateNumber: z.string().trim().min(4).max(20),
      seatCapacity: z.number().int().min(1).max(8),
    })
    .optional(),
});

const loginSchema = z.object({
  email: z.string().email('Enter a valid email address.'),
  password: z.string().min(1, 'Enter your password.').max(128),
});

const verifyOtpSchema = z.object({
  email: z.string().email(),
  otp: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit verification code.'),
});

const emailOnlySchema = z.object({
  email: z.string().email('Enter a valid Mapúa email address.'),
});

const resetPasswordSchema = z.object({
  email: z.string().email('Enter a valid Mapúa email address.'),
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit reset code sent to your Mapúa email.')
    .optional(),
  newPassword: passwordSchema,
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password.').max(128),
  newPassword: passwordSchema,
});

function generateOtpCode(): string {
  return String(crypto.randomInt(100000, 1000000));
}

function hashCode(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function signSessionToken(user: {
  id: string;
  email: string;
  university_role: string;
  token_version?: number | null;
}): string {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      role: user.university_role,
      tv: Number(user.token_version ?? 0),
    },
    env.jwtSecret,
    { algorithm: 'HS256', expiresIn: env.jwtExpiresIn as jwt.SignOptions['expiresIn'] }
  );
}

const USER_PUBLIC_COLUMNS = `id, email, full_name, university_role, department, university_id_number,
  active_mode, can_drive, is_admin, email_verified, campus_id_verified, driver_verified, ticket_balance,
  vehicle_make, vehicle_model, vehicle_color, vehicle_plate_number, vehicle_seat_capacity`;

router.post('/register', authStrictLimiter, async (req, res, next) => {
  try {
    const body = registerSchema.parse(req.body);
    const emailCheck = validateMapuaEmail(body.email);

    if (!emailCheck.valid || !emailCheck.inferredRole) {
      throw new AppError(403, 'INVALID_INSTITUTIONAL_EMAIL', emailCheck.reason || 'Mapúa email required.');
    }

    const canDrive = body.initialMode === 'DRIVER' || Boolean(body.vehicle);
    if (canDrive && !body.vehicle) {
      throw new AppError(
        400,
        'VEHICLE_INFO_REQUIRED',
        'Drivers must provide vehicle make, model, color, plate number, and seat capacity.'
      );
    }

    const normalizedEmail = body.email.trim().toLowerCase();
    const normalizedId = body.universityIdNumber.trim().toUpperCase();
    const isAdmin = isAdminUser({
      email: normalizedEmail,
      university_role: emailCheck.inferredRole,
    });
    const passwordHash = await bcrypt.hash(body.password, 10);
    const verificationToken = crypto.randomBytes(32).toString('hex');
    const otpCode = generateOtpCode();
    const otpHash = hashCode(otpCode);
    const expiresAt = new Date(Date.now() + EMAIL_VERIFY_OTP_TTL_MS);
    const requireVerify = process.env.REQUIRE_EMAIL_VERIFICATION !== 'false';

    const createdUser = await withTransaction(async (client) => {
      const existing = await client.query(
        'SELECT id FROM users WHERE LOWER(email) = $1 OR UPPER(TRIM(university_id_number)) = $2',
        [normalizedEmail, normalizedId]
      );
      if ((existing.rowCount ?? 0) > 0) {
        throw new AppError(
          409,
          'ACCOUNT_EXISTS',
          'An account with this Mapúa email or University ID number already exists.'
        );
      }

      const insertUser = await client.query(
        `INSERT INTO users (
           email, password_hash, full_name, university_role, department,
           university_id_number, active_mode, can_drive, is_admin, email_verified,
           verification_token, verification_token_expires_at, verification_otp_hash,
           email_verification_attempts, verification_last_sent_at,
           ticket_balance,
           vehicle_make, vehicle_model, vehicle_color, vehicle_plate_number, vehicle_seat_capacity
         ) VALUES (
           $1, $2, $3, $4, $5,
           $6, $7, $8, $9, ${requireVerify ? 'FALSE' : 'TRUE'},
           $10, $11, $12,
           0, NOW(),
           $13,
           $14, $15, $16, $17, $18
         )
         RETURNING ${USER_PUBLIC_COLUMNS}`,
        [
          normalizedEmail,
          passwordHash,
          body.fullName,
          emailCheck.inferredRole,
          body.department,
          normalizedId,
          body.initialMode,
          canDrive,
          isAdmin,
          verificationToken,
          expiresAt,
          otpHash,
          STARTING_TICKET_BALANCE,
          body.vehicle?.make ?? null,
          body.vehicle?.model ?? null,
          body.vehicle?.color ?? null,
          body.vehicle?.plateNumber?.toUpperCase() ?? null,
          body.vehicle?.seatCapacity ?? null,
        ]
      );

      const user = insertUser.rows[0];

      await client.query(
        `INSERT INTO ticket_transactions (user_id, tx_type, amount, balance_after, description)
         VALUES ($1, 'WELCOME_BONUS', $2, $2, $3)`,
        [
          user.id,
          STARTING_TICKET_BALANCE,
          `Welcome to CardiRide — ${STARTING_TICKET_BALANCE} starter Cardinal Tickets`,
        ]
      );

      return user;
    });

    const mailResult = requireVerify
      ? await sendVerificationEmail({
          to: createdUser.email,
          fullName: createdUser.full_name,
          token: verificationToken,
          otp: otpCode,
        })
      : { verificationUrl: '', delivered: false };

    res.status(201).json({
      message: requireVerify
        ? mailResult.delivered || !env.isProduction
          ? 'Account created! Enter the 6-digit verification code sent to your Mapúa email.'
          : 'Account created, but our email service is temporarily delayed. Please tap Resend Code in a moment.'
        : 'Registration successful! You can now sign in to CardiRide.',
      requiresVerification: requireVerify,
      emailDelivered: mailResult.delivered,
      user: { ...createdUser, is_admin: isAdminUser(createdUser) },
      ...(requireVerify && !env.isProduction
        ? { devVerificationUrl: mailResult.verificationUrl, devOtp: otpCode }
        : {}),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/verify-email', async (req, res, next) => {
  try {
    const token = String(req.query.token || '').trim();
    if (!token) {
      throw new AppError(400, 'MISSING_TOKEN', 'Verification link code is required.');
    }

    const result = await query(
      `UPDATE users
       SET email_verified = TRUE,
           verification_token = NULL,
           verification_token_expires_at = NULL,
           verification_otp_hash = NULL,
           email_verification_attempts = 0
       WHERE verification_token = $1
         AND verification_token_expires_at > NOW()
       RETURNING id, email, full_name, university_role`,
      [token]
    );

    if (result.rowCount === 0) {
      throw new AppError(400, 'INVALID_OR_EXPIRED_TOKEN', 'Verification link is invalid or has expired.');
    }

    res.json({
      message: 'Mapúa institutional email verified! You can now sign in to CardiRide.',
      user: result.rows[0],
    });
  } catch (err) {
    next(err);
  }
});

router.post('/verify-otp', authStrictLimiter, async (req, res, next) => {
  try {
    const body = verifyOtpSchema.parse(req.body);
    const normalizedEmail = body.email.trim().toLowerCase();
    const otpHash = hashCode(body.otp);

    const userRes = await query(
      `SELECT verification_otp_hash, verification_token_expires_at,
              COALESCE(email_verification_attempts, 0) AS email_verification_attempts,
              COALESCE(token_version, 0) AS token_version,
              ${USER_PUBLIC_COLUMNS}
       FROM users
       WHERE LOWER(email) = $1`,
      [normalizedEmail]
    );

    if (userRes.rowCount === 0) {
      throw new AppError(400, 'INVALID_OR_EXPIRED_OTP', 'Verification code is invalid or has expired.');
    }

    const candidate = userRes.rows[0];
    if (candidate.email_verified) {
      throw new AppError(400, 'ALREADY_VERIFIED', 'Your Mapúa email is already verified. Please sign in.');
    }
    if (Number(candidate.email_verification_attempts) >= MAX_OTP_ATTEMPTS) {
      throw new AppError(
        429,
        'OTP_LOCKED',
        'Too many incorrect attempts. Please request a new 6-digit verification code.'
      );
    }

    const notExpired =
      candidate.verification_token_expires_at &&
      new Date(candidate.verification_token_expires_at).getTime() > Date.now();

    if (!notExpired || candidate.verification_otp_hash !== otpHash) {
      await query(
        `UPDATE users
         SET email_verification_attempts = COALESCE(email_verification_attempts, 0) + 1
         WHERE id = $1`,
        [candidate.id]
      );
      throw new AppError(400, 'INVALID_OR_EXPIRED_OTP', 'Verification code is invalid or has expired.');
    }

    const updated = await query(
      `UPDATE users
       SET email_verified = TRUE,
           verification_token = NULL,
           verification_token_expires_at = NULL,
           verification_otp_hash = NULL,
           email_verification_attempts = 0
       WHERE id = $1
       RETURNING COALESCE(token_version, 0) AS token_version, ${USER_PUBLIC_COLUMNS}`,
      [candidate.id]
    );

    const user = updated.rows[0];
    const token = signSessionToken(user);
    const { token_version: _tv, ...safeUser } = user;

    res.json({
      message: 'Mapúa institutional email verified! Welcome to CardiRide.',
      token,
      user: { ...safeUser, is_admin: isAdminUser(safeUser) },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/resend-verification', authStrictLimiter, async (req, res, next) => {
  try {
    const body = emailOnlySchema.parse(req.body);
    const normalizedEmail = body.email.trim().toLowerCase();

    const userRes = await query(
      `SELECT id, email, full_name, email_verified, verification_last_sent_at
       FROM users WHERE LOWER(email) = $1`,
      [normalizedEmail]
    );

    // Non-enumerating response for unknown addresses
    if (userRes.rowCount === 0) {
      res.json({
        message: 'If an unverified CardiRide account matches that Mapúa email, a new 6-digit code has been sent.',
      });
      return;
    }

    const row = userRes.rows[0];
    if (row.email_verified) {
      res.json({ message: 'Your Mapúa email is already verified. You can sign in now.' });
      return;
    }

    if (row.verification_last_sent_at) {
      const elapsedSec = (Date.now() - new Date(row.verification_last_sent_at).getTime()) / 1000;
      if (elapsedSec < 45) {
        throw new AppError(
          429,
          'RESEND_COOLDOWN',
          `Please wait ${Math.ceil(45 - elapsedSec)}s before requesting a new verification code.`
        );
      }
    }

    const verificationToken = crypto.randomBytes(32).toString('hex');
    const otpCode = generateOtpCode();
    const otpHash = hashCode(otpCode);
    const expiresAt = new Date(Date.now() + EMAIL_VERIFY_OTP_TTL_MS);

    await query(
      `UPDATE users
       SET verification_token = $1,
           verification_token_expires_at = $2,
           verification_otp_hash = $3,
           email_verification_attempts = 0,
           verification_last_sent_at = NOW()
       WHERE id = $4`,
      [verificationToken, expiresAt, otpHash, row.id]
    );

    const mailResult = await sendVerificationEmail({
      to: row.email,
      fullName: row.full_name,
      token: verificationToken,
      otp: otpCode,
    });

    if (!mailResult.delivered && env.isProduction) {
      throw new AppError(
        503,
        'EMAIL_DELIVERY_UNAVAILABLE',
        'We could not deliver your verification email right now. Please try again shortly.'
      );
    }

    res.json({
      message: 'A new 6-digit verification code has been sent to your Mapúa email.',
      ...(!env.isProduction
        ? { devVerificationUrl: mailResult.verificationUrl, devOtp: otpCode }
        : {}),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/skip-verification', authStrictLimiter, async (req, res, next) => {
  try {
    if (!env.allowVerificationSkip) {
      throw new AppError(
        403,
        'SKIP_DISABLED',
        'Mapúa email verification is required before signing in.'
      );
    }

    const body = loginSchema.parse(req.body);
    const normalizedEmail = body.email.trim().toLowerCase();

    const result = await query(
      `SELECT password_hash, COALESCE(token_version, 0) AS token_version, ${USER_PUBLIC_COLUMNS}
       FROM users WHERE LOWER(email) = $1`,
      [normalizedEmail]
    );

    if (result.rowCount === 0) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    }

    const user = result.rows[0];
    const passwordMatch = await bcrypt.compare(body.password, user.password_hash);
    if (!passwordMatch) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    }

    const token = signSessionToken(user);
    const { password_hash: _omit, token_version: _tv, ...safeUser } = user;
    res.json({
      message: 'Signed in. You can complete Mapúa email verification anytime in Profile.',
      token,
      user: { ...safeUser, is_admin: isAdminUser(safeUser) },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/forgot-password
 * Sends a 6-digit reset OTP (15-minute expiry, max 5 attempts) to a verified Mapúa account.
 */
router.post('/forgot-password', authStrictLimiter, async (req, res, next) => {
  try {
    const body = emailOnlySchema.parse(req.body);
    const normalizedEmail = body.email.trim().toLowerCase();

    const existing = await query<{
      id: string;
      email: string;
      full_name: string;
      password_reset_expires_at: string | null;
    }>(
      `SELECT id, email, full_name, password_reset_expires_at
       FROM users WHERE LOWER(email) = $1`,
      [normalizedEmail]
    );

    if (existing.rowCount === 0) {
      // Non-enumerating response prevents probing registered Mapúa emails
      res.json({
        message: 'If a CardiRide account exists for that Mapúa email, a 6-digit password reset code has been sent.',
      });
      return;
    }

    const row = existing.rows[0];
    const otpCode = generateOtpCode();
    const otpHash = hashCode(otpCode);
    const expiresAt = new Date(Date.now() + PASSWORD_RESET_OTP_TTL_MS);

    await query(
      `UPDATE users
       SET password_reset_otp_hash = $1,
           password_reset_expires_at = $2,
           password_reset_attempts = 0
       WHERE id = $3`,
      [otpHash, expiresAt, row.id]
    );

    const mailResult = await sendPasswordResetEmail({
      to: row.email,
      fullName: row.full_name,
      otp: otpCode,
    });

    if (!mailResult.delivered && env.isProduction) {
      throw new AppError(
        503,
        'EMAIL_DELIVERY_UNAVAILABLE',
        'We could not send a reset email right now. Please try again in a few minutes.'
      );
    }

    res.json({
      message: 'If a CardiRide account exists for that Mapúa email, a 6-digit password reset code has been sent.',
      ...(!env.isProduction ? { devOtp: otpCode } : {}),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/reset-password
 * Verifies the 6-digit reset OTP (required in production), updates password, and revokes prior JWTs.
 */
router.post('/reset-password', authStrictLimiter, async (req, res, next) => {
  try {
    const body = resetPasswordSchema.parse(req.body);
    const normalizedEmail = body.email.trim().toLowerCase();

    const existing = await query<{
      id: string;
      password_reset_otp_hash: string | null;
      password_reset_expires_at: string | null;
      password_reset_attempts: number;
    }>(
      `SELECT id, password_reset_otp_hash, password_reset_expires_at,
              COALESCE(password_reset_attempts, 0) AS password_reset_attempts
       FROM users WHERE LOWER(email) = $1`,
      [normalizedEmail]
    );

    if (existing.rowCount === 0) {
      throw new AppError(400, 'INVALID_RESET_CODE', 'Reset code is invalid or has expired.');
    }

    const row = existing.rows[0];

    if (!env.allowDirectPasswordReset) {
      if (!body.otp) {
        throw new AppError(
          400,
          'RESET_OTP_REQUIRED',
          'Enter the 6-digit password reset code sent to your Mapúa email.'
        );
      }
      if (Number(row.password_reset_attempts) >= MAX_OTP_ATTEMPTS) {
        throw new AppError(
          429,
          'RESET_OTP_LOCKED',
          'Too many incorrect attempts. Please request a new password reset code.'
        );
      }
      const notExpired =
        row.password_reset_expires_at &&
        new Date(row.password_reset_expires_at).getTime() > Date.now();
      if (!notExpired || row.password_reset_otp_hash !== hashCode(body.otp)) {
        await query(
          `UPDATE users
           SET password_reset_attempts = COALESCE(password_reset_attempts, 0) + 1
           WHERE id = $1`,
          [row.id]
        );
        throw new AppError(400, 'INVALID_RESET_CODE', 'Reset code is invalid or has expired.');
      }
    }

    const nextHash = await bcrypt.hash(body.newPassword, 10);
    await query(
      `UPDATE users
       SET password_hash = $1,
           password_reset_otp_hash = NULL,
           password_reset_expires_at = NULL,
           password_reset_attempts = 0,
           token_version = COALESCE(token_version, 0) + 1
       WHERE id = $2`,
      [nextHash, row.id]
    );

    res.json({
      message: 'Password updated! All previous sessions were signed out. You can now sign in with your new password.',
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/change-password
 * Authenticated self-service password change from Profile Settings.
 */
router.post('/change-password', requireAuth, authStrictLimiter, async (req, res, next) => {
  try {
    const body = changePasswordSchema.parse(req.body);

    const existing = await query<{
      id: string;
      email: string;
      university_role: string;
      password_hash: string;
    }>(
      'SELECT id, email, university_role, password_hash FROM users WHERE id = $1',
      [req.user!.id]
    );

    if (existing.rowCount === 0) {
      throw new AppError(404, 'ACCOUNT_NOT_FOUND', 'Account not found.');
    }

    const row = existing.rows[0];
    const match = await bcrypt.compare(body.currentPassword, row.password_hash);
    if (!match) {
      throw new AppError(400, 'INCORRECT_PASSWORD', 'Your current password is incorrect.');
    }

    const nextHash = await bcrypt.hash(body.newPassword, 10);
    const updated = await query<{ token_version: number }>(
      `UPDATE users
       SET password_hash = $1,
           token_version = COALESCE(token_version, 0) + 1
       WHERE id = $2
       RETURNING token_version`,
      [nextHash, row.id]
    );

    const token = signSessionToken({
      id: row.id,
      email: row.email,
      university_role: row.university_role,
      token_version: updated.rows[0].token_version,
    });

    res.json({
      message: 'Password updated! Other active sessions have been signed out.',
      token,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/login', authStrictLimiter, async (req, res, next) => {
  try {
    const body = loginSchema.parse(req.body);
    const normalizedEmail = body.email.trim().toLowerCase();

    const result = await query(
      `SELECT password_hash, COALESCE(token_version, 0) AS token_version, ${USER_PUBLIC_COLUMNS}
       FROM users
       WHERE LOWER(email) = $1`,
      [normalizedEmail]
    );

    if (result.rowCount === 0) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    }

    const user = result.rows[0];
    const passwordMatch = await bcrypt.compare(body.password, user.password_hash);
    if (!passwordMatch) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    }

    if (!user.email_verified && !env.allowVerificationSkip) {
      throw new AppError(
        403,
        'EMAIL_NOT_VERIFIED',
        'Please verify your Mapúa University email before signing in.'
      );
    }

    // Ensure configured ADMIN_EMAILS accounts stay synced with is_admin = TRUE
    const shouldBeAdmin = isAdminUser(user);
    if (shouldBeAdmin && !user.is_admin) {
      await query('UPDATE users SET is_admin = TRUE WHERE id = $1', [user.id]);
      user.is_admin = true;
    }

    const token = signSessionToken(user);
    const { password_hash: _omit, token_version: _tv, ...safeUser } = user;
    res.json({
      token,
      user: {
        ...safeUser,
        is_admin: shouldBeAdmin,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const result = await query(
      `SELECT ${USER_PUBLIC_COLUMNS}, created_at
       FROM users WHERE id = $1`,
      [req.user!.id]
    );

    const row = result.rows[0];
    res.json({
      user: row ? { ...row, is_admin: isAdminUser(row) } : null,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
