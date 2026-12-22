import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { after, before, describe, it } from 'node:test';
import { promisify } from 'node:util';

import { createDemoAccount, DemoAccountError, removeDemoAccount } from '../src/demo-account.ts';
import { startTestServer, type TestServer, utcDate } from './helpers.ts';

const EMAIL = 'app-review@example.com';
const PASSWORD = 'a long password for tests';

describe('demo account', () => {
  let s: TestServer;
  before(async () => {
    s = await startTestServer({ STATS_MIN_ACCOUNT_AGE_DAYS: '0' });
  });
  after(() => s?.close());

  const signin = (password = PASSWORD) =>
    s.api('POST', '/v1/auth/signin', { body: { email: EMAIL, password } });

  it('creates an account a reviewer can sign in to, with sample data', async () => {
    assert.deepEqual(await createDemoAccount(s.db.pool, { email: EMAIL, password: PASSWORD }), {
      replaced: false,
    });
    const { status, body } = await signin();
    assert.equal(status, 200);
    // Never counted in community statistics: unconfirmed, and an explicit "no"
    assert.equal(body.user.email_verified, false);
    const { application } = (await s.api('GET', '/v1/application', { token: body.token })).body;
    assert.equal(application.program, 'cec');
    assert.equal(application.stats_opt_in, false);
    assert.equal(application.stats_choice_explicit, true);
    const { entries } = (await s.api('GET', '/v1/timeline', { token: body.token })).body;
    assert.equal(entries.length, 6);
    assert.ok(entries.every((e: { entry_date: string }) => e.entry_date < utcDate()));
  });

  it('starts over when created again: old sessions and changes are gone', async () => {
    const old = (await signin()).body.token;
    await s.api('POST', '/v1/timeline', {
      token: old,
      body: { entry_type: 'ecopr', entry_date: utcDate(-1) },
    });
    const next = 'another long password';
    assert.deepEqual(await createDemoAccount(s.db.pool, { email: EMAIL, password: next }), {
      replaced: true,
    });
    assert.equal((await s.api('GET', '/v1/me', { token: old })).status, 401);
    assert.equal((await signin()).status, 401);
    const { token } = (await signin(next)).body;
    assert.equal((await s.api('GET', '/v1/timeline', { token })).body.entries.length, 6);
  });

  it('refuses any other address, so a real account cannot be replaced or deleted', async () => {
    const user = await s.signup('real.person@example.com');
    for (const email of ['real.person@example.com', 'app-reviewer@example.com', 'x-app-review@example.com', 'app-review']) {
      await assert.rejects(createDemoAccount(s.db.pool, { email, password: PASSWORD }), DemoAccountError);
      await assert.rejects(removeDemoAccount(s.db.pool, email), DemoAccountError);
    }
    assert.equal((await s.api('GET', '/v1/me', { token: user.token })).status, 200);
  });

  it('refuses a short password', async () => {
    await assert.rejects(createDemoAccount(s.db.pool, { email: EMAIL, password: 'short' }), DemoAccountError);
  });

  it('removes the account', async () => {
    assert.equal(await removeDemoAccount(s.db.pool, EMAIL), true);
    assert.equal(await removeDemoAccount(s.db.pool, EMAIL), false);
  });

  it('works from the command line and prints a generated password once', async () => {
    const run = (args: string[], env: Record<string, string>) =>
      promisify(execFile)(process.execPath, ['src/cli/demo-account.ts', ...args], {
        cwd: new URL('..', import.meta.url),
        env: { PATH: process.env.PATH, DATABASE_URL: s.db.url, ...env },
      });
    const { stdout } = await run(['create'], { DEMO_ACCOUNT_EMAIL: EMAIL });
    const password = /save it now\): (\S+)/.exec(stdout)?.[1];
    assert.ok(password && password.length >= 16);
    assert.equal((await signin(password)).status, 200);
    await assert.rejects(run(['create'], {}), /DEMO_ACCOUNT_EMAIL is not set/);
    await assert.rejects(run([], { DEMO_ACCOUNT_EMAIL: EMAIL }), /Usage/);
    assert.match((await run(['remove'], { DEMO_ACCOUNT_EMAIL: EMAIL })).stdout, /deleted/);
  });
});
