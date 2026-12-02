import { Router } from 'express';
import { z } from 'zod';
import { query } from '../config/db';
import { requireAdmin, requireAuth } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { assertUuidParam } from '../utils/validation';

const router = Router();

const createReportSchema = z.object({
  category: z.enum([
    'SAFETY',
    'LOST_ITEM',
    'TICKET_ISSUE',
    'DRIVER_CONCERN',
    'ACCOUNT_ERASURE',
    'TECHNICAL',
    'OTHER',
  ]),
  tripId: z.string().uuid().optional().nullable(),
  details: z
    .string()
    .trim()
    .min(10, 'Please include at least 10 characters describing what happened.')
    .max(1500, 'Report details cannot exceed 1,500 characters.'),
});

const updateReportSchema = z.object({
  status: z.enum(['OPEN', 'IN_REVIEW', 'RESOLVED']),
  adminNotes: z.string().trim().max(500).optional(),
});

/**
 * POST /api/support/reports
 * Persists rider/driver safety, lost-item, ticket, or RA 10173 data-erasure reports in PostgreSQL.
 */
router.post('/reports', requireAuth, async (req, res, next) => {
  try {
    const body = createReportSchema.parse(req.body);

    const inserted = await query(
      `INSERT INTO support_reports (user_id, trip_id, category, details, status)
       VALUES ($1, $2, $3, $4, 'OPEN')
       RETURNING id, user_id, trip_id, category, details, status, created_at`,
      [req.user!.id, body.tripId ?? null, body.category, body.details]
    );

    const report = inserted.rows[0];
    const refCode = `CR-${String(report.id).slice(0, 8).toUpperCase()}`;

    res.status(201).json({
      message: `Report ${refCode} received! Mapúa CardiRide support has logged your request.`,
      referenceCode: refCode,
      report,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/support/reports/me
 * Lists the current user's submitted support & safety reports.
 */
router.get('/reports/me', requireAuth, async (req, res, next) => {
  try {
    const result = await query(
      `SELECT id, trip_id, category, details, status, admin_notes, created_at, resolved_at
       FROM support_reports
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT 25`,
      [req.user!.id]
    );
    res.json({ reports: result.rows });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/support/admin/reports
 * Admin inbox of all user-submitted safety, lost-item, and data-erasure reports.
 */
router.get('/admin/reports', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const statusFilter =
      typeof req.query.status === 'string' &&
      ['OPEN', 'IN_REVIEW', 'RESOLVED'].includes(req.query.status)
        ? req.query.status
        : null;

    const result = await query(
      `SELECT sr.id, sr.user_id, sr.trip_id, sr.category, sr.details, sr.status,
              sr.admin_notes, sr.created_at, sr.resolved_at,
              u.full_name AS reporter_name, u.email AS reporter_email,
              u.university_id_number AS reporter_university_id
       FROM support_reports sr
       JOIN users u ON u.id = sr.user_id
       WHERE ($1::text IS NULL OR sr.status = $1)
       ORDER BY CASE sr.status WHEN 'OPEN' THEN 0 WHEN 'IN_REVIEW' THEN 1 ELSE 2 END,
                sr.created_at DESC
       LIMIT 100`,
      [statusFilter]
    );

    res.json({ reports: result.rows });
  } catch (err) {
    next(err);
  }
});

/**
 * PATCH /api/support/admin/reports/:id
 * Marks a support/safety report as IN_REVIEW or RESOLVED with optional admin notes.
 */
router.patch('/admin/reports/:id', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const reportId = assertUuidParam(req.params.id, 'report ID');
    const body = updateReportSchema.parse(req.body);

    const updated = await query(
      `UPDATE support_reports
       SET status = $1,
           admin_notes = COALESCE($2, admin_notes),
           resolved_by = CASE WHEN $1 = 'RESOLVED' THEN $3 ELSE resolved_by END,
           resolved_at = CASE WHEN $1 = 'RESOLVED' THEN NOW() ELSE NULL END
       WHERE id = $4
       RETURNING id, status, admin_notes, resolved_at`,
      [body.status, body.adminNotes ?? null, req.user!.id, reportId]
    );

    if (updated.rowCount === 0) {
      throw new AppError(404, 'REPORT_NOT_FOUND', 'Support report not found.');
    }

    res.json({
      message: `Report updated to ${body.status}.`,
      report: updated.rows[0],
    });
  } catch (err) {
    next(err);
  }
});

export default router;
