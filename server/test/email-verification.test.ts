import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { randomUUID } from 'node:crypto';

import { createApp } from '../src/app.ts';
import {
  confirmVerificationCode,
  issueVerificationCode,
  VERIFY_MAX_ATTEMPTS,
  VERIFY_MAX_CODES_PER_DAY,
  VERIFY_MAX_CODES_PER_HOUR,
} from '../src/auth/email-verification.ts';
import { purgeExpired } from '../src/auth/sessions.ts';
import { loadConfig } from '../src/config.ts';
import { withTransaction } from '../src/db.ts';
import type { Logger } from '../src/logger.ts';
import {
  EMAIL_VERIFICATION_SUBJECT,
  emailVerificationText,
  mailErrorSummary,
  type Mailer,
} from '../src/mail.ts';
import { createTestDb, startTestServer, type TestServer } from './helpers.ts';

let s: TestServer;
before(async () => {
  s = await startTestServer();
});
after(async () => {
  await s?.close();
});

function assertError(res: { status: number; body: any }, status: number, code: string) {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.equal(res.body?.error?.code, code, JSON.stringify(res.body));
  assert.equal(typeof res.body.error.message, 'string');
}

/** Sign up and return the session plus the confirmation code emailed at signup. */
async function signupWithCode(email?: string) {
  const from = s.mailer.verificationsSent.length;
  const session = await s.signup(email);
  const message = await s.mailer.nextVerification(from);
  assert.equal(message.userId, session.user.id);
  return { ...session, code: message.code };
}

const confirm = (token: string, code: unknown) =>
  s.api('POST', '/v1/auth/email-verification/confirm', { token, body: { code } });
const resend = (token: string) => s.api('POST', '/v1/auth/email-verification/request', { token });
const otherCode = (c: string) => (c === '111111' ? '222222' : '111111');

/** Pretend the current code was issued more than a minute ago (skips the cooldown). */
async function skipCooldown(userId: string) {
  await s.db.pool.query(
    "update email_verifications set created_at = now() - interval '2 minutes' where user_id = $1",
    [userId]
  );
}

async function isVerified(userId: string): Promise<boolean> {
  const { rows } = await s.db.pool.query('select email_verified_at is not null as v from users where id = $1', [
    userId,
  ]);
  return rows[0].v;
}

