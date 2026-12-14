import { Hono } from 'hono';
import { z } from 'zod';

import {
  generateResetCode,
  getDummyHash,
  hashPassword,
  hashResetCode,
  safeEqualHex,
  verifyPassword,
} from '../auth/crypto.ts';
import {
  confirmVerificationCode,
  issueVerificationCode,
  markEmailVerified,
  VERIFY_CODE_TTL_MINUTES,
} from '../auth/email-verification.ts';
import { createSession, deleteSession } from '../auth/sessions.ts';
import type { SigninThrottle } from '../auth/signin-throttle.ts';
import { PG_UNIQUE_VIOLATION, pgErrorCode, queryOne, withTransaction } from '../db.ts';
import { ApiError, unauthorized, validationError } from '../errors.ts';
import { type Locale, mailErrorSummary, normalizeLocale } from '../mail.ts';
import { requireAuth } from '../middleware/require-auth.ts';
import type { AppDeps, AppEnv } from '../types.ts';
import {
  PASSWORD_MAX,
  PASSWORD_MIN,
  charLength,
  isPlainObject,
  parseWith,
  readJson,
  readOptionalJson,
} from '../validation.ts';

export const RESET_CODE_TTL_MINUTES = 15;
/** Wrong guesses allowed per issued code; after that the code is dead. */
export const RESET_MAX_ATTEMPTS = 5;
/** A new code is not issued (or emailed) more than once per this many seconds per user. */
export const RESET_REQUEST_COOLDOWN_SECONDS = 60;
/**
 * Issued codes per account per rolling hour / 24 h. Bounds brute force to
 * 10 codes x 5 guesses = 50 guesses/day against 10^6 codes, and email bombing.
 */
export const RESET_MAX_CODES_PER_HOUR = 5;
export const RESET_MAX_CODES_PER_DAY = 10;

const emailSchema = z
  .string({ error: 'A valid email address is required' })
  .trim()
  .max(254, 'A valid email address is required')
  .pipe(z.email({ error: 'A valid email address is required' }));

const newPasswordSchema = z
  .string({ error: `Password must be ${PASSWORD_MIN} to ${PASSWORD_MAX} characters` })
  .refine(
    (v) => charLength(v) >= PASSWORD_MIN && charLength(v) <= PASSWORD_MAX,
    `Password must be ${PASSWORD_MIN} to ${PASSWORD_MAX} characters`
  );

function requireObject(body: unknown): Record<string, unknown> {
  if (!isPlainObject(body)) throw validationError('Request body must be a JSON object');
  return body;
}

function requireString(body: Record<string, unknown>, key: string): string {
  const value = body[key];
  if (typeof value !== 'string') throw validationError(`${key}: is required and must be a string`);
  return value;
}

const invalidCredentials = () =>
  new ApiError(401, 'invalid_credentials', 'Email or password is incorrect');
const invalidCode = () =>
  new ApiError(400, 'invalid_code', 'The code is wrong, expired or already used');

/** Email confirmation errors: the caller is signed in, so each case is named. */
const VERIFICATION_ERRORS = {
  invalid_code: 'That code is not correct',
  code_expired: 'This code has expired. Ask for a new one',
  too_many_attempts: 'Too many wrong codes. Ask for a new one',
} as const;

