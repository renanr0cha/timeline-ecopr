import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { RESET_MAX_ATTEMPTS, RESET_MAX_CODES_PER_DAY, RESET_MAX_CODES_PER_HOUR } from '../src/routes/auth.ts';
import { createSigninThrottle } from '../src/auth/signin-throttle.ts';
import { isTransientConnectionError } from '../src/db.ts';
import { rateLimitKey } from '../src/middleware/client-ip.ts';
import { migrate } from '../src/migrate.ts';
import { silentLogger } from '../src/logger.ts';
import { startTestServer, type TestServer } from './helpers.ts';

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

describe('health and errors', () => {
  test('GET /healthz', async () => {
    const res = await s.api('GET', '/healthz');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { ok: true });
  });

  test('unknown route -> 404 not_found', async () => {
    assertError(await s.api('GET', '/v1/nope'), 404, 'not_found');
  });

  test('malformed JSON -> 400 validation_error', async () => {
    assertError(await s.api('POST', '/v1/auth/signup', { rawBody: '{"email":' }), 400, 'validation_error');
    assertError(await s.api('POST', '/v1/auth/signin', { rawBody: '[1,2]' }), 400, 'validation_error');
  });

  test('oversized body -> 413', async () => {
    const res = await s.api('POST', '/v1/auth/signup', {
      body: { email: 'big@example.com', password: 'x'.repeat(20_000) },
    });
    assert.equal(res.status, 413);
    assert.equal(res.body.error.code, 'payload_too_large');
  });
});

