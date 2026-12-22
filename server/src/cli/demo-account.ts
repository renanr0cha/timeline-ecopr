/**
 * The store reviewers' demo account: `npm run demo-account -- create` (or
 * `-- remove`). Run it by hand on the server; nothing runs it automatically.
 * Needs DATABASE_URL and DEMO_ACCOUNT_EMAIL (see demo-account.ts for the rule
 * on the address). `create` generates a password and prints it once, unless
 * DEMO_ACCOUNT_PASSWORD is set; the password is stored only as a hash.
 */
import { randomBytes } from 'node:crypto';

import { ConfigError, loadConfig, type Config } from '../config.ts';
import { createPool } from '../db.ts';
import { createDemoAccount, DemoAccountError, removeDemoAccount } from '../demo-account.ts';
import { createLogger } from '../logger.ts';
import { migrate } from '../migrate.ts';

function fail(message: string): never {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

const action = process.argv[2];
if (action !== 'create' && action !== 'remove') {
  fail('Usage: DEMO_ACCOUNT_EMAIL=app-review@your-domain npm run demo-account -- create|remove');
}
const email = process.env.DEMO_ACCOUNT_EMAIL ?? '';
if (!email) fail('DEMO_ACCOUNT_EMAIL is not set');

let config: Config;
try {
  config = loadConfig();
} catch (err) {
  if (!(err instanceof ConfigError)) throw err;
  fail(err.message);
}
await migrate(config.databaseUrl, createLogger(config.logLevel));
const pool = createPool(config.databaseUrl, { max: 1, applicationName: 'timeline-ecopr-demo-account' });
try {
  if (action === 'create') {
    const given = process.env.DEMO_ACCOUNT_PASSWORD;
    const password = given || randomBytes(18).toString('base64url');
    const { replaced } = await createDemoAccount(pool, { email, password });
    process.stdout.write(`Demo account ${replaced ? 'replaced' : 'created'}: ${email.trim()}\n`);
    process.stdout.write(
      given
        ? 'Password: the one in DEMO_ACCOUNT_PASSWORD\n'
        : `Password (shown once, save it now): ${password}\n`
    );
  } else {
    const removed = await removeDemoAccount(pool, email);
    process.stdout.write(removed ? 'Demo account deleted\n' : 'There was no demo account\n');
  }
} catch (err) {
  if (!(err instanceof DemoAccountError)) throw err;
  process.stderr.write(`${err.message}\n`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