export function authRoutes(deps: AppDeps, signinThrottle: SigninThrottle) {
  const { pool, logger, mailer } = deps;
  const app = new Hono<AppEnv>();

  /**
   * Email a confirmation code in the background, in the language the app
   * asked for; a failed send never fails the request and is logged without
   * its message (see mailErrorSummary).
   */
  const sendVerificationCode = (userId: string, to: string, code: string, locale: Locale) => {
    void mailer
      .sendEmailVerificationCode({
        to,
        code,
        userId,
        validMinutes: VERIFY_CODE_TTL_MINUTES,
        locale,
      })
      .catch((err: unknown) =>
        logger.error('email confirmation email failed', { user_id: userId, mail_error: mailErrorSummary(err) })
      );
  };

  app.post('/signup', async (c) => {
    const body = requireObject(await readJson(c));
    const email = parseWith(emailSchema, body.email, 'invalid_email');
    const password = parseWith(newPasswordSchema, body.password, 'weak_password');
    // Optional: the app's language, for the confirmation email (old apps send none)
    const locale = normalizeLocale(body.locale);
    const passwordHash = await hashPassword(password);

    try {
      const { token, user, issued } = await withTransaction(pool, async (client) => {
        const user = await queryOne<{ id: string; email: string }>(
          client,
          'insert into users (email, password_hash) values ($1, $2) returning id, email::text as email',
          [email, passwordHash]
        );
        const token = await createSession(client, user!.id);
        // The account works straight away; confirming the email is optional
        // (old builds never ask) but needed to count in community statistics.
        const issued = await issueVerificationCode(client, user!.id);
        return { token, user: user!, issued };
      });
      logger.info('user signed up', { user_id: user.id });
      if (issued.status === 'issued') {
        sendVerificationCode(user.id, issued.email, issued.code, locale);
      }
      return c.json({ token, user: { id: user.id, email: user.email, email_verified: false } }, 201);
    } catch (error) {
      if (pgErrorCode(error) === PG_UNIQUE_VIOLATION) {
        throw new ApiError(409, 'email_taken', 'An account with this email already exists');
      }
      throw error;
    }
  });

  app.post('/signin', async (c) => {
    const body = requireObject(await readJson(c));
    const email = requireString(body, 'email').trim();
    const password = requireString(body, 'password');

    const retryAfter = signinThrottle.blockedFor(email);
    if (retryAfter > 0) {
      throw new ApiError(429, 'rate_limited', 'Too many attempts, try again later', {
        'Retry-After': String(retryAfter),
      });
    }

    const user =
      email.length > 0 && email.length <= 254
        ? await queryOne<{ id: string; email: string; password_hash: string; email_verified: boolean }>(
            pool,
            `select id, email::text as email, password_hash,
                    email_verified_at is not null as email_verified
               from users where email = $1`,
            [email]
          )
        : null;

    // Always run exactly one scrypt so unknown emails take as long as wrong passwords.
    const candidate = charLength(password) <= PASSWORD_MAX ? password : '';
    const ok = await verifyPassword(candidate, user?.password_hash ?? (await getDummyHash()));
    if (!user || !ok || candidate === '') {
      signinThrottle.recordFailure(email);
      throw invalidCredentials();
    }
    signinThrottle.recordSuccess(email);

    const token = await createSession(pool, user.id);
    logger.info('user signed in', { user_id: user.id });
    return c.json(
      { token, user: { id: user.id, email: user.email, email_verified: user.email_verified } },
      200
    );
  });

  app.post('/signout', requireAuth(pool), async (c) => {
    const session = c.get('session');
    await deleteSession(pool, session.sessionId);
    return c.body(null, 204);
  });

  app.post('/password-reset/request', async (c) => {
    const body = requireObject(await readJson(c));
    const email = requireString(body, 'email').trim();
    // Optional: the app's language, for the email (old apps send none)
    const locale = normalizeLocale(body.locale);
    if (email.length === 0 || email.length > 254) return c.body(null, 204);

    const user = await queryOne<{ id: string; email: string }>(
      pool,
      'select id, email::text as email from users where email = $1',
      [email]
    );
    if (!user) return c.body(null, 204);

    const code = generateResetCode();
    // Replace the single active code (one per user) with a fresh one whose
    // attempt counter starts at 0, unless one was issued in the last minute or
    // the account reached its hourly/daily cap of issued codes. The user row
    // lock serialises concurrent requests for the same account.
    const outcome = await withTransaction(pool, async (client) => {
      await client.query('select 1 from users where id = $1 for update', [user.id]);
      const state = await queryOne<{ cooldown: boolean; last_hour: number; last_day: number }>(
        client,
        `select exists (
                  select 1 from password_resets
                   where user_id = $1 and created_at > now() - make_interval(secs => $2)
                ) as cooldown,
                (select count(*)::int from password_reset_issues
                  where user_id = $1 and issued_at > now() - interval '1 hour') as last_hour,
                (select count(*)::int from password_reset_issues
                  where user_id = $1 and issued_at > now() - interval '24 hours') as last_day`,
        [user.id, RESET_REQUEST_COOLDOWN_SECONDS]
      );
      if (state!.cooldown) return 'cooldown' as const;
      if (state!.last_hour >= RESET_MAX_CODES_PER_HOUR || state!.last_day >= RESET_MAX_CODES_PER_DAY) {
        return 'cap' as const;
      }
      await client.query(
        `insert into password_resets (user_id, code_hash, created_at, expires_at, attempts)
         values ($1, $2, now(), now() + make_interval(mins => $3), 0)
         on conflict (user_id) do update
           set code_hash = excluded.code_hash,
               created_at = excluded.created_at,
               expires_at = excluded.expires_at,
               attempts = 0`,
        [user.id, hashResetCode(user.id, code), RESET_CODE_TTL_MINUTES]
      );
      await client.query('insert into password_reset_issues (user_id) values ($1)', [user.id]);
      return 'issued' as const;
    });
    if (outcome === 'cooldown') {
      logger.info('password reset request ignored (cooldown)', { user_id: user.id });
      return c.body(null, 204);
    }
    if (outcome === 'cap') {
      logger.warn('password reset request ignored (issued-code cap reached)', { user_id: user.id });
      return c.body(null, 204);
    }

    // Send in the background: the response must not reveal whether the email exists.
    void mailer
      .sendPasswordResetCode({
        to: user.email,
        code,
        userId: user.id,
        validMinutes: RESET_CODE_TTL_MINUTES,
        locale,
      })
      .catch((err: unknown) =>
        logger.error('password reset email failed', { user_id: user.id, mail_error: mailErrorSummary(err) })
      );
    return c.body(null, 204);
  });

  app.post('/password-reset/confirm', async (c) => {
    const body = requireObject(await readJson(c));
    const email = requireString(body, 'email').trim();
    const code = requireString(body, 'code').trim();
    const password = parseWith(newPasswordSchema, body.password, 'weak_password');

    if (!/^\d{6}$/.test(code) || email.length === 0 || email.length > 254) throw invalidCode();

    // Hash up front so the slow part happens on every path, outside the row lock.
    const passwordHash = await hashPassword(password);

    const outcome = await withTransaction(pool, async (client) => {
      const row = await queryOne<{
        user_id: string;
        email: string;
        code_hash: string;
        attempts: number;
        expired: boolean;
      }>(
        client,
        `select u.id as user_id, u.email::text as email, pr.code_hash, pr.attempts,
                pr.expires_at <= now() as expired
           from users u
           join password_resets pr on pr.user_id = u.id
          where u.email = $1
          for update of pr`,
        [email]
      );
      if (!row) return { ok: false as const };
      // Expired or dead (5 wrong guesses) codes stay until replaced by a new
      // request or removed by the daily purge.
      if (row.expired || row.attempts >= RESET_MAX_ATTEMPTS) {
        return { ok: false as const, userId: row.user_id };
      }
      if (!safeEqualHex(hashResetCode(row.user_id, code), row.code_hash)) {
        // Committed: the attempt counts even though the request fails.
        await client.query('update password_resets set attempts = attempts + 1 where user_id = $1', [
          row.user_id,
        ]);
        return { ok: false as const, userId: row.user_id };
      }

      await client.query('update users set password_hash = $2 where id = $1', [row.user_id, passwordHash]);
      await client.query('delete from password_resets where user_id = $1', [row.user_id]);
      await client.query('delete from sessions where user_id = $1', [row.user_id]);
      // The code reached this mailbox, which is exactly what email confirmation proves.
      await markEmailVerified(client, row.user_id);
      const token = await createSession(client, row.user_id);
      return {
        ok: true as const,
        token,
        user: { id: row.user_id, email: row.email, email_verified: true },
      };
    });

    if (!outcome.ok) {
      if (outcome.userId) logger.info('password reset code rejected', { user_id: outcome.userId });
      throw invalidCode();
    }
    logger.info('password reset completed', { user_id: outcome.user.id });
    return c.json({ token: outcome.token, user: outcome.user }, 200);
  });

  // Email confirmation (signed in). Limits: see auth/email-verification.ts.
  app.post('/email-verification/request', requireAuth(pool), async (c) => {
    const { user } = c.get('session');
    // The body is optional (old apps send none): { locale?: 'en' | 'fr' }
    const body = await readOptionalJson(c);
    const locale = normalizeLocale(isPlainObject(body) ? body.locale : undefined);
    const outcome = await withTransaction(pool, (client) => issueVerificationCode(client, user.id));
    // Deleted after the session was checked: the session went with it
    if (outcome.status === 'user_not_found') throw unauthorized();
    if (outcome.status === 'cooldown' || outcome.status === 'cap') {
      logger.info('email confirmation code not issued', { user_id: user.id, reason: outcome.status });
      throw new ApiError(429, 'rate_limited', 'Please wait before asking for another code', {
        'Retry-After': String(outcome.retryAfter),
      });
    }
    // Already confirmed: nothing to send.
    if (outcome.status === 'issued') {
      sendVerificationCode(user.id, outcome.email, outcome.code, locale);
    }
    return c.body(null, 204);
  });

  app.post('/email-verification/confirm', requireAuth(pool), async (c) => {
    const { user } = c.get('session');
    const body = requireObject(await readJson(c));
    const code = requireString(body, 'code').trim();
    // Malformed input does not use up an attempt.
    if (!/^\d{6}$/.test(code)) {
      throw new ApiError(400, 'invalid_code', VERIFICATION_ERRORS.invalid_code);
    }

    // Committed before answering, so a wrong guess counts even though the request fails.
    const outcome = await withTransaction(pool, (client) => confirmVerificationCode(client, user.id, code));
    // Deleted after the session was checked: the session went with it
    if (outcome === 'user_not_found') throw unauthorized();
    if (outcome === 'verified' || outcome === 'already_verified') {
      if (outcome === 'verified') logger.info('email confirmed', { user_id: user.id });
      return c.json({ user: { id: user.id, email: user.email, email_verified: true } }, 200);
    }
    logger.info('email confirmation code rejected', { user_id: user.id, reason: outcome });
    throw new ApiError(400, outcome, VERIFICATION_ERRORS[outcome]);
  });

  return app;
}
