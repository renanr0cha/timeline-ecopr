import pg from 'pg';
import type { PoolClient, QueryResultRow } from 'pg';

// Return Postgres values in API-friendly shapes:
//   date    -> 'YYYY-MM-DD' string (pg's default builds a local-time JS Date)
//   numeric -> JS number (pg's default is a string)
//   int8    -> JS number (only counts and snapshot ids, far below 2^53)
pg.types.setTypeParser(pg.types.builtins.DATE, (value: string) => value);
pg.types.setTypeParser(pg.types.builtins.NUMERIC, (value: string) => Number(value));
pg.types.setTypeParser(pg.types.builtins.INT8, (value: string) => Number(value));

export type Pool = pg.Pool;
export type { PoolClient };

export interface PoolOptions {
  max?: number;
  applicationName?: string;
}

export function createPool(databaseUrl: string, options: PoolOptions = {}): pg.Pool {
  return new pg.Pool({
    connectionString: databaseUrl,
    // Small: the VPS is shared; the app does short queries only.
    max: options.max ?? 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 15_000,
    application_name: options.applicationName ?? 'timeline-ecopr-api',
  });
}

export interface TransactionOptions {
  /**
   * 'repeatable read': every statement sees the same snapshot of the data
   * (taken at the first statement), so several reads agree with each other.
   */
  isolation?: 'read committed' | 'repeatable read';
  readOnly?: boolean;
}

/** Run `fn` in a transaction on one client; rolls back on any error. */
export async function withTransaction<T>(
  pool: pg.Pool,
  fn: (client: PoolClient) => Promise<T>,
  options: TransactionOptions = {}
): Promise<T> {
  const client = await pool.connect();
  let broken = false;
  try {
    // Fixed strings only, never interpolated from input
    const isolation = options.isolation === 'repeatable read' ? ' isolation level repeatable read' : '';
    await client.query(`begin${isolation}${options.readOnly ? ' read only' : ''}`);
    const result = await fn(client);
    await client.query('commit');
    return result;
  } catch (error) {
    try {
      await client.query('rollback');
    } catch {
      broken = true; // discard the connection instead of returning it to the pool
    }
    throw error;
  } finally {
    client.release(broken);
  }
}

export type Queryable = Pick<pg.Pool, 'query'> | PoolClient;

export async function queryRows<R extends QueryResultRow>(
  db: Queryable,
  text: string,
  values: unknown[] = []
): Promise<R[]> {
  const result = await db.query<R>(text, values);
  return result.rows;
}

export async function queryOne<R extends QueryResultRow>(
  db: Queryable,
  text: string,
  values: unknown[] = []
): Promise<R | null> {
  const rows = await queryRows<R>(db, text, values);
  return rows[0] ?? null;
}

/** Postgres error helpers. */
export function pgErrorCode(error: unknown): string | undefined {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : undefined;
}

export function pgConstraint(error: unknown): string | undefined {
  const constraint = (error as { constraint?: unknown } | null)?.constraint;
  return typeof constraint === 'string' ? constraint : undefined;
}

export const PG_UNIQUE_VIOLATION = '23505';
export const PG_CHECK_VIOLATION = '23514';

/**
 * Errors that mean "the database is not reachable yet" (container still
 * starting) rather than a real failure; boot retries on these.
 */
export function isTransientConnectionError(err: unknown): boolean {
  const code = pgErrorCode(err);
  const message = err instanceof Error ? err.message : '';
  return (
    code === 'ECONNREFUSED' ||
    code === 'ECONNRESET' ||
    code === 'ENOTFOUND' ||
    code === 'EAI_AGAIN' ||
    code === 'ETIMEDOUT' ||
    code === '57P03' || // cannot_connect_now (database starting up)
    // pg reports a socket closed mid-handshake (Postgres restarting during
    // its first-boot init) with no error code, only this message
    /Connection terminated|connection timeout/i.test(message)
  );
}
