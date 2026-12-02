import { Router } from 'express';
import { z } from 'zod';
import { query } from '../config/db';
import { isAdminUser } from '../config/constants';
import { requireAuth } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { validateDocumentImageDataUrl } from '../utils/validation';

const router = Router();

const switchModeSchema = z.object({
  mode: z.enum(['RIDER', 'DRIVER']),
});

const submitVerificationSchema = z.object({
  verificationType: z.enum(['CAMPUS_ID', 'DRIVER_LICENSE']),
  documentNumber: z.string().trim().min(3, 'Enter a valid ID or license number.').max(80),
  documentImage: z.string().min(1, 'Please upload a clear photo of your ID or license.'),
});

const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(150).optional(),
  department: z.string().trim().min(2).max(150).optional(),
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

router.patch('/mode', requireAuth, async (req, res, next) => {
  try {
    const { mode } = switchModeSchema.parse(req.body);

    if (mode === 'DRIVER' && !req.user!.canDrive) {
      throw new AppError(
        400,
        'VEHICLE_INFO_REQUIRED',
        'Add your vehicle details in Profile Settings before switching to Driver mode.'
      );
    }

    const result = await query(
      `UPDATE users SET active_mode = $1 WHERE id = $2
       RETURNING id, email, full_name, university_role, department, university_id_number,
                 active_mode, can_drive, is_admin, email_verified, campus_id_verified, driver_verified, ticket_balance,
                 vehicle_make, vehicle_model, vehicle_color, vehicle_plate_number, vehicle_seat_capacity`,
      [mode, req.user!.id]
    );

    const row = result.rows[0];
    res.json({
      user: { ...row, is_admin: isAdminUser(row) },
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/profile', requireAuth, async (req, res, next) => {
  try {
    const body = updateProfileSchema.parse(req.body);
    const nextPlate = body.vehicle?.plateNumber?.trim().toUpperCase() ?? null;

    // If a verified driver changes their registered license plate, require re-verification
    const currentRes = await query<{ vehicle_plate_number: string | null; driver_verified: boolean }>(
      'SELECT vehicle_plate_number, driver_verified FROM users WHERE id = $1',
      [req.user!.id]
    );
    const prevPlate = currentRes.rows[0]?.vehicle_plate_number?.trim().toUpperCase() || null;
    const plateChanged = Boolean(nextPlate && prevPlate && nextPlate !== prevPlate);

    const result = await query(
      `UPDATE users
       SET full_name = COALESCE($1, full_name),
           department = COALESCE($2, department),
           can_drive = CASE WHEN $3::boolean THEN TRUE ELSE can_drive END,
           driver_verified = CASE WHEN $4::boolean THEN FALSE ELSE driver_verified END,
           vehicle_make = COALESCE($5, vehicle_make),
           vehicle_model = COALESCE($6, vehicle_model),
           vehicle_color = COALESCE($7, vehicle_color),
           vehicle_plate_number = COALESCE($8, vehicle_plate_number),
           vehicle_seat_capacity = COALESCE($9, vehicle_seat_capacity)
       WHERE id = $10
       RETURNING id, email, full_name, university_role, department, university_id_number,
                 active_mode, can_drive, is_admin, email_verified, campus_id_verified, driver_verified, ticket_balance,
                 vehicle_make, vehicle_model, vehicle_color, vehicle_plate_number, vehicle_seat_capacity`,
      [
        body.fullName ?? null,
        body.department ?? null,
        Boolean(body.vehicle),
        plateChanged,
        body.vehicle?.make ?? null,
        body.vehicle?.model ?? null,
        body.vehicle?.color ?? null,
        nextPlate,
        body.vehicle?.seatCapacity ?? null,
        req.user!.id,
      ]
    );

    const row = result.rows[0];
    res.json({
      user: { ...row, is_admin: isAdminUser(row) },
      plateReverificationRequired: plateChanged,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/verifications', requireAuth, async (req, res, next) => {
  try {
    const result = await query(
      `SELECT vr.id, vr.verification_type, vr.document_number,
              (vr.document_image IS NOT NULL) AS has_document_image,
              vr.status, vr.rejection_reason, vr.reviewed_at, vr.created_at,
              r.full_name AS reviewed_by_name
       FROM verification_requests vr
       LEFT JOIN users r ON r.id = vr.reviewed_by
       WHERE vr.user_id = $1
       ORDER BY vr.created_at DESC
       LIMIT 20`,
      [req.user!.id]
    );
    res.json({ requests: result.rows });
  } catch (err) {
    next(err);
  }
});

router.post('/verifications', requireAuth, async (req, res, next) => {
  try {
    const body = submitVerificationSchema.parse(req.body);

    const imageCheck = validateDocumentImageDataUrl(body.documentImage);
    if (!imageCheck.valid) {
      throw new AppError(400, 'INVALID_DOCUMENT_IMAGE', imageCheck.reason || 'Invalid image upload.');
    }

    if (
      (body.verificationType === 'CAMPUS_ID' && req.user!.campusIdVerified) ||
      (body.verificationType === 'DRIVER_LICENSE' && req.user!.driverVerified)
    ) {
      throw new AppError(
        409,
        'ALREADY_VERIFIED',
        body.verificationType === 'CAMPUS_ID'
          ? 'Your Mapúa Campus ID is already verified.'
          : "Your driver's license is already verified."
      );
    }

    const existingPending = await query(
      `SELECT id FROM verification_requests
       WHERE user_id = $1 AND verification_type = $2 AND status = 'PENDING'
       LIMIT 1`,
      [req.user!.id, body.verificationType]
    );
    if ((existingPending.rowCount ?? 0) > 0) {
      throw new AppError(
        409,
        'VERIFICATION_ALREADY_PENDING',
        'You already have a pending verification request of this type.'
      );
    }

    const inserted = await query(
      `INSERT INTO verification_requests (user_id, verification_type, document_number, document_image, status)
       VALUES ($1, $2, $3, $4, 'PENDING')
       RETURNING id, verification_type, document_number, (document_image IS NOT NULL) AS has_document_image, status, created_at`,
      [req.user!.id, body.verificationType, body.documentNumber, body.documentImage]
    );

    res.status(201).json({
      message:
        body.verificationType === 'CAMPUS_ID'
          ? 'Mapúa ID verification submitted! An admin will review it shortly.'
          : "Driver's license verification submitted! An admin will review it shortly.",
      request: inserted.rows[0],
    });
  } catch (err) {
    next(err);
  }
});

export default router;
