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
import { sendVerificationEmail, validateMapuaEmail } from '../services/emailService';

const router = Router();

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8, 'Password must be at least 8 characters.'),
  fullName: z.string().min(2).max(150),
  department: z.string().min(2).max(150),
  universityIdNumber: z.string().min(4).max(40),
  initialMode: z.enum(['RIDER', 'DRIVER']).default('RIDER'),
  vehicle: z
    .object({
      make: z.string().min(2).max(80),
      model: z.string().min(1).max(80),
      color: z.string().min(2).max(40),
      plateNumber: z.string().min(4).max(20),
      seatCapacity: z.number().int().min(1).max(8),
    })
    .optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const verifyOtpSchema = z.object({
  email: z.string().email(),
  otp: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit verification code.'),
});

const resendSchema = z.object({
  email: z.string().email(),
});

const directResetPasswordSchema = z.object({
  email: z.string().email(),
  newPassword: z.string().min(8, 'New password must be at least 8 characters.'),
});

function generateOtpCode(): string {
  return String(crypto.randomInt(100000, 1000000));
}

function hashCode(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

const USER_PUBLIC_COLUMNS = `id, email, full_name, university_role, department, university_id_number,
  active_mode, can_drive, is_admin, email_verified, campus_id_verified, driver_verified, ticket_balance,
  vehicle_make, vehicle_model, vehicle_color, vehicle_plate_number, vehicle_seat_capacity`;

router.post('/register', async (req, res, next) => {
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
    const isAdmin = isAdminUser({
      email: normalizedEmail,
      university_role: emailCheck.inferredRole,
    });
    const passwordHash = await bcrypt.hash(body.password, 10);
    const verificationToken = crypto.randomBytes(32).toString('hex');
    const otpCode = generateOtpCode();
    const otpHash = hashCode(otpCode);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const requireVerify = process.env.REQUIRE_EMAIL_VERIFICATION !== 'false';

    const createdUser = await withTransaction(async (client) => {
      const existing = await client.query(
        'SELECT id FROM users WHERE LOWER(email) = $1 OR university_id_number = $2',
        [normalizedEmail, body.universityIdNumber.trim()]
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
           verification_token, verification_token_expires_at, verification_otp_hash, verification_last_sent_at,
           ticket_balance,
           vehicle_make, vehicle_model, vehicle_color, vehicle_plate_number, vehicle_seat_capacity
         ) VALUES (
           $1, $2, $3, $4, $5,
           $6, $7, $8, $9, ${requireVerify ? 'FALSE' : 'TRUE'},
           $10, $11, $12, NOW(),
           $13,
           $14, $15, $16, $17, $18
         )
         RETURNING ${USER_PUBLIC_COLUMNS}`,
        [
          normalizedEmail,
          passwordHash,
          body.fullName.trim(),
          emailCheck.inferredRole,
          body.department.trim(),
          body.universityIdNumber.trim(),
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
        ? 'Account created! Enter the 6-digit verification code sent to your Mapúa email (or skip for now).'
        : 'Registration successful! You can now sign in to CardiRide.',
      requiresVerification: requireVerify,
      user: { ...createdUser, is_admin: isAdminUser(createdUser) },
      ...(requireVerify && env.nodeEnv !== 'production'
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
           verification_otp_hash = NULL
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

router.post('/verify-otp', async (req, res, next) => {
  try {
    const body = verifyOtpSchema.parse(req.body);
    const normalizedEmail = body.email.trim().toLowerCase();
    const otpHash = hashCode(body.otp);

    const result = await query(
      `UPDATE users
       SET email_verified = TRUE,
           verification_token = NULL,
           verification_token_expires_at = NULL,
           verification_otp_hash = NULL
       WHERE LOWER(email) = $1
         AND verification_otp_hash = $2
         AND verification_token_expires_at > NOW()
       RETURNING ${USER_PUBLIC_COLUMNS}`,
      [normalizedEmail, otpHash]
    );

    if (result.rowCount === 0) {
      throw new AppError(400, 'INVALID_OR_EXPIRED_OTP', 'Verification code is invalid or has expired.');
    }

    const user = result.rows[0];
    const token = jwt.sign(
      { sub: user.id, email: user.email, role: user.university_role },
      env.jwtSecret,
      { expiresIn: env.jwtExpiresIn as jwt.SignOptions['expiresIn'] }
    );

    res.json({
      message: 'Mapúa institutional email verified! Welcome to CardiRide.',
      token,
      user: { ...user, is_admin: isAdminUser(user) },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/resend-verification', async (req, res, next) => {
  try {
    const body = resendSchema.parse(req.body);
    const normalizedEmail = body.email.trim().toLowerCase();

    const userRes = await query(
      `SELECT id, email, full_name, email_verified, verification_last_sent_at
       FROM users WHERE LOWER(email) = $1`,
      [normalizedEmail]
    );

    if (userRes.rowCount === 0) {
      throw new AppError(404, 'ACCOUNT_NOT_FOUND', 'No CardiRide account found for that Mapúa email.');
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
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    await query(
      `UPDATE users
       SET verification_token = $1,
           verification_token_expires_at = $2,
           verification_otp_hash = $3,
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

    res.json({
      message: 'A new 6-digit verification code has been sent to your Mapúa email.',
      ...(env.nodeEnv !== 'production'
        ? { devVerificationUrl: mailResult.verificationUrl, devOtp: otpCode }
        : {}),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/skip-verification', async (req, res, next) => {
  try {
    if (process.env.ALLOW_VERIFICATION_SKIP === 'false') {
      throw new AppError(403, 'SKIP_DISABLED', 'Email verification cannot be skipped in this environment.');
    }

    const body = loginSchema.parse(req.body);
    const normalizedEmail = body.email.trim().toLowerCase();

    const result = await query(
      `SELECT password_hash, ${USER_PUBLIC_COLUMNS}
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

    const token = jwt.sign(
      { sub: user.id, email: user.email, role: user.university_role },
      env.jwtSecret,
      { expiresIn: env.jwtExpiresIn as jwt.SignOptions['expiresIn'] }
    );

    const { password_hash: _omit, ...safeUser } = user;
    res.json({
      message: 'Signed in (prototype skip). You can verify your Mapúa email anytime in Profile.',
      token,
      user: { ...safeUser, is_admin: isAdminUser(safeUser) },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/reset-password', async (req, res, next) => {
  try {
    if (process.env.ALLOW_DIRECT_PASSWORD_RESET === 'false') {
      throw new AppError(403, 'DIRECT_RESET_DISABLED', 'Direct password reset is disabled in this environment.');
    }

    const body = directResetPasswordSchema.parse(req.body);
    const normalizedEmail = body.email.trim().toLowerCase();

    const existing = await query('SELECT id FROM users WHERE LOWER(email) = $1', [normalizedEmail]);
    if (existing.rowCount === 0) {
      throw new AppError(404, 'ACCOUNT_NOT_FOUND', 'No CardiRide account found for that Mapúa email.');
    }

    const nextHash = await bcrypt.hash(body.newPassword, 10);
    await query('UPDATE users SET password_hash = $1 WHERE id = $2', [nextHash, existing.rows[0].id]);

    res.json({
      message: 'Password updated! You can now sign in with your new password.',
    });
  } catch (err) {
    next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const body = loginSchema.parse(req.body);
    const normalizedEmail = body.email.trim().toLowerCase();

    const result = await query(
      `SELECT password_hash, ${USER_PUBLIC_COLUMNS}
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

    if (!user.email_verified) {
      throw new AppError(
        403,
        'EMAIL_NOT_VERIFIED',
        'Please verify your Mapúa University email link before signing in.'
      );
    }

    const token = jwt.sign(
      { sub: user.id, email: user.email, role: user.university_role },
      env.jwtSecret,
      { expiresIn: env.jwtExpiresIn as jwt.SignOptions['expiresIn'] }
    );

    const { password_hash: _omit, ...safeUser } = user;
    res.json({
      token,
      user: {
        ...safeUser,
        is_admin: isAdminUser(safeUser),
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
      user: row
        ? { ...row, is_admin: isAdminUser(row) }
        : null,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
