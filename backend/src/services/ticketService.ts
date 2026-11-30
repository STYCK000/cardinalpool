import { PoolClient } from 'pg';
import { AppError } from '../middleware/errorHandler';
import { TicketColor } from '../config/ticketTiers';

export type TicketTxType =
  | 'WELCOME_BONUS'
  | 'BOOKING_ESCROW'
  | 'TRIP_PAYOUT'
  | 'BOOKING_REFUND'
  | 'ADMIN_ADJUSTMENT'
  | 'PAYOUT_DISPENSED';

export async function applyTicketDelta(
  client: PoolClient,
  params: {
    userId: string;
    counterpartyId?: string | null;
    tripId?: string | null;
    bookingId?: string | null;
    txType: TicketTxType;
    ticketColor?: TicketColor | null;
    delta: number;
    description: string;
  }
): Promise<{ balanceAfter: number }> {
  const userRow = await client.query<{ ticket_balance: number }>(
    'SELECT ticket_balance FROM users WHERE id = $1 FOR UPDATE',
    [params.userId]
  );

  if (userRow.rowCount === 0) {
    throw new AppError(404, 'USER_NOT_FOUND', 'Account not found for ticket transaction.');
  }

  const currentBalance = userRow.rows[0].ticket_balance;
  const balanceAfter = currentBalance + params.delta;

  if (balanceAfter < 0) {
    throw new AppError(
      400,
      'INSUFFICIENT_TICKETS',
      `Insufficient Cardinal Tickets. Available: ${currentBalance}, required: ${Math.abs(params.delta)}.`
    );
  }

  await client.query('UPDATE users SET ticket_balance = $1 WHERE id = $2', [
    balanceAfter,
    params.userId,
  ]);

  await client.query(
    `INSERT INTO ticket_transactions (
       user_id, counterparty_id, trip_id, booking_id, tx_type, ticket_color, amount, balance_after, description
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      params.userId,
      params.counterpartyId ?? null,
      params.tripId ?? null,
      params.bookingId ?? null,
      params.txType,
      params.ticketColor ?? null,
      params.delta,
      balanceAfter,
      params.description,
    ]
  );

  return { balanceAfter };
}
