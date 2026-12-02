import { Router } from 'express';
import { query, withTransaction } from '../config/db';
import { TICKET_TIERS, TicketColor, getTicketTierByColor } from '../config/ticketTiers';
import { requireAuth } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { applyTicketDelta } from '../services/ticketService';

const router = Router();

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.id;

    const [
      userRes,
      escrowRes,
      summaryRes,
      historyRes,
      unredeemedRes,
      payoutReqRes,
      tripHistoryRes,
    ] = await Promise.all([
      query('SELECT ticket_balance, full_name, can_drive FROM users WHERE id = $1', [userId]),
      query(
        `SELECT COALESCE(SUM(tickets_escrowed), 0)::int AS held_tickets
         FROM bookings
         WHERE rider_id = $1 AND status IN ('CONFIRMED', 'BOARDED')`,
        [userId]
      ),
      query(
        `SELECT
           COALESCE(SUM(CASE WHEN amount > 0 THEN amount ELSE 0 END), 0)::int AS total_earned,
           COALESCE(SUM(CASE WHEN amount < 0 THEN ABS(amount) ELSE 0 END), 0)::int AS total_spent
         FROM ticket_transactions
         WHERE user_id = $1`,
        [userId]
      ),
      query(
        `SELECT tx.id, tx.tx_type, tx.ticket_color, tx.amount, tx.balance_after, tx.description, tx.created_at,
                tx.trip_id, tx.booking_id,
                cp.full_name AS counterparty_name,
                b.distance_km,
                b.payout_php,
                p.label AS pickup_label,
                p.address AS pickup_address,
                t.destination_name,
                t.trip_direction,
                pr.status AS payout_status
         FROM ticket_transactions tx
         LEFT JOIN users cp ON cp.id = tx.counterparty_id
         LEFT JOIN bookings b ON b.id = tx.booking_id
         LEFT JOIN pickup_points p ON p.id = b.pickup_point_id
         LEFT JOIN trips t ON t.id = tx.trip_id
         LEFT JOIN payout_requests pr ON pr.id = b.payout_request_id
         WHERE tx.user_id = $1
         ORDER BY tx.created_at DESC
         LIMIT 150`,
        [userId]
      ),
      query(
        `SELECT b.ticket_color,
                COALESCE(SUM(b.seats_booked), 0)::int AS ticket_count,
                COALESCE(SUM(b.tickets_escrowed), 0)::int AS total_ticket_credits,
                COALESCE(SUM(b.payout_php), 0)::int AS total_cash_php
         FROM bookings b
         JOIN trips t ON t.id = b.trip_id
         WHERE t.driver_id = $1
           AND b.status = 'COMPLETED'
           AND b.driver_redeemed = FALSE
           AND b.payout_request_id IS NULL
         GROUP BY b.ticket_color`,
        [userId]
      ),
      query(
        `SELECT pr.*, u.full_name AS driver_name
         FROM payout_requests pr
         JOIN users u ON u.id = pr.driver_id
         WHERE pr.driver_id = $1
         ORDER BY pr.created_at DESC
         LIMIT 50`,
        [userId]
      ),
      query(
        `SELECT b.id AS booking_id,
                b.trip_id,
                CASE WHEN t.driver_id = $1 THEN 'DRIVER' ELSE 'RIDER' END AS my_role,
                p.label AS pickup_label,
                p.address AS pickup_address,
                t.origin_name,
                t.destination_name,
                t.trip_direction,
                t.departure_time,
                b.distance_km,
                b.ticket_color,
                b.seats_booked,
                b.tickets_escrowed,
                b.payout_php,
                b.status AS booking_status,
                b.driver_redeemed,
                pr.status AS payout_status,
                CASE WHEN t.driver_id = $1 THEN ru.full_name ELSE du.full_name END AS counterparty_name
         FROM bookings b
         JOIN trips t ON t.id = b.trip_id
         JOIN pickup_points p ON p.id = b.pickup_point_id
         JOIN users ru ON ru.id = b.rider_id
         JOIN users du ON du.id = t.driver_id
         LEFT JOIN payout_requests pr ON pr.id = b.payout_request_id
         WHERE b.rider_id = $1 OR t.driver_id = $1
         ORDER BY t.departure_time DESC
         LIMIT 100`,
        [userId]
      ),
    ]);

    const colorMap = new Map<
      TicketColor,
      { ticketCount: number; totalTicketCredits: number; totalCashPhp: number }
    >();
    for (const row of unredeemedRes.rows) {
      colorMap.set(row.ticket_color as TicketColor, {
        ticketCount: row.ticket_count,
        totalTicketCredits: row.total_ticket_credits,
        totalCashPhp: row.total_cash_php,
      });
    }

    const driverTicketBreakdown = TICKET_TIERS.map((tier) => {
      const entry = colorMap.get(tier.color);
      const count = entry?.ticketCount ?? 0;
      const ticketCredits = entry?.totalTicketCredits ?? 0;
      const cashPhp = entry?.totalCashPhp ?? count * tier.payoutPhp;
      return {
        color: tier.color,
        name: tier.name,
        label: tier.label,
        distanceBracket: tier.distanceBracket,
        unitTicketCost: tier.ticketCost,
        unitPayoutPhp: tier.payoutPhp,
        count,
        ticketCredits,
        cashPhp,
      };
    });

    const readyToDispenseCashPhp = driverTicketBreakdown.reduce((sum, r) => sum + r.cashPhp, 0);
    const readyToTurnInCards = driverTicketBreakdown.reduce((sum, r) => sum + r.count, 0);
    const readyToTurnInCredits = driverTicketBreakdown.reduce((sum, r) => sum + r.ticketCredits, 0);

    res.json({
      ticketBalance: userRes.rows[0]?.ticket_balance ?? 0,
      heldTickets: escrowRes.rows[0]?.held_tickets ?? 0,
      totalEarned: summaryRes.rows[0]?.total_earned ?? 0,
      totalSpent: summaryRes.rows[0]?.total_spent ?? 0,
      driverPayoutSummary: {
        driverName: userRes.rows[0]?.full_name ?? req.user!.fullName,
        readyToTurnInCards,
        readyToTurnInCredits,
        readyToDispenseCashPhp,
        breakdown: driverTicketBreakdown,
      },
      payoutRequests: payoutReqRes.rows,
      tripHistory: tripHistoryRes.rows,
      transactions: historyRes.rows,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/wallet/payout-requests
 * Atomically reserves and deducts redeemable tickets from the driver's wallet up front
 * so earned tickets cannot be spent as a Rider AND cashed out as PHP (closing double-spend).
 */
router.post('/payout-requests', requireAuth, async (req, res, next) => {
  try {
    const driverId = req.user!.id;

    const created = await withTransaction(async (client) => {
      // Lock driver balance row first to prevent concurrent rider spending during payout turn-in
      const userRes = await client.query<{ ticket_balance: number }>(
        'SELECT ticket_balance FROM users WHERE id = $1 FOR UPDATE',
        [driverId]
      );
      if (userRes.rowCount === 0) {
        throw new AppError(404, 'USER_NOT_FOUND', 'Driver account not found.');
      }
      const currentBalance = Number(userRes.rows[0].ticket_balance ?? 0);

      const bookingsRes = await client.query(
        `SELECT b.id, b.ticket_color, b.seats_booked, b.tickets_escrowed, b.payout_php
         FROM bookings b
         JOIN trips t ON t.id = b.trip_id
         WHERE t.driver_id = $1
           AND b.status = 'COMPLETED'
           AND b.driver_redeemed = FALSE
           AND b.payout_request_id IS NULL
         FOR UPDATE OF b`,
        [driverId]
      );

      if ((bookingsRes.rowCount ?? 0) === 0) {
        throw new AppError(
          400,
          'NO_REDEEMABLE_TICKETS',
          'You have no completed, unredeemed tickets available to turn in right now.'
        );
      }

      let greenCount = 0;
      let blueCount = 0;
      let goldCount = 0;
      let totalTickets = 0;
      let totalCashPhp = 0;

      for (const b of bookingsRes.rows) {
        const seats = Number(b.seats_booked || 1);
        const tier = getTicketTierByColor(b.ticket_color);
        if (b.ticket_color === 'GREEN') greenCount += seats;
        else if (b.ticket_color === 'BLUE') blueCount += seats;
        else if (b.ticket_color === 'GOLD') goldCount += seats;

        totalTickets += Number(b.tickets_escrowed || tier.ticketCost * seats);
        totalCashPhp += Number(b.payout_php || tier.payoutPhp * seats);
      }

      if (currentBalance < totalTickets) {
        throw new AppError(
          400,
          'INSUFFICIENT_TICKET_BALANCE_FOR_PAYOUT',
          `You need ${totalTickets} tickets in your wallet to turn in these completed rides, but you currently have ${currentBalance} (some earned tickets were spent on rides).`
        );
      }

      const totalTicketCards = greenCount + blueCount + goldCount;

      const reqRes = await client.query(
        `INSERT INTO payout_requests (
           driver_id, green_count, blue_count, gold_count,
           total_ticket_cards, total_tickets, total_cash_php, status, notes
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'PENDING', 'TICKETS_RESERVED_ON_REQUEST')
         RETURNING *`,
        [driverId, greenCount, blueCount, goldCount, totalTicketCards, totalTickets, totalCashPhp]
      );
      const payoutRequest = reqRes.rows[0];

      // Atomically deduct turned-in tickets right away so they cannot be double-spent
      await applyTicketDelta(client, {
        userId: driverId,
        txType: 'PAYOUT_DISPENSED',
        delta: -totalTickets,
        description: `Turned in ${totalTickets} Cardinal Tickets for cash payout (₱${totalCashPhp.toLocaleString()}) — ${greenCount} Green, ${blueCount} Blue, ${goldCount} Gold`,
      });

      const bookingIds = bookingsRes.rows.map((r) => r.id);
      await client.query(
        `UPDATE bookings SET payout_request_id = $1 WHERE id = ANY($2::uuid[])`,
        [payoutRequest.id, bookingIds]
      );

      return payoutRequest;
    });

    res.status(201).json({
      message: `Payout request submitted for ${created.total_ticket_cards} ride ticket(s) (₱${created.total_cash_php.toLocaleString()}). Tickets reserved — status: Pending verification.`,
      payoutRequest: created,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
