import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { query } from '../config/db';
import { isAdminUser } from '../config/constants';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  universityRole: 'STUDENT' | 'FACULTY';
  activeMode: 'RIDER' | 'DRIVER';
  canDrive: boolean;
  driverVerified: boolean;
  campusIdVerified: boolean;
  isAdmin: boolean;
  emailVerified: boolean;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'UNAUTHORIZED', message: 'Missing or invalid Authorization header.' });
      return;
    }

    const token = authHeader.slice(7);
    const payload = jwt.verify(token, env.jwtSecret, {
      algorithms: ['HS256'],
    }) as { sub: string; tv?: number };

    const result = await query(
      `SELECT id, email, full_name, university_role, active_mode, can_drive, is_admin,
              email_verified, campus_id_verified, driver_verified, COALESCE(token_version, 0) AS token_version
       FROM users WHERE id = $1`,
      [payload.sub]
    );

    if (result.rowCount === 0) {
      res.status(401).json({ error: 'UNAUTHORIZED', message: 'User account not found.' });
      return;
    }

    const row = result.rows[0];
    // Reject sessions issued prior to the user's most recent password change/reset
    if (typeof payload.tv === 'number' && payload.tv !== Number(row.token_version ?? 0)) {
      res.status(401).json({
        error: 'SESSION_REVOKED',
        message: 'Your password was recently changed. Please sign in again.',
      });
      return;
    }

    if (!row.email_verified && !env.allowVerificationSkip) {
      res.status(403).json({
        error: 'EMAIL_NOT_VERIFIED',
        message: 'Please verify your Mapúa University institutional email before accessing CardiRide.',
      });
      return;
    }

    req.user = {
      id: row.id,
      email: row.email,
      fullName: row.full_name,
      universityRole: row.university_role,
      activeMode: row.active_mode,
      canDrive: Boolean(row.can_drive),
      driverVerified: Boolean(row.driver_verified),
      campusIdVerified: Boolean(row.campus_id_verified),
      isAdmin: isAdminUser(row),
      emailVerified: Boolean(row.email_verified),
    };

    next();
  } catch {
    res.status(401).json({ error: 'INVALID_TOKEN', message: 'Session expired or invalid session.' });
  }
}

export function requireDriverCapability(req: Request, res: Response, next: NextFunction): void {
  if (!req.user?.canDrive) {
    res.status(403).json({
      error: 'DRIVER_PROFILE_REQUIRED',
      message: 'Please add your vehicle information in Profile Settings before posting trips as a driver.',
    });
    return;
  }
  if (env.requireVerifiedDriverToPost && !req.user.driverVerified) {
    res.status(403).json({
      error: 'DRIVER_VERIFICATION_REQUIRED',
      message:
        "Submit your LTO Driver's License photo in Profile -> Verification Center and wait for admin approval before posting live trips.",
    });
    return;
  }
  next();
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.user?.isAdmin) {
    res.status(403).json({
      error: 'ADMIN_ACCESS_REQUIRED',
      message: 'Admin privileges are required to access this operation.',
    });
    return;
  }
  next();
}
