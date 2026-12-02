import { Pool, PoolClient, QueryResult } from 'pg';
import { env } from './env';

export const pool = new Pool({
  connectionString: env.databaseUrl,
  max: 20,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  ...(env.pgSslEnabled
    ? { ssl: { rejectUnauthorized: env.pgSslRejectUnauthorized } }
    : {}),
});

pool.on('error', (err) => {
  console.error('[PostgreSQL] Unexpected idle client error:', err);
});

export async function query<T extends Record<string, any> = any>(
  text: string,
  params?: unknown[]
): Promise<QueryResult<T>> {
  return pool.query<T>(text, params);
}

/**
 * Executes a callback inside an ACID PostgreSQL transaction.
 * Safely rolls back without masking the original error if the DB connection dropped.
 */
export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let releaseErr: Error | undefined;
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rbErr) {
      releaseErr = rbErr instanceof Error ? rbErr : new Error(String(rbErr));
      console.error('[PostgreSQL] ROLLBACK failed:', rbErr);
    }
    throw error;
  } finally {
    client.release(releaseErr);
  }
}
