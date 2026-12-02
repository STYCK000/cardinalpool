import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../config/db';
import { requireAdmin, requireAuth } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { applyTicketDelta } from '../services/ticketService';
import { getIo } from '../sockets/trackingSocket';
import { assertUuidParam } from '../utils/validation';

const router = Router();

const grantTicketsSchema = z.object({
  userId: z.string().uuid().optional(),
  email: z.string().email().optional(),
  amount: z.number().int().refine((n) => n !== 0 && n >= -500 && n <= 1000, {
    message: 'Amount must be a non-zero integer between -500 and 1000.',
  }),
  reason: z.string().trim().max(240).optional(),
});

router.get('/payout-requests', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const statusFilter = req.query.status as string | undefined;
    const params: unknown[] = [];
    let where = '';

    if (statusFilter && ['PENDING', 'VERIFIED', 'DISPENSED'].includes(statusFilter)) {
      params.push(statusFilter);
      where = 'WHERE pr.status = $1';
    }

    const result = await query(
      `SELECT pr.*,
              d.full_name AS driver_name,
              d.email AS driver_email,
              d.university_id_number AS driver_university_id,
              d.vehicle_plate_number,
              d.ticket_balance AS driver_current_balance,
              v.full_name AS verified_by_name,
              dp.full_name AS dispensed_by_name
       FROM payout_requests pr
       JOIN users d ON d.id = pr.driver_id
       LEFT JOIN users v ON v.id = pr.verified_by
       LEFT JOIN users dp ON dp.id = pr.dispensed_by
       ${where}
       ORDER BY
         CASE pr.status WHEN 'PENDING' THEN 1 WHEN 'VERIFIED' THEN 2 ELSE 3 END ASC,
         pr.created_at DESC
       LIMIT 200`,
      params
    );

    const summary = result.rows.reduce(
      (acc, row) => {
        if (row.status === 'PENDING') {
          acc.pendingCount += 1;
          acc.pendingCashPhp += Number(row.total_cash_php || 0);
        } else if (row.status === 'VERIFIED') {
          acc.verifiedCount += 1;
          acc.verifiedCashPhp += Number(row.total_cash_php || 0);
        } else if (row.status === 'DISPENSED') {
          acc.dispensedCount += 1;
          acc.dispensedCashPhp += Number(row.total_cash_php || 0);
        }
        return acc;
      },
      {
        pendingCount: 0,
        pendingCashPhp: 0,
        verifiedCount: 0,
        verifiedCashPhp: 0,
        dispensedCount: 0,
        dispensedCashPhp: 0,
      }
    );

    res.json({ payoutRequests: result.rows, summary });
  } catch (err) {
    next(err);
  }
});

router.post('/payout-requests/:id/verify', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const payoutId = assertUuidParam(req.params.id, 'payout request ID');
    const result = await query(
      `UPDATE payout_requests
       SET status = 'VERIFIED', verified_by = $2, verified_at = NOW()
       WHERE id = $1 AND status = 'PENDING'
       RETURNING *`,
      [payoutId, req.user!.id]
    );

    if (result.rowCount === 0) {
      throw new AppError(400, 'CANNOT_VERIFY', 'Pending payout request not found or already verified.');
    }

    res.json({
      message: 'Ticket counts verified! Ready for cash dispensing.',
      payoutRequest: result.rows[0],
    });
  } catch (err) {
    next(err);
  }
});