describe('signup / signin / signout', () => {
  test('signup returns 201 with token and user; email is case-insensitive unique', async () => {
    const res = await s.api('POST', '/v1/auth/signup', {
      body: { email: '  Alice@Example.com ', password: 'password123' },
    });
    assert.equal(res.status, 201);
    assert.match(res.body.token, /^[A-Za-z0-9_-]{43}$/);
    assert.deepEqual(Object.keys(res.body.user).sort(), ['email', 'email_verified', 'id']);
    assert.equal(res.body.user.email, 'Alice@Example.com');
    assert.equal(res.body.user.email_verified, false);

    assertError(
      await s.api('POST', '/v1/auth/signup', { body: { email: 'alice@example.COM', password: 'password123' } }),
      409,
      'email_taken'
    );

    // token works
    const me = await s.api('GET', '/v1/me', { token: res.body.token });
    assert.equal(me.status, 200);
    assert.deepEqual(me.body, { user: res.body.user });

    // only the hash is stored
    const { rows } = await s.db.pool.query('select token_hash from sessions where user_id = $1', [
      res.body.user.id,
    ]);
    assert.equal(rows.length, 1);
    assert.notEqual(rows[0].token_hash, res.body.token);
    assert.match(rows[0].token_hash, /^[0-9a-f]{64}$/);
    const { rows: users } = await s.db.pool.query('select password_hash from users where id = $1', [
      res.body.user.id,
    ]);
    assert.match(users[0].password_hash, /^scrypt\$/);
  });

  test('signup validation', async () => {
    for (const email of ['not-an-email', '', 'a@', 42, null, `${'a'.repeat(250)}@x.com`]) {
      assertError(
        await s.api('POST', '/v1/auth/signup', { body: { email, password: 'password123' } }),
        400,
        'invalid_email'
      );
    }
    assertError(await s.api('POST', '/v1/auth/signup', { body: { password: 'password123' } }), 400, 'invalid_email');
    for (const password of ['short', '1234567', 'x'.repeat(201), 12345678, null]) {
      assertError(
        await s.api('POST', '/v1/auth/signup', { body: { email: 'weak@example.com', password } }),
        400,
        'weak_password'
      );
    }
    // boundaries are accepted
    assert.equal(
      (await s.api('POST', '/v1/auth/signup', { body: { email: 'min@example.com', password: '12345678' } })).status,
      201
    );
    assert.equal(
      (await s.api('POST', '/v1/auth/signup', { body: { email: 'max@example.com', password: 'y'.repeat(200) } }))
        .status,
      201
    );
  });

  test('signin: success, wrong password, unknown email look the same', async () => {
    const { user } = await s.signup('bob@example.com', 'bobs-password');
    const ok = await s.api('POST', '/v1/auth/signin', {
      body: { email: 'BOB@example.com', password: 'bobs-password' },
    });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.user.id, user.id);
    assert.match(ok.body.token, /^[A-Za-z0-9_-]{43}$/);

    const wrong = await s.api('POST', '/v1/auth/signin', {
      body: { email: 'bob@example.com', password: 'nope-nope' },
    });
    const unknown = await s.api('POST', '/v1/auth/signin', {
      body: { email: 'nobody@example.com', password: 'nope-nope' },
    });
    assertError(wrong, 401, 'invalid_credentials');
    assertError(unknown, 401, 'invalid_credentials');
    assert.deepEqual(wrong.body, unknown.body);

    // similar timing: both paths run one scrypt (generous bound to avoid flakiness)
    const time = async (email: string) => {
      const t = performance.now();
      await s.api('POST', '/v1/auth/signin', { body: { email, password: 'nope-nope' } });
      return performance.now() - t;
    };
    const known: number[] = [];
    const missing: number[] = [];
    for (let i = 0; i < 4; i++) {
      known.push(await time('bob@example.com'));
      missing.push(await time('ghost@example.com'));
    }
    const median = (xs: number[]) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)];
    const ratio = median(missing) / median(known);
    assert.ok(ratio > 0.5 && ratio < 2, `timing ratio ${ratio}`);
  });

  test('token required and validated', async () => {
    assertError(await s.api('GET', '/v1/me'), 401, 'unauthorized');
    assertError(await s.api('GET', '/v1/me', { token: 'garbage' }), 401, 'unauthorized');
    assertError(await s.api('GET', '/v1/me', { token: 'A'.repeat(43) }), 401, 'unauthorized');
    assertError(
      await s.api('GET', '/v1/timeline', { headers: { authorization: 'Basic abc' } }),
      401,
      'unauthorized'
    );
    for (const [method, path] of [
      ['GET', '/v1/timeline'],
      ['POST', '/v1/timeline'],
      ['PATCH', '/v1/timeline/00000000-0000-0000-0000-000000000000'],
      ['DELETE', '/v1/timeline/00000000-0000-0000-0000-000000000000'],
      ['GET', '/v1/application'],
      ['PUT', '/v1/application'],
      ['GET', '/v1/stats/community'],
      ['GET', '/v1/official/estimate'],
      ['DELETE', '/v1/me'],
      ['POST', '/v1/auth/signout'],
    ]) {
      const body = method === 'GET' ? undefined : {};
      assertError(await s.api(method, path, { body }), 401, 'unauthorized');
    }
  });

  test('expired session -> 401; stale session is extended', async () => {
    const { token, user } = await s.signup();
    await s.db.pool.query("update sessions set expires_at = now() - interval '1 second' where user_id = $1", [
      user.id,
    ]);
    assertError(await s.api('GET', '/v1/me', { token }), 401, 'unauthorized');

    const second = await s.signup();
    await s.db.pool.query(
      `update sessions set last_used_at = now() - interval '2 days', expires_at = now() + interval '10 days'
        where user_id = $1`,
      [second.user.id]
    );
    assert.equal((await s.api('GET', '/v1/me', { token: second.token })).status, 200);
    const { rows } = await s.db.pool.query(
      `select expires_at > now() + interval '89 days' as extended,
              last_used_at > now() - interval '1 minute' as touched
         from sessions where user_id = $1`,
      [second.user.id]
    );
    assert.deepEqual(rows[0], { extended: true, touched: true });

    // fresh session is not rewritten on every request
    const third = await s.signup();
    const before = await s.db.pool.query('select last_used_at from sessions where user_id = $1', [third.user.id]);
    await s.api('GET', '/v1/me', { token: third.token });
    const afterRow = await s.db.pool.query('select last_used_at from sessions where user_id = $1', [third.user.id]);
    assert.deepEqual(afterRow.rows[0], before.rows[0]);
  });

  test('signout deletes only that session', async () => {
    const { token, user } = await s.signup('carol@example.com', 'carols-password');
    const other = await s.api('POST', '/v1/auth/signin', {
      body: { email: 'carol@example.com', password: 'carols-password' },
    });
    const res = await s.api('POST', '/v1/auth/signout', { token });
    assert.equal(res.status, 204);
    assert.equal(res.body, null);
    assertError(await s.api('GET', '/v1/me', { token }), 401, 'unauthorized');
    assert.equal((await s.api('GET', '/v1/me', { token: other.body.token })).status, 200);
    const { rows } = await s.db.pool.query('select count(*)::int as n from sessions where user_id = $1', [user.id]);
    assert.equal(rows[0].n, 1);
  });
});

