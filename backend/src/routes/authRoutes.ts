import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { query, withTransaction } from '../config/db';
import { env } from '../config/env';
import { STARTING_TICKET_BALANCE } from '../config/constants';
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

    const isAdmin = emailCheck.inferredRole === 'FACULTY';
    const normalizedEmail = body.email.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(body.password, 10);
    const verificationToken = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const requireVerify = process.env.REQUIRE_EMAIL_VERIFICATION === 'true';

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
           verification_token, verification_token_expires_at, ticket_balance,
           vehicle_make, vehicle_model, vehicle_color, vehicle_plate_number, vehicle_seat_capacity
         ) VALUES (
           $1, $2, $3, $4, $5,
           $6, $7, $8, $9, ${requireVerify ? 'FALSE' : 'TRUE'},
           $10, $11, $12,
           $13, $14, $15, $16, $17
         )
         RETURNING id, email, full_name, university_role, department, university_id_number,
                   active_mode, can_drive, is_admin, email_verified, ticket_balance`,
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
        })
      : { verificationUrl: '', delivered: false };

    res.status(201).json({
      message: requireVerify
        ? 'Registration successful! Please verify your Mapúa University email before signing in.'
        : 'Registration successful! You can now sign in to CardiRide.',
      user: createdUser,
      ...(requireVerify && env.nodeEnv !== 'production' ? { devVerificationUrl: mailResult.verificationUrl } : {}),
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
           verification_token_expires_at = NULL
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

router.post('/login', async (req, res, next) => {
  try {
    const body = loginSchema.parse(req.body);
    const normalizedEmail = body.email.trim().toLowerCase();

    const result = await query(
      `SELECT id, email, password_hash, full_name, university_role, department,
              university_id_number, active_mode, can_drive, is_admin, email_verified, ticket_balance,
              vehicle_make, vehicle_model, vehicle_color, vehicle_plate_number, vehicle_seat_capacity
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
        is_admin: Boolean(safeUser.is_admin || safeUser.university_role === 'FACULTY'),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const result = await query(
      `SELECT id, email, full_name, university_role, department, university_id_number,
              active_mode, can_drive, is_admin, email_verified, ticket_balance,
              vehicle_make, vehicle_model, vehicle_color, vehicle_plate_number, vehicle_seat_capacity,
              created_at
       FROM users WHERE id = $1`,
      [req.user!.id]
    );

    const row = result.rows[0];
    res.json({
      user: row
        ? { ...row, is_admin: Boolean(row.is_admin || row.university_role === 'FACULTY') }
        : null,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
