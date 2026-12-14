/**
 * `npm test`: starts a throwaway Postgres in Docker on a random local port,
 * runs every test file with node:test, then removes the container.
 *
 * Set TEST_DATABASE_URL (a role allowed to CREATE DATABASE) to use an existing
 * server instead of Docker. Set TEST_PG_IMAGE to change the image (default postgres:16).
 * Extra arguments are passed to `node --test` (e.g. `npm test -- --test-name-pattern=reset`;
 * files with no matching test are reported as passing with no tests).
 */
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';

import pg from 'pg';

const image = process.env.TEST_PG_IMAGE ?? 'postgres:16';
let containerName: string | null = null;

function docker(args: string[]): string {
  return execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function removeContainer() {
  if (!containerName) return;
  try {
    docker(['rm', '-f', '-v', containerName]);
  } catch {
    // already gone
  }
  containerName = null;
}

async function waitForPostgres(url: string, timeoutMs = 60_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;
  while (Date.now() < deadline) {
    const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 2000 });
    try {
      await client.connect();
      await client.query('select 1');
      await client.end();
      return;
    } catch (err) {
      lastError = err;
      await client.end().catch(() => {});
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  throw new Error(`Postgres did not become ready: ${String(lastError)}`);
}

async function startDockerPostgres(): Promise<string> {
  const password = randomBytes(12).toString('hex');
  containerName = `timeline-ecopr-test-pg-${randomBytes(4).toString('hex')}`;
  docker([
    'run',
    '-d',
    '--rm',
    '--name',
    containerName,
    '-e',
    `POSTGRES_PASSWORD=${password}`,
    '-p',
    '127.0.0.1::5432',
    '--tmpfs',
    '/var/lib/postgresql/data',
    image,
    '-c',
    'fsync=off',
    '-c',
    'synchronous_commit=off',
    '-c',
    'full_page_writes=off',
  ]);
  const mapping = docker(['port', containerName, '5432/tcp']).split('\n')[0];
  const port = mapping.slice(mapping.lastIndexOf(':') + 1);
  const url = `postgres://postgres:${password}@127.0.0.1:${port}/postgres`;
  process.stderr.write(`test postgres: container ${containerName} on 127.0.0.1:${port}\n`);
  await waitForPostgres(url);
  return url;
}

async function main(): Promise<number> {
  const adminUrl = process.env.TEST_DATABASE_URL ?? (await startDockerPostgres());
  const args = [
    '--test',
    '--test-concurrency=4',
    // With --test-name-pattern, a file where no test matches still starts its
    // top-level before() (test server, pool, database) but runs after() without
    // waiting for it, so the server is never closed and the file never exits.
    // Exit once every test has finished; the after() hooks tolerate a server
    // that was never assigned (`s?.close()`).
    '--test-force-exit',
    ...process.argv.slice(2),
    'test/**/*.test.ts',
  ];
  return await new Promise<number>((resolve) => {
    const child = spawn(process.execPath, args, {
      stdio: 'inherit',
      env: { ...process.env, TEST_ADMIN_DATABASE_URL: adminUrl },
    });
    const forward = (signal: NodeJS.Signals) => child.kill(signal);
    process.on('SIGINT', forward);
    process.on('SIGTERM', forward);
    child.on('exit', (code, signal) => resolve(code ?? (signal ? 1 : 0)));
  });
}

let exitCode = 1;
try {
  exitCode = await main();
} catch (err) {
  process.stderr.write(`${err instanceof Error ? err.stack : String(err)}\n`);
} finally {
  removeContainer();
}
process.exit(exitCode);
