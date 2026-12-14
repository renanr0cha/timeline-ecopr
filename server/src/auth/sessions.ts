import { queryOne, type Queryable } from '../db.ts';
import { generateSessionToken, sha256Hex } from './crypto.ts';

/** Sessions last 90 days from last use (sliding). */
export const SESSION_TTL_DAYS = 90;

export interface AuthUser {
  id: string;
  email: string;
  /** True once the user has proved they receive email at this address (migration 0006). */
  email_verified: boolean;
}

export interface SessionInfo {
  sessionId: string;
  user: AuthUser;
}

/** Create a session and return the opaque token (only its sha256 is stored). */
export async function createSession(db: Queryable, userId: string): Promise<string> {
  const token = generateSessionToken();
  await db.query(
    `insert into sessions (user_id, token_hash, expires_at)
     values ($1, $2, now() + make_interval(days => $3))`,
    [userId, sha256Hex(token), SESSION_TTL_DAYS]
  );
  return token;
}

/**
 * Resolve a bearer token. Returns null when unknown or expired. Extends the
 * session at most once a day (no write on every request).
 */
export async function findSession(db: Queryable, token: string): Promise<SessionInfo | null> {
  // Tokens are 43 base64url chars; reject anything else without a query.
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const row = await queryOne<{
    session_id: string;
    user_id: string;
    email: string;
    email_verified: boolean;
    stale: boolean;
  }>(
    db,
    `select s.id as session_id, u.id as user_id, u.email::text as email,
            u.email_verified_at is not null as email_verified,
            s.last_used_at < now() - interval '1 day' as stale
       from sessions s
       join users u on u.id = s.user_id
      where s.token_hash = $1
        and s.expires_at > now()`,
    [sha256Hex(token)]
  );
  if (!row) return null;
  if (row.stale) {
    await db.query(
      `update sessions
          set last_used_at = now(),
              expires_at = now() + make_interval(days => $2)
        where id = $1`,
      [row.session_id, SESSION_TTL_DAYS]
    );
  }
  return {
    sessionId: row.session_id,
    user: { id: row.user_id, email: row.email, email_verified: row.email_verified },
  };
}

export async function deleteSession(db: Queryable, sessionId: string): Promise<void> {
  await db.query('delete from sessions where id = $1', [sessionId]);
}

/** Housekeeping: drop expired sessions, reset codes and email confirmation codes. */
export async function purgeExpired(
  db: Queryable
): Promise<{ sessions: number; resets: number; verifications: number }> {
  const s = await db.query('delete from sessions where expires_at <= now()');
  const r = await db.query('delete from password_resets where expires_at <= now()');
  const v = await db.query('delete from email_verifications where expires_at <= now()');
  // Issue history only matters for the rolling 1 h / 24 h caps.
  await db.query("delete from password_reset_issues where issued_at <= now() - interval '24 hours'");
  await db.query("delete from email_verification_issues where issued_at <= now() - interval '24 hours'");
  return { sessions: s.rowCount ?? 0, resets: r.rowCount ?? 0, verifications: v.rowCount ?? 0 };
}
