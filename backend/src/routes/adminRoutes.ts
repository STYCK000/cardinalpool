import { Router } from 'express';
import { query, withTransaction } from '../config/db';
import { requireAdmin, requireAuth } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { applyTicketDelta } from '../services/ticketService';

const router = Router();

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
    const result = await query(
      `UPDATE payout_requests
       SET status = 'VERIFIED', verified_by = $2, verified_at = NOW()
       WHERE id = $1 AND status = 'PENDING'
       RETURNING *`,
      [req.params.id, req.user!.id]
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
    const outcome = await withTransaction(async (client) => {
      const reqRes = await client.query(
        `SELECT pr.*, u.full_name AS driver_name, u.ticket_balance
         FROM payout_requests pr
         JOIN users u ON u.id = pr.driver_id
         WHERE pr.id = $1 AND pr.status IN ('PENDING', 'VERIFIED')
         FOR UPDATE OF pr`,
        [req.params.id]
      );

      if (reqRes.rowCount === 0) {
        throw new AppError(
          404,
          'PAYOUT_REQUEST_NOT_FOUND',
          'Open payout request not found or already dispensed.'
        );
      }

      const pr = reqRes.rows[0];
      const deductAmount = Math.min(Number(pr.total_tickets), Number(pr.ticket_balance));

      await client.query(
        `UPDATE bookings SET driver_redeemed = TRUE WHERE payout_request_id = $1`,
        [pr.id]
      );

      if (deductAmount > 0) {
        await applyTicketDelta(client, {
          userId: pr.driver_id,
          counterpartyId: req.user!.id,
          txType: 'PAYOUT_DISPENSED',
          delta: -deductAmount,
          description: `Cash payout dispensed (₱${Number(pr.total_cash_php).toLocaleString()}) — redeemed ${pr.green_count} Green, ${pr.blue_count} Blue, ${pr.gold_count} Gold ticket(s)`,
        });
      }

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
      message: `Dispensed ₱${Number(outcome.payoutRequest.total_cash_php).toLocaleString()} to ${outcome.driverName} and deducted redeemed tickets from their wallet.`,
      payoutRequest: outcome.payoutRequest,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