describe('email confirmation', () => {
  test('full flow: signup emails a code, confirming it marks the email confirmed everywhere', async () => {
    const { token, user, code } = await signupWithCode('Pat@Example.com');
    assert.equal(user.email_verified, false);
    assert.match(code, /^\d{6}$/);
    const message = s.mailer.verificationsSent.at(-1)!;
    assert.equal(message.to, 'Pat@Example.com');
    assert.equal(message.validMinutes, 15);
    // only a hash is stored, valid 15 minutes
    const { rows } = await s.db.pool.query(
      `select code_hash, attempts, extract(epoch from (expires_at - created_at))::int as ttl
         from email_verifications where user_id = $1`,
      [user.id]
    );
    assert.notEqual(rows[0].code_hash, code);
    assert.match(rows[0].code_hash, /^[0-9a-f]{64}$/);
    assert.equal(rows[0].ttl, 15 * 60);
    assert.equal(rows[0].attempts, 0);

    const me = await s.api('GET', '/v1/me', { token });
    assert.deepEqual(me.body, { user: { id: user.id, email: 'Pat@Example.com', email_verified: false } });

    const ok = await confirm(token, ` ${code} `);
    assert.equal(ok.status, 200);
    assert.deepEqual(ok.body, { user: { id: user.id, email: 'Pat@Example.com', email_verified: true } });
    assert.equal(await isVerified(user.id), true);
    const left = await s.db.pool.query('select count(*)::int as n from email_verifications where user_id = $1', [
      user.id,
    ]);
    assert.equal(left.rows[0].n, 0, 'the used code is deleted');

    assert.equal((await s.api('GET', '/v1/me', { token })).body.user.email_verified, true);
    const signin = await s.api('POST', '/v1/auth/signin', {
      body: { email: 'pat@example.com', password: 'correct horse battery' },
    });
    assert.equal(signin.status, 200);
    assert.equal(signin.body.user.email_verified, true);

    // Confirming again is harmless and needs no code; asking for a code sends nothing
    assert.equal((await confirm(token, '000000')).status, 200);
    const before = s.mailer.verificationsSent.length;
    assert.equal((await resend(token)).status, 204);
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(s.mailer.verificationsSent.length, before);
  });

  test('wrong code: invalid_code, counted; malformed input is not counted; the right code still works', async () => {
    const { token, user, code } = await signupWithCode();
    assertError(await confirm(token, otherCode(code)), 400, 'invalid_code');
    for (const bad of ['12345', 'abcdef', '1234567', '']) assertError(await confirm(token, bad), 400, 'invalid_code');
    assertError(await confirm(token, 123456), 400, 'validation_error');
    assertError(await s.api('POST', '/v1/auth/email-verification/confirm', { token, body: {} }), 400, 'validation_error');
    const { rows } = await s.db.pool.query('select attempts from email_verifications where user_id = $1', [user.id]);
    assert.equal(rows[0].attempts, 1);
    assert.equal(await isVerified(user.id), false);
    assert.equal((await confirm(token, code)).status, 200);
  });

  test('a code from another account, or a password reset code, does not work', async () => {
    const a = await signupWithCode();
    const b = await signupWithCode();
    if (a.code !== b.code) assertError(await confirm(a.token, b.code), 400, 'invalid_code');

    const from = s.mailer.sent.length;
    await s.api('POST', '/v1/auth/password-reset/request', { body: { email: a.user.email } });
    const resetCode = (await s.mailer.next(from)).code;
    if (resetCode !== a.code) assertError(await confirm(a.token, resetCode), 400, 'invalid_code');
    assert.equal(await isVerified(a.user.id), false);
  });

  test('expiry: code_expired; also when no code is active', async () => {
    const { token, user, code } = await signupWithCode();
    await s.db.pool.query(
      "update email_verifications set expires_at = now() - interval '1 second' where user_id = $1",
      [user.id]
    );
    assertError(await confirm(token, code), 400, 'code_expired');
    assert.equal(await isVerified(user.id), false);

    // the daily purge removes it; then there is no code at all
    const purged = await purgeExpired(s.db.pool);
    assert.ok(purged.verifications >= 1);
    assertError(await confirm(token, code), 400, 'code_expired');

    // a new code (no cooldown left: the old one is gone) works
    const from = s.mailer.verificationsSent.length;
    assert.equal((await resend(token)).status, 204);
    const fresh = (await s.mailer.nextVerification(from)).code;
    assert.equal((await confirm(token, fresh)).status, 200);
  });

  test(`attempt limit: the ${VERIFY_MAX_ATTEMPTS}th wrong guess kills the code; a new code starts a fresh counter`, async () => {
    const { token, user, code } = await signupWithCode();
    for (let i = 1; i < VERIFY_MAX_ATTEMPTS; i++) {
      assertError(await confirm(token, otherCode(code)), 400, 'invalid_code');
    }
    assertError(await confirm(token, otherCode(code)), 400, 'too_many_attempts');
    // the right code no longer works
    assertError(await confirm(token, code), 400, 'too_many_attempts');
    assert.equal(await isVerified(user.id), false);

    await skipCooldown(user.id);
    const from = s.mailer.verificationsSent.length;
    assert.equal((await resend(token)).status, 204);
    const next = (await s.mailer.nextVerification(from)).code;
    const { rows } = await s.db.pool.query('select attempts from email_verifications where user_id = $1', [user.id]);
    assert.equal(rows[0].attempts, 0);
    if (next !== code) assertError(await confirm(token, code), 400, 'invalid_code');
    assert.equal((await confirm(token, next)).status, 200);
  });

  test('resend: one-minute cooldown (also right after signup), then a new code replaces the old one', async () => {
    const { token, user, code } = await signupWithCode();
    const before = s.mailer.verificationsSent.length;
    const limited = await resend(token);
    assertError(limited, 429, 'rate_limited');
    const retryAfter = Number(limited.headers.get('retry-after'));
    assert.ok(retryAfter >= 1 && retryAfter <= 60, `retry-after ${retryAfter}`);
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(s.mailer.verificationsSent.length, before, 'nothing sent during the cooldown');

    await skipCooldown(user.id);
    assert.equal((await resend(token)).status, 204);
    const second = (await s.mailer.nextVerification(before)).code;
    const { rows } = await s.db.pool.query('select count(*)::int as n from email_verifications where user_id = $1', [
      user.id,
    ]);
    assert.equal(rows[0].n, 1, 'one active code per user');
    if (second !== code) assertError(await confirm(token, code), 400, 'invalid_code');
    assert.equal((await confirm(token, second)).status, 200);
  });

  test(`resend: capped at ${VERIFY_MAX_CODES_PER_HOUR}/hour and ${VERIFY_MAX_CODES_PER_DAY}/day per account (signup's code included)`, async () => {
    const { token, user } = await signupWithCode();
    const issues = async () =>
      (
        await s.db.pool.query('select count(*)::int as n from email_verification_issues where user_id = $1', [
          user.id,
        ])
      ).rows[0].n as number;

    for (let i = 1; i < VERIFY_MAX_CODES_PER_HOUR; i++) {
      await skipCooldown(user.id);
      assert.equal((await resend(token)).status, 204);
    }
    assert.equal(await issues(), VERIFY_MAX_CODES_PER_HOUR);
    await skipCooldown(user.id);
    const hourly = await resend(token);
    assertError(hourly, 429, 'rate_limited');
    const hourRetry = Number(hourly.headers.get('retry-after'));
    assert.ok(hourRetry > 3500 && hourRetry <= 3600, `retry-after ${hourRetry}`);
    assert.equal(await issues(), VERIFY_MAX_CODES_PER_HOUR);

    // the hourly cap rolls; the daily cap still counts them
    await s.db.pool.query(
      "update email_verification_issues set issued_at = now() - interval '2 hours' where user_id = $1",
      [user.id]
    );
    for (let i = VERIFY_MAX_CODES_PER_HOUR; i < VERIFY_MAX_CODES_PER_DAY; i++) {
      await skipCooldown(user.id);
      assert.equal((await resend(token)).status, 204);
    }
    await s.db.pool.query(
      "update email_verification_issues set issued_at = now() - interval '2 hours' where user_id = $1",
      [user.id]
    );
    await skipCooldown(user.id);
    const daily = await resend(token);
    assertError(daily, 429, 'rate_limited'); // 10 in the last 24 h, 0 in the last hour
    const dayRetry = Number(daily.headers.get('retry-after'));
    assert.ok(dayRetry > 21 * 3600 && dayRetry <= 22 * 3600, `retry-after ${dayRetry}`);

    // once the issues are older than 24 h, codes are issued again (and the purge drops them)
    await s.db.pool.query(
      "update email_verification_issues set issued_at = now() - interval '25 hours' where user_id = $1",
      [user.id]
    );
    await purgeExpired(s.db.pool);
    assert.equal(await issues(), 0);
    await skipCooldown(user.id);
    assert.equal((await resend(token)).status, 204);
  });

  test('per-IP limit applies to both routes', async () => {
    const limited = await startTestServer({ AUTH_RATE_LIMIT_PER_MINUTE: '3' });
    try {
      const { token } = await limited.signup(); // 1
      const headers = { 'x-forwarded-for': '203.0.113.9' };
      await limited.api('POST', '/v1/auth/email-verification/confirm', { token, body: { code: '000000' }, headers });
      await limited.api('POST', '/v1/auth/email-verification/confirm', { token, body: { code: '000000' }, headers });
      await limited.api('POST', '/v1/auth/email-verification/confirm', { token, body: { code: '000000' }, headers });
      assertError(
        await limited.api('POST', '/v1/auth/email-verification/confirm', { token, body: { code: '000000' }, headers }),
        429,
        'rate_limited'
      );
      assertError(
        await limited.api('POST', '/v1/auth/email-verification/request', { token, headers }),
        429,
        'rate_limited'
      );
    } finally {
      await limited.close();
    }
  });

  test('both routes need a session', async () => {
    assertError(await s.api('POST', '/v1/auth/email-verification/request'), 401, 'unauthorized');
    assertError(
      await s.api('POST', '/v1/auth/email-verification/confirm', { body: { code: '123456' } }),
      401,
      'unauthorized'
    );
  });

  test('a completed password reset confirms the email (the code reached the mailbox)', async () => {
    const { user } = await signupWithCode();
    const from = s.mailer.sent.length;
    await s.api('POST', '/v1/auth/password-reset/request', { body: { email: user.email } });
    const code = (await s.mailer.next(from)).code;
    const res = await s.api('POST', '/v1/auth/password-reset/confirm', {
      body: { email: user.email, code, password: 'new-password' },
    });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.user, { id: user.id, email: user.email, email_verified: true });
    assert.equal(await isVerified(user.id), true);
    const pending = await s.db.pool.query('select count(*)::int as n from email_verifications where user_id = $1', [
      user.id,
    ]);
    assert.equal(pending.rows[0].n, 0, 'the pending confirmation code is dropped');
    assert.equal((await s.api('GET', '/v1/me', { token: res.body.token })).body.user.email_verified, true);

    // an earlier confirmation time is kept
    const verified = await s.signupVerified();
    const { rows: t0 } = await s.db.pool.query(
      "update users set email_verified_at = now() - interval '3 days' where id = $1 returning email_verified_at",
      [verified.user.id]
    );
    const from2 = s.mailer.sent.length;
    await s.api('POST', '/v1/auth/password-reset/request', { body: { email: verified.user.email } });
    const code2 = (await s.mailer.next(from2)).code;
    assert.equal(
      (
        await s.api('POST', '/v1/auth/password-reset/confirm', {
          body: { email: verified.user.email, code: code2, password: 'new-password' },
        })
      ).status,
      200
    );
    const { rows: t1 } = await s.db.pool.query('select email_verified_at from users where id = $1', [
      verified.user.id,
    ]);
    assert.deepEqual(t1[0].email_verified_at, t0[0].email_verified_at);
  });

  test('old clients: signup and signin work unchanged, and an unconfirmed account can use everything', async () => {
    // An old build sends only {email, password} and reads only token, user.id and user.email
    const res = await s.api('POST', '/v1/auth/signup', {
      body: { email: 'old-build@example.com', password: 'password123' },
    });
    assert.equal(res.status, 201);
    assert.match(res.body.token, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(res.body.user.email, 'old-build@example.com');
    assert.equal(typeof res.body.user.id, 'string');
    const token = res.body.token as string;

    const signin = await s.api('POST', '/v1/auth/signin', {
      body: { email: 'old-build@example.com', password: 'password123' },
    });
    assert.equal(signin.status, 200);
    assert.equal(signin.body.user.id, res.body.user.id);
    assert.equal(signin.body.user.email_verified, false);

    const app = await s.api('PUT', '/v1/application', {
      token,
      body: {
        program: 'cec',
        region: 'roc',
        application_received_date: '2026-01-15',
        stats_opt_in: true,
        stats_choice_explicit: true,
      },
    });
    assert.equal(app.status, 200);
    assert.equal(app.body.application.stats_opt_in, true, 'saving a yes is not blocked');
    assert.equal(
      (await s.api('POST', '/v1/timeline', { token, body: { entry_type: 'aor', entry_date: '2026-02-01' } })).status,
      201
    );
    assert.equal((await s.api('GET', '/v1/timeline', { token })).status, 200);
    assert.equal((await s.api('GET', '/v1/stats/community?program=cec', { token })).status, 200);
    assert.equal((await s.api('GET', '/v1/official/estimate', { token })).status, 200);
    assert.equal((await s.api('POST', '/v1/auth/signout', { token })).status, 204);
  });

  test('a failed confirmation email does not fail signup', async () => {
    const original = s.mailer.sendEmailVerificationCode;
    s.mailer.sendEmailVerificationCode = async () => {
      throw new Error('smtp down');
    };
    try {
      const res = await s.api('POST', '/v1/auth/signup', {
        body: { email: 'smtp-down@example.com', password: 'password123' },
      });
      assert.equal(res.status, 201);
      assert.equal(res.body.user.email_verified, false);
    } finally {
      s.mailer.sendEmailVerificationCode = original;
    }
  });

  test('email text', () => {
    assert.equal(EMAIL_VERIFICATION_SUBJECT, 'Your PR Timeline email confirmation code');
    const text = emailVerificationText('042913', 15);
    assert.match(text, /^Your PR Timeline email confirmation code is: 042913\n/);
    assert.match(text, /within 15 minutes/);
  });
});

