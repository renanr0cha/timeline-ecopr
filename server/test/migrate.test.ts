import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';

import pg from 'pg';

import { loadConfig } from '../src/config.ts';
import { silentLogger } from '../src/logger.ts';
import { migrate, readMigrations } from '../src/migrate.ts';

test('concurrent runners apply each migration exactly once; re-runs are no-ops', async () => {
  const admin = process.env.TEST_ADMIN_DATABASE_URL!;
  const name = `m_${randomBytes(6).toString('hex')}`;
  const c = new pg.Client({ connectionString: admin });
  await c.connect();
  await c.query(`create database ${name}`);
  const u = new URL(admin);
  u.pathname = `/${name}`;
  try {
    const files = await readMigrations();
    assert.ok(files.length >= 1);
    const results = await Promise.all([
      migrate(u.toString(), silentLogger),
      migrate(u.toString(), silentLogger),
      migrate(u.toString(), silentLogger),
    ]);
    const applied = results.flatMap((r) => r.applied);
    assert.deepEqual(applied.sort(), files.map((f) => f.name).sort());
    assert.deepEqual((await migrate(u.toString(), silentLogger)).applied, []);

    const db = new pg.Client({ connectionString: u.toString() });
    await db.connect();
    const { rows } = await db.query('select version, name from schema_migrations order by version');
    assert.deepEqual(
      rows.map((r) => r.name),
      files.map((f) => f.name)
    );
    const tables = await db.query(
      "select table_name from information_schema.tables where table_schema = 'public' order by table_name"
    );
    assert.deepEqual(
      tables.rows.map((r) => r.table_name),
      [
        'applications',
        'official_cohort_estimates',
        'official_program_estimates',
        'official_snapshots',
        'password_reset_issues',
        'password_resets',
        'schema_migrations',
        'sessions',
        'timeline_entries',
        'users',
      ]
    );
    await db.end();
  } finally {
    await c.query(`drop database if exists ${name} with (force)`);
    await c.end();
  }
});

test('config validation', () => {
  assert.throws(() => loadConfig({}), /DATABASE_URL is required/);
  assert.throws(() => loadConfig({ DATABASE_URL: 'mysql://x' }), /DATABASE_URL must be a postgres/);
  assert.throws(() => loadConfig({ DATABASE_URL: 'postgres://x/y', PORT: 'abc' }), /PORT/);
  assert.throws(
    () => loadConfig({ DATABASE_URL: 'postgres://x/y', SMTP_URL: 'smtp://mail:587' }),
    /MAIL_FROM is required/
  );
  assert.throws(() => loadConfig({ DATABASE_URL: 'postgres://x/y', INGEST_ENABLED: 'maybe' }), /INGEST_ENABLED/);
  const cfg = loadConfig({ DATABASE_URL: 'postgres://u:p@db:5432/app', CORS_ORIGIN: 'https://a.com, https://b.com' });
  assert.equal(cfg.port, 3000);
  assert.equal(cfg.statsMinAccountAgeDays, 7);
  assert.equal(loadConfig({ DATABASE_URL: 'postgres://x/y', STATS_MIN_ACCOUNT_AGE_DAYS: '0' }).statsMinAccountAgeDays, 0);
  assert.throws(() => loadConfig({ DATABASE_URL: 'postgres://x/y', STATS_MIN_ACCOUNT_AGE_DAYS: '-1' }), /STATS_MIN_ACCOUNT_AGE_DAYS/);
  assert.equal(cfg.ingestEnabled, true);
  assert.equal(cfg.isProduction, false);
  assert.deepEqual(cfg.corsOrigins, ['https://a.com', 'https://b.com']);
  assert.equal(loadConfig({ DATABASE_URL: 'postgres://x/y', INGEST_ENABLED: 'false' }).ingestEnabled, false);
  // error messages name variables but never echo values
  try {
    loadConfig({ DATABASE_URL: 'mysql://secret-password@host' });
  } catch (err) {
    assert.doesNotMatch((err as Error).message, /secret-password/);
  }
});
