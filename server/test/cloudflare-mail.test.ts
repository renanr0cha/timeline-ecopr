import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { parseSender } from '../src/cloudflare-mail.ts';
import { loadConfig } from '../src/config.ts';
import type { Logger } from '../src/logger.ts';
import { createMailer, mailErrorSummary } from '../src/mail.ts';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const ENV = {
  DATABASE_URL: 'postgres://x/y',
  NODE_ENV: 'production',
  CLOUDFLARE_ACCOUNT_ID: 'acc',
  CLOUDFLARE_EMAIL_TOKEN: 'cf-token',
  MAIL_FROM: 'Pousar <no-reply@example.com>',
};
const message = { to: 'someone@example.com', code: '123456', userId: 'u1', validMinutes: 15 };

function setup(respond: () => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return respond();
  };
  const lines: unknown[] = [];
  const log = (...args: unknown[]) => void lines.push(args);
  const logger: Logger = { debug: log, info: log, warn: log, error: log };
  return { calls, lines, mailer: createMailer(loadConfig(ENV), logger) };
}

const accepted = { message_id: '<1@x>', delivered: [], queued: [message.to], permanent_bounces: [], suppressed_recipients: [] };
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

async function failure(run: Promise<void>): Promise<unknown> {
  try {
    await run;
  } catch (err) {
    return err;
  }
  throw new Error('expected a failure');
}

test('sends both kinds of code through the Cloudflare API', async () => {
  const { calls, lines, mailer } = setup(() => reply(200, { success: true, errors: [], result: accepted }));
  await mailer.sendPasswordResetCode(message);
  await mailer.sendEmailVerificationCode({ ...message, locale: 'fr' });
  assert.equal(calls.length, 2);
  assert.equal(calls[0]?.url, 'https://api.cloudflare.com/client/v4/accounts/acc/email/sending/send');
  assert.equal((calls[0]?.init?.headers as Record<string, string>).Authorization, 'Bearer cf-token');
  const [reset, confirm] = calls.map((c) => JSON.parse(String(c.init?.body)));
  assert.deepEqual(reset.from, { address: 'no-reply@example.com', name: 'Pousar' });
  assert.equal(reset.to, message.to);
  assert.equal(reset.subject, 'Your Pousar password reset code');
  assert.match(reset.text, /123456/);
  assert.match(confirm.subject, /confirmer votre adresse courriel/);
  assert.doesNotMatch(JSON.stringify(lines), /someone@example\.com|123456|cf-token/);
});

test('a refusal is reported by its codes, never by its text', async () => {
  const { mailer } = setup(() =>
    reply(403, { success: false, errors: [{ code: 10208, message: `${message.to} cf-token` }], result: null })
  );
  const err = await failure(mailer.sendPasswordResetCode(message));
  assert.deepEqual(mailErrorSummary(err), { name: 'CloudflareMailError', code: 'CF_10208', response_code: 403 });
  assert.doesNotMatch(String(err), /someone@example\.com|cf-token/);
});

test('bounces, unreadable answers and network errors are failures', async () => {
  const bounced = setup(() => reply(200, { success: true, result: { ...accepted, queued: [], permanent_bounces: [message.to] } }));
  assert.equal(mailErrorSummary(await failure(bounced.mailer.sendPasswordResetCode(message))).code, 'CF_BOUNCED');
  const html = setup(() => new Response('<html>', { status: 502 }));
  assert.deepEqual(mailErrorSummary(await failure(html.mailer.sendPasswordResetCode(message))), {
    name: 'CloudflareMailError',
    code: 'CF_ERROR',
    response_code: 502,
  });
  const down = setup(() => Promise.reject(new TypeError('fetch failed')));
  assert.equal(mailErrorSummary(await failure(down.mailer.sendPasswordResetCode(message))).code, 'ECONNECTION');
});

test('the sender is split into name and address', () => {
  assert.deepEqual(parseSender('"Pousar" <a@b.ca>'), { address: 'a@b.ca', name: 'Pousar' });
  assert.deepEqual(parseSender('<a@b.ca>'), { address: 'a@b.ca' });
  assert.deepEqual(parseSender('a@b.ca'), { address: 'a@b.ca' });
});

test('Cloudflare needs both settings and a sender, and wins over SMTP', () => {
  assert.throws(() => loadConfig({ ...ENV, CLOUDFLARE_EMAIL_TOKEN: '' }), /CLOUDFLARE_EMAIL_TOKEN is required/);
  assert.throws(() => loadConfig({ ...ENV, CLOUDFLARE_ACCOUNT_ID: '' }), /CLOUDFLARE_ACCOUNT_ID is required/);
  assert.throws(() => loadConfig({ ...ENV, MAIL_FROM: '' }), /MAIL_FROM is required/);
  const config = loadConfig({ ...ENV, SMTP_URL: 'smtp://mail:587' });
  assert.deepEqual(config.cloudflareMail, { accountId: 'acc', token: 'cf-token' });
  assert.equal(loadConfig({ DATABASE_URL: 'postgres://x/y' }).cloudflareMail, undefined);
});