describe('account deleted after the request was authenticated', () => {
  test('issue and confirm report user_not_found instead of throwing', async () => {
    const missing = randomUUID();
    assert.deepEqual(
      await withTransaction(s.db.pool, (client) => issueVerificationCode(client, missing)),
      { status: 'user_not_found' }
    );
    assert.equal(
      await withTransaction(s.db.pool, (client) => confirmVerificationCode(client, missing, '123456')),
      'user_not_found'
    );
  });

  for (const [name, path, body] of [
    ['request a code', '/v1/auth/email-verification/request', undefined],
    ['confirm a code', '/v1/auth/email-verification/confirm', { code: '123456' }],
  ] as const) {
    test(`${name}: 401 unauthorized, not 500`, async () => {
      const { token, user } = await signupWithCode();
      const pool = s.db.pool;
      const connect = pool.connect;
      let deleted = false;
      // The session check runs through pool.query (callback form); the route's
      // transaction calls pool.connect() with no argument: delete the account
      // (and with it the session) just before that transaction starts.
      const original = connect as (...a: unknown[]) => unknown;
      pool.connect = ((...args: unknown[]) => {
        if (args.length > 0 || deleted) return original.apply(pool, args);
        deleted = true;
        return pool
          .query('delete from users where id = $1', [user.id])
          .then(() => original.call(pool));
      }) as typeof pool.connect;
      try {
        const res = await s.api('POST', path, { token, body });
        assert.equal(deleted, true);
        assertError(res, 401, 'unauthorized');
      } finally {
        pool.connect = connect;
      }
    });
  }
});