router.post('/payout-requests/:id/dispense', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const payoutId = assertUuidParam(req.params.id, 'payout request ID');

    const outcome = await withTransaction(async (client) => {
      // Lock both payout request AND driver row atomically
      const reqRes = await client.query(
        `SELECT pr.*, u.full_name AS driver_name, u.ticket_balance
         FROM payout_requests pr
         JOIN users u ON u.id = pr.driver_id
         WHERE pr.id = $1 AND pr.status IN ('PENDING', 'VERIFIED')
         FOR UPDATE OF pr, u`,
        [payoutId]
      );

      if (reqRes.rowCount === 0) {
        throw new AppError(
          404,
          'PAYOUT_REQUEST_NOT_FOUND',
          'Open payout request not found or already dispensed.'
        );
      }

      const pr = reqRes.rows[0];
      const alreadyReservedOnRequest = pr.notes === 'TICKETS_RESERVED_ON_REQUEST';

      // For legacy pre-update requests where tickets were not reserved on creation, require full balance
      if (!alreadyReservedOnRequest) {
        const requiredTickets = Number(pr.total_tickets);
        const currentBalance = Number(pr.ticket_balance);
        if (currentBalance < requiredTickets) {
          throw new AppError(
            400,
            'INSUFFICIENT_DRIVER_BALANCE',
            `Driver only has ${currentBalance} tickets remaining (needs ${requiredTickets} to dispense this legacy payout).`
          );
        }
        await applyTicketDelta(client, {
          userId: pr.driver_id,
          counterpartyId: req.user!.id,
          txType: 'PAYOUT_DISPENSED',
          delta: -requiredTickets,
          description: `Cash payout dispensed (₱${Number(pr.total_cash_php).toLocaleString()}) — redeemed ${pr.green_count} Green, ${pr.blue_count} Blue, ${pr.gold_count} Gold ticket(s)`,
        });
      }

      await client.query(
        `UPDATE bookings SET driver_redeemed = TRUE WHERE payout_request_id = $1`,
        [pr.id]
      );

      const updated = await client.query(
        `UPDATE payout_requests
         SET status = 'DISPENSED',
             verified_by = COALESCE(verified_by, $2),
             verified_at = COALESCE(verified_at, NOW()),
             dispensed_by = $2,
             dispensed_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [pr.id, req.user!.id]
      );

      return { payoutRequest: updated.rows[0], driverName: pr.driver_name };
    });

    res.json({
      message: `Dispensed ₱${Number(outcome.payoutRequest.total_cash_php).toLocaleString()} to ${outcome.driverName}.`,
      payoutRequest: outcome.payoutRequest,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/users', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim().toLowerCase();
    const params: unknown[] = [];
    let where = '';
    if (q) {
      params.push(`%${q}%`);
      where = `WHERE LOWER(email) LIKE $1 OR LOWER(full_name) LIKE $1 OR LOWER(university_id_number) LIKE $1`;
    }

    const result = await query(
      `SELECT id, email, full_name, university_role, university_id_number, department,
              active_mode, can_drive, is_admin, ticket_balance
       FROM users
       ${where}
       ORDER BY full_name ASC
       LIMIT 50`,
      params
    );

    res.json({ users: result.rows });
  } catch (err) {
    next(err);
  }
});

router.post('/grant-tickets', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const body = grantTicketsSchema.parse(req.body);
    if (!body.userId && !body.email) {
      throw new AppError(400, 'TARGET_USER_REQUIRED', 'Select a user or provide an email address.');
    }

    const outcome = await withTransaction(async (client) => {
      const targetRes = body.userId
        ? await client.query('SELECT id, full_name, email, ticket_balance FROM users WHERE id = $1', [
            body.userId,
          ])
        : await client.query(
            'SELECT id, full_name, email, ticket_balance FROM users WHERE LOWER(email) = $1',
            [body.email!.trim().toLowerCase()]
          );

      if (targetRes.rowCount === 0) {
        throw new AppError(404, 'USER_NOT_FOUND', 'Mapúa user account not found.');
      }

      const target = targetRes.rows[0];
      const desc =
        body.reason ||
        (body.amount > 0
          ? `Admin ticket grant (+${body.amount} tickets) by ${req.user!.fullName}`
          : `Admin ticket adjustment (${body.amount} tickets) by ${req.user!.fullName}`);

      const wallet = await applyTicketDelta(client, {
        userId: target.id,
        counterpartyId: req.user!.id,
        txType: 'ADMIN_ADJUSTMENT',
        delta: body.amount,
        description: desc,
      });

      return {
        userId: target.id,
        fullName: target.full_name,
        email: target.email,
        balanceAfter: wallet.balanceAfter,
      };
    });

    res.json({
      message: `${body.amount > 0 ? 'Granted' : 'Adjusted'} ${Math.abs(body.amount)} tickets for ${outcome.fullName}. New balance: ${outcome.balanceAfter}.`,
      ...outcome,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/admin/verifications
 * Returns metadata ONLY (omits inline base64 document_image to prevent 500MB OOM responses).
 * Individual document photos are loaded on demand via GET /api/admin/verifications/:id/image.
 */
router.get('/verifications', requireAuth, requireAdmin, async (_req, res, next) => {
  try {
    const result = await query(
      `SELECT vr.id, vr.user_id, vr.verification_type, vr.document_number,
              (vr.document_image IS NOT NULL AND LENGTH(vr.document_image) > 0) AS has_document_image,
              vr.status, vr.rejection_reason, vr.reviewed_at, vr.created_at,
              u.full_name AS user_name, u.email AS user_email, u.university_role,
              u.university_id_number, u.vehicle_make, u.vehicle_model, u.vehicle_plate_number,
              r.full_name AS reviewed_by_name
       FROM verification_requests vr
       JOIN users u ON u.id = vr.user_id
       LEFT JOIN users r ON r.id = vr.reviewed_by
       ORDER BY
         CASE vr.status WHEN 'PENDING' THEN 1 WHEN 'VERIFIED' THEN 2 ELSE 3 END ASC,
         vr.created_at DESC
       LIMIT 200`
    );

    const summary = result.rows.reduce(
      (acc, row) => {
        if (row.status === 'PENDING') acc.pendingCount += 1;
        else if (row.status === 'VERIFIED') acc.verifiedCount += 1;
        else acc.rejectedCount += 1;
        return acc;
      },
      { pendingCount: 0, verifiedCount: 0, rejectedCount: 0 }
    );

    res.json({ requests: result.rows, summary });
  } catch (err) {
    next(err);
  }
});

router.get('/verifications/:id/image', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const verificationId = assertUuidParam(req.params.id, 'verification request ID');
    const result = await query<{ document_image: string | null }>(
      'SELECT document_image FROM verification_requests WHERE id = $1',
      [verificationId]
    );

    if (result.rowCount === 0 || !result.rows[0].document_image) {
      throw new AppError(404, 'DOCUMENT_IMAGE_NOT_FOUND', 'No uploaded document image found for this request.');
    }

    res.json({ documentImage: result.rows[0].document_image });
  } catch (err) {
    next(err);
  }
});

router.post('/verifications/:id/approve', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const verificationId = assertUuidParam(req.params.id, 'verification request ID');

    const outcome = await withTransaction(async (client) => {
      const reqRes = await client.query(
        `SELECT vr.*, u.full_name AS user_name
         FROM verification_requests vr
         JOIN users u ON u.id = vr.user_id
         WHERE vr.id = $1 AND vr.status = 'PENDING'
         FOR UPDATE OF vr`,
        [verificationId]
      );

      if (reqRes.rowCount === 0) {
        throw new AppError(404, 'VERIFICATION_NOT_FOUND', 'Pending verification request not found.');
      }

      const vr = reqRes.rows[0];
      await client.query(
        `UPDATE verification_requests
         SET status = 'VERIFIED', reviewed_by = $2, reviewed_at = NOW(), rejection_reason = NULL
         WHERE id = $1`,
        [vr.id, req.user!.id]
      );

      if (vr.verification_type === 'CAMPUS_ID') {
        await client.query('UPDATE users SET campus_id_verified = TRUE WHERE id = $1', [vr.user_id]);
      } else {
        await client.query('UPDATE users SET driver_verified = TRUE WHERE id = $1', [vr.user_id]);
      }

      return vr;
    });

    const io = getIo();
    if (io) {
      io.to(`user:${outcome.user_id}`).emit('user:verified', {
        verificationType: outcome.verification_type,
        status: 'VERIFIED',
      });
    }

    res.json({
      message: `Approved ${outcome.verification_type === 'CAMPUS_ID' ? 'Mapúa ID' : "Driver's License"} verification for ${outcome.user_name}.`,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/verifications/:id/reject', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const verificationId = assertUuidParam(req.params.id, 'verification request ID');
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 240) : null;
    const result = await query(
      `UPDATE verification_requests
       SET status = 'REJECTED', reviewed_by = $2, reviewed_at = NOW(), rejection_reason = $3
       WHERE id = $1 AND status = 'PENDING'
       RETURNING user_id, verification_type`,
      [verificationId, req.user!.id, reason || 'Document details could not be verified.']
    );

    if (result.rowCount === 0) {
      throw new AppError(404, 'VERIFICATION_NOT_FOUND', 'Pending verification request not found.');
    }

    const row = result.rows[0];
    const io = getIo();
    if (io) {
      io.to(`user:${row.user_id}`).emit('user:verified', {
        verificationType: row.verification_type,
        status: 'REJECTED',
      });
    }

    res.json({ message: 'Verification request marked as rejected.' });
  } catch (err) {
    next(err);
  }
});

export default router;
