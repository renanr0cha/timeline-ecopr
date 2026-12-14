/**
 * Email confirmation codes: the same rules as password reset codes
 * (routes/auth.ts), in their own tables (migration 0006).
 *
 * - 6 digits, only a hash is stored (bound to the user and the address).
 * - One active code per user; a new code replaces the old one and starts a
 *   fresh counter of wrong guesses.
 * - Valid 15 minutes; dead after 5 wrong guesses.
 * - Per account: at most one code a minute, 5 an hour and 10 a day (signup's
 *   code included). With 5 guesses per code that is at most 50 guesses a day
 *   against 10^6 codes. The per-IP limit on /v1/auth/* applies on top.
 *
 * Unlike password reset, the caller is signed in, so the answers can say
 * exactly what went wrong (nothing about other accounts is revealed).
 */
import { queryOne, type Queryable } from '../db.ts';
import { generateResetCode, hashEmailVerificationCode, safeEqualHex } from './crypto.ts';

export const VERIFY_CODE_TTL_MINUTES = 15;
/** Wrong guesses allowed per issued code; after that the code is dead. */
export const VERIFY_MAX_ATTEMPTS = 5;
/** A new code is not issued (or emailed) more than once per this many seconds per user. */
export const VERIFY_REQUEST_COOLDOWN_SECONDS = 60;
export const VERIFY_MAX_CODES_PER_HOUR = 5;
export const VERIFY_MAX_CODES_PER_DAY = 10;

export type IssueOutcome =
  | { status: 'issued'; code: string; email: string }
  | { status: 'already_verified' }
  /** The account was deleted after the request was authenticated */
  | { status: 'user_not_found' }
  /** retryAfter: whole seconds until a new code can be issued */
  | { status: 'cooldown' | 'cap'; retryAfter: number };

/**
 * Issue a new confirmation code for the user, unless their email is already
 * confirmed or a limit applies. Must run inside a transaction: the user row
 * lock serialises concurrent requests for the same account. The caller emails
 * the code after the transaction commits.
 */
export async function issueVerificationCode(client: Queryable, userId: string): Promise<IssueOutcome> {
  const user = await queryOne<{ email: string; verified: boolean }>(
    client,
    `select email::text as email, email_verified_at is not null as verified
       from users where id = $1 for update`,
    [userId]
  );
  if (!user) return { status: 'user_not_found' };
  if (user.verified) return { status: 'already_verified' };

  const state = await queryOne<{
    cooldown_left: number;
    last_hour: number;
    last_day: number;
    hour_frees_in: number | null;
    day_frees_in: number | null;
  }>(
    client,
    `select coalesce((select ceil(extract(epoch from
                        (ev.created_at + make_interval(secs => $2) - now())))::int
                       from email_verifications ev where ev.user_id = $1), 0) as cooldown_left,
            (select count(*)::int from email_verification_issues
              where user_id = $1 and issued_at > now() - interval '1 hour') as last_hour,
            (select count(*)::int from email_verification_issues
              where user_id = $1 and issued_at > now() - interval '24 hours') as last_day,
            (select ceil(extract(epoch from (min(issued_at) + interval '1 hour' - now())))::int
               from email_verification_issues
              where user_id = $1 and issued_at > now() - interval '1 hour') as hour_frees_in,
            (select ceil(extract(epoch from (min(issued_at) + interval '24 hours' - now())))::int
               from email_verification_issues
              where user_id = $1 and issued_at > now() - interval '24 hours') as day_frees_in`,
    [userId, VERIFY_REQUEST_COOLDOWN_SECONDS]
  );
  if (state!.cooldown_left > 0) return { status: 'cooldown', retryAfter: state!.cooldown_left };
  if (state!.last_day >= VERIFY_MAX_CODES_PER_DAY) {
    return { status: 'cap', retryAfter: Math.max(1, state!.day_frees_in ?? 1) };
  }
  if (state!.last_hour >= VERIFY_MAX_CODES_PER_HOUR) {
    return { status: 'cap', retryAfter: Math.max(1, state!.hour_frees_in ?? 1) };
  }

  const code = generateResetCode();
  await client.query(
    `insert into email_verifications (user_id, code_hash, created_at, expires_at, attempts)
     values ($1, $2, now(), now() + make_interval(mins => $3), 0)
     on conflict (user_id) do update
       set code_hash = excluded.code_hash,
           created_at = excluded.created_at,
           expires_at = excluded.expires_at,
           attempts = 0`,
    [userId, hashEmailVerificationCode(userId, user.email, code), VERIFY_CODE_TTL_MINUTES]
  );
  await client.query('insert into email_verification_issues (user_id) values ($1)', [userId]);
  return { status: 'issued', code, email: user.email };
}

export type ConfirmOutcome =
  | 'verified'
  /** The email was already confirmed; the code is not checked. */
  | 'already_verified'
  | 'invalid_code'
  /** Expired, or no active code (used, replaced, purged or never issued) */
  | 'code_expired'
  | 'too_many_attempts'
  /** The account was deleted after the request was authenticated */
  | 'user_not_found';

/**
 * Check a code and, if it is right, mark the email as confirmed. Must run
 * inside a transaction; a wrong guess is counted even though the request
 * fails, so the caller must commit before reporting the error.
 * `code` must already be 6 digits (malformed input never uses up an attempt).
 */
export async function confirmVerificationCode(
  client: Queryable,
  userId: string,
  code: string
): Promise<ConfirmOutcome> {
  const row = await queryOne<{
    email: string;
    verified: boolean;
    code_hash: string | null;
    attempts: number | null;
    expired: boolean | null;
  }>(
    client,
    `select u.email::text as email, u.email_verified_at is not null as verified,
            ev.code_hash, ev.attempts, ev.expires_at <= now() as expired
       from users u
       left join email_verifications ev on ev.user_id = u.id
      where u.id = $1
      for update of u`,
    [userId]
  );
  if (!row) return 'user_not_found';
  if (row.verified) return 'already_verified';
  if (row.code_hash === null || row.expired) return 'code_expired';
  if (row.attempts! >= VERIFY_MAX_ATTEMPTS) return 'too_many_attempts';

  if (!safeEqualHex(hashEmailVerificationCode(userId, row.email, code), row.code_hash)) {
    const updated = await queryOne<{ attempts: number }>(
      client,
      'update email_verifications set attempts = attempts + 1 where user_id = $1 returning attempts',
      [userId]
    );
    return updated!.attempts >= VERIFY_MAX_ATTEMPTS ? 'too_many_attempts' : 'invalid_code';
  }

  await markEmailVerified(client, userId);
  return 'verified';
}

/**
 * Record that the user controls their mailbox (a confirmation code, or a
 * completed password reset) and drop any pending confirmation code. Keeps
 * the first confirmation time.
 */
export async function markEmailVerified(client: Queryable, userId: string): Promise<void> {
  await client.query(
    'update users set email_verified_at = coalesce(email_verified_at, now()) where id = $1',
    [userId]
  );
  await client.query('delete from email_verifications where user_id = $1', [userId]);
}