describe('failed sends are logged without the error text', () => {
  const address = 'rejected.recipient@example.com';
  const smtpError = () =>
    Object.assign(
      new Error(`Can't send mail - all recipients were rejected: 550 5.1.1 <${address}>: Recipient address rejected`),
      {
        code: 'EENVELOPE',
        command: 'RCPT TO',
        responseCode: 550,
        response: `550 5.1.1 <${address}>: Recipient address rejected`,
        rejected: [address],
      }
    );

  test('mailErrorSummary keeps the name and SMTP codes only', () => {
    assert.deepEqual(mailErrorSummary(smtpError()), {
      name: 'Error',
      code: 'EENVELOPE',
      command: 'RCPT TO',
      response_code: 550,
    });
    assert.deepEqual(mailErrorSummary(`failed for ${address}`), { name: 'string' });
    assert.deepEqual(mailErrorSummary({ code: `bad ${address}`, command: `RCPT TO:<${address}>` }), {
      name: 'object',
    });
  });

  test('signup, a new confirmation code and a password reset: no address in the log', async () => {
    const db = await createTestDb();
    const errors: { msg: string; fields?: Record<string, unknown> }[] = [];
    const lines: unknown[] = [];
    const logger: Logger = {
      debug: (...args) => lines.push(args),
      info: (...args) => lines.push(args),
      warn: (...args) => lines.push(args),
      error: (msg, fields) => {
        lines.push([msg, fields]);
        errors.push({ msg, fields });
      },
    };
    const mailer: Mailer = {
      sendPasswordResetCode: async () => {
        throw smtpError();
      },
      sendEmailVerificationCode: async () => {
        throw smtpError();
      },
    };
    const config = loadConfig({
      DATABASE_URL: db.url,
      NODE_ENV: 'test',
      INGEST_ENABLED: 'false',
      AUTH_RATE_LIMIT_PER_MINUTE: '100000',
    });
    const created = createApp({ pool: db.pool, config, logger, mailer });
    const post = (path: string, body: unknown, token?: string) =>
      created.app.request(path, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(body),
      });
    try {
      const signup = await post('/v1/auth/signup', { email: address, password: 'correct horse battery' });
      assert.equal(signup.status, 201);
      const { token, user } = (await signup.json()) as { token: string; user: { id: string } };
      await db.pool.query(
        "update email_verifications set created_at = now() - interval '2 minutes' where user_id = $1",
        [user.id]
      );
      assert.equal((await post('/v1/auth/email-verification/request', {}, token)).status, 204);
      assert.equal((await post('/v1/auth/password-reset/request', { email: address })).status, 204);

      // The sends run in the background
      const deadline = Date.now() + 3000;
      while (errors.length < 3 && Date.now() < deadline) await new Promise((r) => setTimeout(r, 10));
      assert.deepEqual(
        errors.map((e) => e.msg),
        ['email confirmation email failed', 'email confirmation email failed', 'password reset email failed']
      );
      for (const entry of errors) {
        assert.deepEqual(entry.fields, {
          user_id: user.id,
          mail_error: { name: 'Error', code: 'EENVELOPE', command: 'RCPT TO', response_code: 550 },
        });
      }
      const logged = JSON.stringify(lines);
      assert.ok(!logged.includes(address), logged);
      assert.ok(!logged.includes('rejected.recipient'), logged);
      assert.ok(!logged.includes('Recipient address rejected'), logged);
    } finally {
      created.close();
      await db.drop();
    }
  });
});