describe('account deletion', () => {
  test('DELETE /v1/me cascades everything', async () => {
    const { token, user } = await s.signup();
    await s.api('PUT', '/v1/application', {
      token,
      body: { program: 'cec', region: 'roc', application_received_date: '2026-01-15', stats_opt_in: true },
    });
    await s.api('POST', '/v1/timeline', { token, body: { entry_type: 'aor', entry_date: '2026-02-01' } });
    const from = s.mailer.sent.length;
    await s.api('POST', '/v1/auth/password-reset/request', { body: { email: user.email } });
    await s.mailer.next(from);

    const res = await s.api('DELETE', '/v1/me', { token });
    assert.equal(res.status, 204);
    assertError(await s.api('GET', '/v1/me', { token }), 401, 'unauthorized');
    for (const table of [
      'users',
      'sessions',
      'applications',
      'timeline_entries',
      'password_resets',
      'password_reset_issues',
      'email_verifications',
      'email_verification_issues',
    ]) {
      const col = table === 'users' ? 'id' : 'user_id';
      const { rows } = await s.db.pool.query(`select count(*)::int as n from ${table} where ${col} = $1`, [user.id]);
      assert.equal(rows[0].n, 0, table);
    }
    // email can be reused
    await s.signup(user.email);
  });
});

