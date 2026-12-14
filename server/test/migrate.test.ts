import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { copyFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import pg from 'pg';

import { loadConfig } from '../src/config.ts';
import { silentLogger } from '../src/logger.ts';
import { migrate, MIGRATIONS_DIR, readMigrations } from '../src/migrate.ts';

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
        'email_verification_issues',
        'email_verifications',
        'official_cohort_estimates',
        'official_ingest_runs',
        'official_program_estimates',
        'official_snapshots',
        'official_step_times',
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

test('on a database with only 0001 and two stored snapshots (production): 0002 backfills checks, 0005 marks them live', async () => {
  const admin = process.env.TEST_ADMIN_DATABASE_URL!;
  const name = `m_${randomBytes(6).toString('hex')}`;
  const c = new pg.Client({ connectionString: admin });
  await c.connect();
  await c.query(`create database ${name}`);
  const u = new URL(admin);
  u.pathname = `/${name}`;
  const onlyInit = await mkdtemp(path.join(tmpdir(), 'migrations-'));
  const db = new pg.Client({ connectionString: u.toString() });
  try {
    await copyFile(path.join(MIGRATIONS_DIR, '0001_init.sql'), path.join(onlyInit, '0001_init.sql'));
    assert.deepEqual((await migrate(u.toString(), silentLogger, onlyInit)).applied, ['0001_init.sql']);

    await db.connect();
    const { rows: snaps } = await db.query(
      `insert into official_snapshots (source, sha256, source_last_updated, raw, fetched_at)
       values ('flpt', 'a', '2026-11-17', '{}', '2026-11-28T06:30:00Z'),
              ('flpt', 'b', '2026-12-07', '{}', '2026-12-08T06:30:00Z')
       returning id`
    );

    const { applied } = await migrate(u.toString(), silentLogger);
    assert.ok(applied.includes('0002_official_ingest_runs.sql'));
    const { rows } = await db.query(
      'select source, status, snapshot_id, checked_at, reason from official_ingest_runs order by id'
    );
    assert.deepEqual(rows, [
      { source: 'flpt', status: 'inserted', snapshot_id: snaps[0].id, checked_at: new Date('2026-11-28T06:30:00Z'), reason: null },
      { source: 'flpt', status: 'inserted', snapshot_id: snaps[1].id, checked_at: new Date('2026-12-08T06:30:00Z'), reason: null },
    ]);
    // 0005: rows already stored were downloaded live
    const { rows: origins } = await db.query('select origin, archive_url from official_snapshots order by id');
    assert.deepEqual(origins, [
      { origin: 'live', archive_url: null },
      { origin: 'live', archive_url: null },
    ]);
    await assert.rejects(
      db.query("insert into official_snapshots (source, sha256, raw, origin) values ('flpt', 'c', '{}', 'archive')"),
      /official_snapshots_archive_url_check/
    );
  } finally {
    await db.end().catch(() => {});
    await rm(onlyInit, { recursive: true, force: true });
    await c.query(`drop database if exists ${name} with (force)`);
    await c.end();
  }
});

test('0004: default false, every existing row set to false, no explicit choice recorded', async () => {
  const admin = process.env.TEST_ADMIN_DATABASE_URL!;
  const name = `m_${randomBytes(6).toString('hex')}`;
  const c = new pg.Client({ connectionString: admin });
  await c.connect();
  await c.query(`create database ${name}`);
  const u = new URL(admin);
  u.pathname = `/${name}`;
  const upTo3 = await mkdtemp(path.join(tmpdir(), 'migrations-'));
  const db = new pg.Client({ connectionString: u.toString() });
  try {
    for (const file of ['0001_init.sql', '0002_official_ingest_runs.sql', '0003_official_step_times.sql']) {
      await copyFile(path.join(MIGRATIONS_DIR, file), path.join(upTo3, file));
    }
    await migrate(u.toString(), silentLogger, upTo3);
    await db.connect();
    const { rows: users } = await db.query(
      "insert into users (email, password_hash) values ('a@example.com', 'x'), ('b@example.com', 'x') returning id"
    );
    // before 0004: the old default (true, from the pre-selected switch) and an explicit false
    await db.query("insert into applications (user_id, program) values ($1, 'cec')", [users[0].id]);
    await db.query("insert into applications (user_id, program, stats_opt_in) values ($1, 'cec', false)", [users[1].id]);

    const { applied } = await migrate(u.toString(), silentLogger);
    assert.ok(applied.includes('0004_stats_opt_in_default_false.sql'));

    // pre-launch: no stored true was an explicit choice, so all are false and unchosen
    const { rows: after } = await db.query(
      'select user_id, stats_opt_in, stats_choice_at from applications order by user_id'
    );
    assert.equal(after.length, 2);
    for (const row of after) {
      assert.equal(row.stats_opt_in, false);
      assert.equal(row.stats_choice_at, null);
    }
    const { rows: def } = await db.query(
      `select column_default from information_schema.columns
        where table_name = 'applications' and column_name = 'stats_opt_in'`
    );
    assert.equal(def[0].column_default, 'false');
    const { rows: user3 } = await db.query(
      "insert into users (email, password_hash) values ('c@example.com', 'x') returning id"
    );
    const { rows: inserted } = await db.query(
      "insert into applications (user_id, program) values ($1, 'cec') returning stats_opt_in, stats_choice_at",
      [user3[0].id]
    );
    assert.equal(inserted[0].stats_opt_in, false);
    assert.equal(inserted[0].stats_choice_at, null);
  } finally {
    await db.end().catch(() => {});
    await rm(upTo3, { recursive: true, force: true });
    await c.query(`drop database if exists ${name} with (force)`);
    await c.end();
  }
});

test('0006 on a database at 0005 with existing users: all stay unconfirmed, nothing else changes', async () => {
  const admin = process.env.TEST_ADMIN_DATABASE_URL!;
  const name = `m_${randomBytes(6).toString('hex')}`;
  const c = new pg.Client({ connectionString: admin });
  await c.connect();
  await c.query(`create database ${name}`);
  const u = new URL(admin);
  u.pathname = `/${name}`;
  const upTo5 = await mkdtemp(path.join(tmpdir(), 'migrations-'));
  const db = new pg.Client({ connectionString: u.toString() });
  try {
    const before6 = (await readMigrations()).filter((f) => f.version < '0006');
    assert.deepEqual(
      before6.map((f) => f.version),
      ['0001', '0002', '0003', '0004', '0005']
    );
    for (const file of before6) await copyFile(path.join(MIGRATIONS_DIR, file.name), path.join(upTo5, file.name));
    await migrate(u.toString(), silentLogger, upTo5);
    await db.connect();

    // Production-like state: accounts with sessions, a pending reset code,
    // and an explicit yes to community statistics
    const { rows: users } = await db.query(
      `insert into users (email, password_hash) values ('a@example.com', 'x'), ('b@example.com', 'y')
       returning id`
    );
    await db.query(
      `insert into sessions (user_id, token_hash, expires_at) values ($1, 'h1', now() + interval '1 day')`,
      [users[0].id]
    );
    await db.query(
      `insert into password_resets (user_id, code_hash, expires_at) values ($1, 'c', now() + interval '15 minutes')`,
      [users[1].id]
    );
    await db.query(
      `insert into applications (user_id, program, stats_opt_in, stats_choice_at) values ($1, 'cec', true, now())`,
      [users[0].id]
    );

    const { applied } = await migrate(u.toString(), silentLogger);
    assert.deepEqual(applied, ['0006_email_verification.sql']);

    const { rows: after } = await db.query(
      'select email::text as email, password_hash, email_verified_at from users order by email'
    );
    assert.deepEqual(after, [
      { email: 'a@example.com', password_hash: 'x', email_verified_at: null },
      { email: 'b@example.com', password_hash: 'y', email_verified_at: null },
    ]);
    const counts = await db.query(
      `select (select count(*)::int from sessions) as sessions,
              (select count(*)::int from password_resets) as resets,
              (select count(*)::int from applications where stats_opt_in and stats_choice_at is not null) as sharing,
              (select count(*)::int from email_verifications) as verifications`
    );
    assert.deepEqual(counts.rows[0], { sessions: 1, resets: 1, sharing: 1, verifications: 0 });

    // The new tables cascade with the user and enforce one code per user
    await db.query(
      `insert into email_verifications (user_id, code_hash, expires_at) values ($1, 'v', now() + interval '15 minutes')`,
      [users[0].id]
    );
    await assert.rejects(
      db.query(
        `insert into email_verifications (user_id, code_hash, expires_at) values ($1, 'w', now() + interval '15 minutes')`,
        [users[0].id]
      ),
      /email_verifications_pkey/
    );
    await db.query('insert into email_verification_issues (user_id) values ($1)', [users[0].id]);
    await db.query('delete from users where id = $1', [users[0].id]);
    const left = await db.query(
      `select (select count(*)::int from email_verifications) as v,
              (select count(*)::int from email_verification_issues) as i`
    );
    assert.deepEqual(left.rows[0], { v: 0, i: 0 });
  } finally {
    await db.end().catch(() => {});
    await rm(upTo5, { recursive: true, force: true });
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
