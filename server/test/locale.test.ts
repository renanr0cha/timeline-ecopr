import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import {
  EMAIL_VERIFICATION_SUBJECTS,
  emailVerificationText,
  normalizeLocale,
  PASSWORD_RESET_SUBJECT,
  passwordResetText,
} from '../src/mail.ts';
import { startTestServer, type TestServer } from './helpers.ts';

let s: TestServer;
before(async () => {
  s = await startTestServer();
});
after(async () => {
  await s?.close();
});

const NBSP = ' ';

/** Pretend the current confirmation code was issued more than a minute ago (skips the cooldown). */
async function skipCooldown(userId: string) {
  await s.db.pool.query(
    "update email_verifications set created_at = now() - interval '2 minutes' where user_id = $1",
    [userId]
  );
}

describe('email language (optional locale)', () => {
  test('normalizeLocale: any French tag is French, everything else English', () => {
    for (const value of ['fr', 'FR', 'fr-CA', 'fr_FR', ' fr-ca ']) assert.equal(normalizeLocale(value), 'fr');
    for (const value of ['en', 'en-CA', 'es-MX', 'french', 'f', '', null, undefined, 42, {}, ['fr']]) {
      assert.equal(normalizeLocale(value), 'en', JSON.stringify(value));
    }
  });

  test('signup with locale fr sends the confirmation code in French', async () => {
    const from = s.mailer.verificationsSent.length;
    const res = await s.api('POST', '/v1/auth/signup', {
      body: { email: 'fr-signup@example.com', password: 'password123', locale: 'fr-CA' },
    });
    assert.equal(res.status, 201);
    const message = await s.mailer.nextVerification(from);
    assert.equal(message.userId, res.body.user.id);
    assert.equal(message.locale, 'fr');
  });

  test('signup without locale (old apps) and with an unknown one sends English', async () => {
    for (const [email, extra] of [
      ['no-locale@example.com', {}],
      ['es-locale@example.com', { locale: 'es-MX' }],
      ['bad-locale@example.com', { locale: 12 }],
    ] as const) {
      const from = s.mailer.verificationsSent.length;
      const res = await s.api('POST', '/v1/auth/signup', {
        body: { email, password: 'password123', ...extra },
      });
      assert.equal(res.status, 201, `${email}: an unexpected locale is never an error`);
      assert.equal((await s.mailer.nextVerification(from)).locale, 'en');
    }
  });

  test('password reset request follows the locale sent with it', async () => {
    await s.signup('reset-fr@example.com');
    const fromFr = s.mailer.sent.length;
    const fr = await s.api('POST', '/v1/auth/password-reset/request', {
      body: { email: 'reset-fr@example.com', locale: 'fr' },
    });
    assert.equal(fr.status, 204);
    assert.equal((await s.mailer.next(fromFr)).locale, 'fr');

    await s.signup('reset-en@example.com');
    const fromEn = s.mailer.sent.length;
    const en = await s.api('POST', '/v1/auth/password-reset/request', {
      body: { email: 'reset-en@example.com' },
    });
    assert.equal(en.status, 204);
    assert.equal((await s.mailer.next(fromEn)).locale, 'en');
  });

  test('a new confirmation code follows the locale in the optional body; no body still works', async () => {
    const from = s.mailer.verificationsSent.length;
    const { token, user } = await s.signup('resend-locale@example.com');
    await s.mailer.nextVerification(from);

    await skipCooldown(user.id);
    const fromFr = s.mailer.verificationsSent.length;
    const fr = await s.api('POST', '/v1/auth/email-verification/request', {
      token,
      body: { locale: 'fr' },
    });
    assert.equal(fr.status, 204);
    assert.equal((await s.mailer.nextVerification(fromFr)).locale, 'fr');

    // Old apps send no body at all
    await skipCooldown(user.id);
    const fromNone = s.mailer.verificationsSent.length;
    const none = await s.api('POST', '/v1/auth/email-verification/request', { token });
    assert.equal(none.status, 204);
    assert.equal((await s.mailer.nextVerification(fromNone)).locale, 'en');

    // A body that is not JSON is still rejected, as on every other route
    await skipCooldown(user.id);
    const bad = await s.api('POST', '/v1/auth/email-verification/request', {
      token,
      rawBody: '{not json',
      headers: { 'content-type': 'application/json' },
    });
    assert.equal(bad.status, 400);
    assert.equal(bad.body.error.code, 'validation_error');
  });

  test('English email texts are unchanged', () => {
    assert.equal(PASSWORD_RESET_SUBJECT.en, 'Your PR Timeline password reset code');
    assert.equal(EMAIL_VERIFICATION_SUBJECTS.en, 'Your PR Timeline email confirmation code');
    assert.equal(passwordResetText('123456', 15), passwordResetText('123456', 15, 'en'));
    assert.match(passwordResetText('123456', 15), /^Your PR Timeline password reset code is: 123456\n/);
    assert.match(emailVerificationText('042913', 15), /^Your PR Timeline email confirmation code is: 042913\n/);
  });

  test('French email texts: the code, the time limit, French typography, the brand kept', () => {
    assert.equal(PASSWORD_RESET_SUBJECT.fr, 'Votre code PR Timeline pour réinitialiser votre mot de passe');
    assert.equal(EMAIL_VERIFICATION_SUBJECTS.fr, 'Votre code PR Timeline pour confirmer votre adresse courriel');

    const reset = passwordResetText('123456', 15, 'fr');
    assert.match(reset, new RegExp(`^Votre code PR Timeline pour réinitialiser votre mot de passe${NBSP}: 123456\\n`));
    assert.match(reset, new RegExp(`d’ici 15${NBSP}minutes`));
    assert.match(reset, /votre mot de passe n’a pas changé/);

    const confirm = emailVerificationText('042913', 15, 'fr');
    assert.match(confirm, new RegExp(`^Votre code PR Timeline pour confirmer votre adresse courriel${NBSP}: 042913\\n`));
    assert.match(confirm, /pour confirmer votre adresse courriel\./);
    assert.match(confirm, /Si vous n’avez pas créé de compte PR Timeline/);

    for (const text of [reset, confirm, PASSWORD_RESET_SUBJECT.fr, EMAIL_VERIFICATION_SUBJECTS.fr]) {
      assert.doesNotMatch(text, / [:;?!]/, 'no ordinary space before French high punctuation');
      assert.doesNotMatch(text, /\b(the|your|code is|email)\b/i, 'no English left');
    }
  });
});