describe('password reset', () => {
  async function requestCode(email: string) {
    const from = s.mailer.sent.length;
    const res = await s.api('POST', '/v1/auth/password-reset/request', { body: { email } });
    assert.equal(res.status, 204);
    return (await s.mailer.next(from)).code;
  }

  test('request always returns 204 and only emails existing users', async () => {
    const before = s.mailer.sent.length;
    const res = await s.api('POST', '/v1/auth/password-reset/request', { body: { email: 'missing@example.com' } });
    assert.equal(res.status, 204);
    const odd = await s.api('POST', '/v1/auth/password-reset/request', { body: { email: 'not an email' } });
    assert.equal(odd.status, 204);
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(s.mailer.sent.length, before);
  });

  test('happy path: new password works, old one and all old sessions do not, code is single use', async () => {
    const { token, user } = await s.signup('dave@example.com', 'old-password');
    const second = await s.api('POST', '/v1/auth/signin', { body: { email: 'dave@example.com', password: 'old-password' } });
    const code = await requestCode('DAVE@example.com');
    assert.match(code, /^\d{6}$/);
    assert.equal(s.mailer.sent.at(-1)!.to, 'dave@example.com');
    const { rows } = await s.db.pool.query('select code_hash from password_resets where user_id = $1', [user.id]);
    assert.notEqual(rows[0].code_hash, code);

    // weak password does not consume the code
    assertError(
      await s.api('POST', '/v1/auth/password-reset/confirm', {
        body: { email: 'dave@example.com', code, password: 'short' },
      }),
      400,
      'weak_password'
    );

    const res = await s.api('POST', '/v1/auth/password-reset/confirm', {
      body: { email: 'dave@example.com', code, password: 'new-password' },
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.user.id, user.id);
    assert.match(res.body.token, /^[A-Za-z0-9_-]{43}$/);

    assertError(await s.api('GET', '/v1/me', { token }), 401, 'unauthorized');
    assertError(await s.api('GET', '/v1/me', { token: second.body.token }), 401, 'unauthorized');
    assert.equal((await s.api('GET', '/v1/me', { token: res.body.token })).status, 200);

    assertError(
      await s.api('POST', '/v1/auth/signin', { body: { email: 'dave@example.com', password: 'old-password' } }),
      401,
      'invalid_credentials'
    );
    assert.equal(
      (await s.api('POST', '/v1/auth/signin', { body: { email: 'dave@example.com', password: 'new-password' } }))
        .status,
      200
    );

    // single use
    assertError(
      await s.api('POST', '/v1/auth/password-reset/confirm', {
        body: { email: 'dave@example.com', code, password: 'another-password' },
      }),
      400,
      'invalid_code'
    );
  });

  test('wrong code, unknown email, malformed code', async () => {
    await s.signup('erin@example.com', 'erins-password');
    const code = await requestCode('erin@example.com');
    const wrong = code === '000000' ? '000001' : '000000';
    for (const [email, c] of [
      ['erin@example.com', wrong],
      ['erin@example.com', '12345'],
      ['erin@example.com', 'abcdef'],
      ['nobody@example.com', code],
    ]) {
      assertError(
        await s.api('POST', '/v1/auth/password-reset/confirm', { body: { email, code: c, password: 'new-password' } }),
        400,
        'invalid_code'
      );
    }
    // the right code still works after one wrong attempt
    const ok = await s.api('POST', '/v1/auth/password-reset/confirm', {
      body: { email: 'erin@example.com', code, password: 'new-password' },
    });
    assert.equal(ok.status, 200);
  });

  test('expired code is rejected', async () => {
    const { user } = await s.signup('frank@example.com', 'franks-password');
    const code = await requestCode('frank@example.com');
    await s.db.pool.query("update password_resets set expires_at = now() - interval '1 second' where user_id = $1", [
      user.id,
    ]);
    assertError(
      await s.api('POST', '/v1/auth/password-reset/confirm', {
        body: { email: 'frank@example.com', code, password: 'new-password' },
      }),
      400,
      'invalid_code'
    );
    // code is valid for 15 minutes
    await s.db.pool.query("update password_resets set created_at = now() - interval '2 minutes' where user_id = $1", [
      user.id,
    ]);
    const fresh = await requestCode('frank@example.com');
    const { rows } = await s.db.pool.query(
      `select extract(epoch from (expires_at - created_at))::int as ttl from password_resets where user_id = $1`,
      [user.id]
    );
    assert.equal(rows[0].ttl, 15 * 60);
    assert.equal(
      (
        await s.api('POST', '/v1/auth/password-reset/confirm', {
          body: { email: 'frank@example.com', code: fresh, password: 'new-password' },
        })
      ).status,
      200
    );
  });

  /** Pretend the current code was issued more than a minute ago (skips the cooldown). */
  async function skipCooldown(userId: string) {
    await s.db.pool.query("update password_resets set created_at = now() - interval '2 minutes' where user_id = $1", [
      userId,
    ]);
  }
  const confirmReset = (email: string, code: string) =>
    s.api('POST', '/v1/auth/password-reset/confirm', { body: { email, code, password: 'new-password' } });
  const otherCode = (c: string) => (c === '111111' ? '222222' : '111111');

  test(`attempt limit: after ${RESET_MAX_ATTEMPTS} wrong guesses the code is dead, a new code works`, async () => {
    const { user } = await s.signup('gina@example.com', 'ginas-password');
    const code = await requestCode('gina@example.com');
    for (let i = 0; i < RESET_MAX_ATTEMPTS; i++) {
      assertError(await confirmReset('gina@example.com', otherCode(code)), 400, 'invalid_code');
    }
    const { rows } = await s.db.pool.query('select attempts from password_resets where user_id = $1', [user.id]);
    assert.equal(rows[0].attempts, RESET_MAX_ATTEMPTS);
    // the right code no longer works, and the response is the same as for a wrong one
    const dead = await confirmReset('gina@example.com', code);
    const wrong = await confirmReset('gina@example.com', otherCode(code));
    assertError(dead, 400, 'invalid_code');
    assert.deepEqual(dead.body, wrong.body);

    // a third party guessing cannot lock the owner out: after the cooldown a new code is issued
    await skipCooldown(user.id);
    const next = await requestCode('gina@example.com');
    const fresh = await s.db.pool.query('select attempts from password_resets where user_id = $1', [user.id]);
    assert.equal(fresh.rows[0].attempts, 0);
    assert.equal((await confirmReset('gina@example.com', next)).status, 200);
  });

  test('wrong guesses are counted per code: a new code resets the counter', async () => {
    const { user } = await s.signup('ivy@example.com', 'ivys-password');
    const first = await requestCode('ivy@example.com');
    for (let i = 0; i < 4; i++) assertError(await confirmReset('ivy@example.com', otherCode(first)), 400, 'invalid_code');
    await skipCooldown(user.id);
    const second = await requestCode('ivy@example.com');
    for (let i = 0; i < 4; i++) assertError(await confirmReset('ivy@example.com', otherCode(second)), 400, 'invalid_code');
    assert.equal((await confirmReset('ivy@example.com', second)).status, 200);
  });

  test(`issued codes are capped at ${RESET_MAX_CODES_PER_HOUR}/hour and ${RESET_MAX_CODES_PER_DAY}/day per account`, async () => {
    const { user } = await s.signup('jo@example.com', 'jos-password');
    const issues = async () =>
      (
        await s.db.pool.query('select count(*)::int as n from password_reset_issues where user_id = $1', [user.id])
      ).rows[0].n as number;
    const requestNothingSent = async () => {
      const before = s.mailer.sent.length;
      const res = await s.api('POST', '/v1/auth/password-reset/request', { body: { email: 'jo@example.com' } });
      assert.equal(res.status, 204);
      await new Promise((r) => setTimeout(r, 100));
      assert.equal(s.mailer.sent.length, before, 'no email sent');
    };

    for (let i = 0; i < RESET_MAX_CODES_PER_HOUR; i++) {
      if (i > 0) await skipCooldown(user.id);
      await requestCode('jo@example.com');
    }
    assert.equal(await issues(), RESET_MAX_CODES_PER_HOUR);
    await skipCooldown(user.id);
    await requestNothingSent();
    assert.equal(await issues(), RESET_MAX_CODES_PER_HOUR);

    // hourly cap rolls: move the issues 2 h back; the daily cap still counts them
    await s.db.pool.query(
      "update password_reset_issues set issued_at = now() - interval '2 hours' where user_id = $1",
      [user.id]
    );
    for (let i = RESET_MAX_CODES_PER_HOUR; i < RESET_MAX_CODES_PER_DAY; i++) {
      await skipCooldown(user.id);
      await requestCode('jo@example.com');
    }
    await s.db.pool.query(
      "update password_reset_issues set issued_at = now() - interval '2 hours' where user_id = $1",
      [user.id]
    );
    await skipCooldown(user.id);
    await requestNothingSent(); // 10 in the last 24 h, 0 in the last hour

    // once the issues are older than 24 h, codes are issued again
    await s.db.pool.query(
      "update password_reset_issues set issued_at = now() - interval '25 hours' where user_id = $1",
      [user.id]
    );
    await skipCooldown(user.id);
    const again = await requestCode('jo@example.com');
    assert.equal((await confirmReset('jo@example.com', again)).status, 200);
  });

  test('one active code per user; re-requests within the cooldown send nothing', async () => {
    const { user } = await s.signup('hank@example.com', 'hanks-password');
    const first = await requestCode('hank@example.com');
    const before = s.mailer.sent.length;
    assert.equal(
      (await s.api('POST', '/v1/auth/password-reset/request', { body: { email: 'hank@example.com' } })).status,
      204
    );
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(s.mailer.sent.length, before);

    await s.db.pool.query("update password_resets set created_at = now() - interval '2 minutes' where user_id = $1", [
      user.id,
    ]);
    const second = await requestCode('hank@example.com');
    const { rows } = await s.db.pool.query('select count(*)::int as n from password_resets where user_id = $1', [
      user.id,
    ]);
    assert.equal(rows[0].n, 1);
    if (first !== second) {
      assertError(
        await s.api('POST', '/v1/auth/password-reset/confirm', {
          body: { email: 'hank@example.com', code: first, password: 'new-password' },
        }),
        400,
        'invalid_code'
      );
    }
    assert.equal(
      (
        await s.api('POST', '/v1/auth/password-reset/confirm', {
          body: { email: 'hank@example.com', code: second, password: 'new-password' },
        })
      ).status,
      200
    );
  });
});

describe('rate limiting', () => {
  test('auth routes: 10/min per client IP from X-Forwarded-For', async () => {
    const limited = await startTestServer({ AUTH_RATE_LIMIT_PER_MINUTE: '10' });
    try {
      const attempt = (ip: string, email = 'x@example.com') =>
        limited.api('POST', '/v1/auth/signin', {
          body: { email, password: 'whatever1' },
          headers: { 'x-forwarded-for': ip },
        });
      for (let i = 0; i < 10; i++) assert.equal((await attempt('203.0.113.7')).status, 401);
      const blocked = await attempt('203.0.113.7');
      assertError(blocked, 429, 'rate_limited');
      assert.ok(Number(blocked.headers.get('retry-after')) >= 1);
      // a spoofed left-most entry does not escape the limit (Traefik appends the real IP)
      assertError(await attempt('1.2.3.4, 203.0.113.7'), 429, 'rate_limited');
      // another client is unaffected (different email: x@ has used up its per-account budget)
      assert.equal((await attempt('198.51.100.9', 'y@example.com')).status, 401);
      // non-auth routes are not limited
      assert.equal((await limited.api('GET', '/healthz', { headers: { 'x-forwarded-for': '203.0.113.7' } })).status, 200);
    } finally {
      await limited.close();
    }
  });

  test('IPv6 clients are counted per /64, IPv4 clients per address', async () => {
    const limited = await startTestServer({ AUTH_RATE_LIMIT_PER_MINUTE: '3' });
    try {
      let n = 0;
      const attempt = (ip: string) =>
        limited.api('POST', '/v1/auth/signin', {
          body: { email: `v6-${++n}@example.com`, password: 'whatever1' },
          headers: { 'x-forwarded-for': ip },
        });
      for (let i = 0; i < 3; i++) assert.equal((await attempt(`2001:db8:1:2::${i + 1}`)).status, 401);
      // another address in the same /64 shares the budget
      assertError(await attempt('2001:0db8:0001:0002:ffff:abcd:1234:5678'), 429, 'rate_limited');
      // an address outside that /64 does not
      assert.equal((await attempt('2001:db8:1:3::1')).status, 401);
      // IPv4 is unchanged: neighbouring addresses have their own budget
      for (let i = 0; i < 3; i++) assert.equal((await attempt('198.51.100.20')).status, 401);
      assertError(await attempt('198.51.100.20'), 429, 'rate_limited');
      assert.equal((await attempt('198.51.100.21')).status, 401);
    } finally {
      await limited.close();
    }
  });

  test('rateLimitKey', () => {
    assert.equal(rateLimitKey('2001:db8:1:2::1'), '2001:db8:1:2::/64');
    assert.equal(rateLimitKey('2001:0DB8:0001:0002:ffff:abcd:1234:5678'), '2001:db8:1:2::/64');
    assert.equal(rateLimitKey('2001:db8:1:3::1'), '2001:db8:1:3::/64');
    assert.equal(rateLimitKey('2001:db8::'), '2001:db8:0:0::/64');
    assert.equal(rateLimitKey('[2001:db8:1:2::9]'), '2001:db8:1:2::/64');
    assert.equal(rateLimitKey('fe80::1%eth0'), 'fe80:0:0:0::/64');
    assert.equal(rateLimitKey('::1'), '0:0:0:0::/64');
    assert.equal(rateLimitKey('::ffff:203.0.113.7'), '203.0.113.7');
    assert.equal(rateLimitKey('64:ff9b::203.0.113.7'), '64:ff9b:0:0::/64');
    assert.equal(rateLimitKey('203.0.113.7'), '203.0.113.7');
    assert.equal(rateLimitKey('unknown'), 'unknown');
  });
});

describe('CORS', () => {
  test('no CORS headers unless CORS_ORIGIN is set', async () => {
    const res = await s.api('GET', '/healthz', { headers: { origin: 'https://example.com' } });
    assert.equal(res.headers.get('access-control-allow-origin'), null);
    const withCors = await startTestServer({ CORS_ORIGIN: 'https://app.example.com' });
    try {
      const pre = await withCors.api('OPTIONS', '/v1/me', {
        headers: { origin: 'https://app.example.com', 'access-control-request-method': 'GET' },
      });
      assert.equal(pre.headers.get('access-control-allow-origin'), 'https://app.example.com');
    } finally {
      await withCors.close();
    }
  });
});

describe('per-account sign-in throttle', () => {
  const signin = (email: string, password: string, ip: string) =>
    s.api('POST', '/v1/auth/signin', { body: { email, password }, headers: { 'x-forwarded-for': ip } });

  test('10 failures for one email within 15 min -> 429 for that email from any IP, even with the right password', async () => {
    await s.signup('kim@example.com', 'kims-password');
    for (let i = 0; i < 10; i++) {
      assertError(await signin('kim@example.com', 'wrong-password', `192.0.2.${i + 1}`), 401, 'invalid_credentials');
    }
    const blocked = await signin('KIM@example.com ', 'kims-password', '192.0.2.200');
    assertError(blocked, 429, 'rate_limited');
    assert.ok(Number(blocked.headers.get('retry-after')) > 0);
    // other accounts are unaffected
    await s.signup('lee@example.com', 'lees-password');
    assert.equal((await signin('lee@example.com', 'lees-password', '192.0.2.201')).status, 200);
  });

  test('unknown emails are throttled the same way (no enumeration oracle)', async () => {
    await s.signup('mia@example.com', 'mias-password');
    const results: Record<string, number[]> = { known: [], unknown: [] };
    for (let i = 0; i < 11; i++) {
      results.known.push((await signin('mia@example.com', 'wrong-password', '192.0.2.50')).status);
      results.unknown.push((await signin('nobody-at-all@example.com', 'wrong-password', '192.0.2.51')).status);
    }
    assert.deepEqual(results.known, [...Array(10).fill(401), 429]);
    assert.deepEqual(results.unknown, results.known);
  });

  test('a successful sign-in before the limit resets the counter', async () => {
    await s.signup('ned@example.com', 'neds-password');
    for (let i = 0; i < 9; i++) assert.equal((await signin('ned@example.com', 'nope-nope', '192.0.2.60')).status, 401);
    assert.equal((await signin('ned@example.com', 'neds-password', '192.0.2.60')).status, 200);
    for (let i = 0; i < 10; i++) assert.equal((await signin('ned@example.com', 'nope-nope', '192.0.2.60')).status, 401);
    assert.equal((await signin('ned@example.com', 'neds-password', '192.0.2.60')).status, 429);
  });

  test('window expiry and bounded size (unit, fake clock)', () => {
    let t = 1_000_000;
    const throttle = createSigninThrottle({ maxFailures: 10, windowMs: 15 * 60_000, maxKeys: 3, now: () => t });
    for (let i = 0; i < 10; i++) throttle.recordFailure('a@example.com');
    assert.equal(throttle.blockedFor(' A@Example.com'), 15 * 60);
    t += 14 * 60_000;
    assert.equal(throttle.blockedFor('a@example.com'), 60);
    t += 60_000;
    assert.equal(throttle.blockedFor('a@example.com'), 0);
    throttle.recordFailure('a@example.com'); // a new window starts at 1 failure
    assert.equal(throttle.blockedFor('a@example.com'), 0);

    for (const e of ['b@x.com', 'c@x.com', 'd@x.com', 'e@x.com']) throttle.recordFailure(e);
    assert.equal(throttle.size, 3);
  });
});

describe('boot retry', () => {
  test('connection errors during database start-up are treated as transient', async () => {
    const err = (props: Record<string, unknown>, message = 'x') => Object.assign(new Error(message), props);
    for (const code of ['ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'EAI_AGAIN', 'ETIMEDOUT', '57P03']) {
      assert.equal(isTransientConnectionError(err({ code })), true, code);
    }
    assert.equal(isTransientConnectionError(new Error('Connection terminated unexpectedly')), true);
    assert.equal(isTransientConnectionError(new Error('timeout expired: connection timeout')), true);
    assert.equal(isTransientConnectionError(err({ code: '28P01' }, 'password authentication failed')), false);
    assert.equal(isTransientConnectionError(err({ code: '42601' }, 'syntax error')), false);
    assert.equal(isTransientConnectionError('nope'), false);

    // a real refused connection (nothing listens on port 1)
    const refused = await migrate('postgres://u:p@127.0.0.1:1/db', silentLogger).catch((e: unknown) => e);
    assert.equal(isTransientConnectionError(refused), true);
  });
});
