/**
 * Minimal migration runner: applies server/migrations/NNNN_name.sql in order.
 *
 * - Applied versions are recorded in schema_migrations (with the file's sha256).
 * - Each file runs in its own transaction together with its bookkeeping row.
 * - A session-level advisory lock serialises concurrent runners (two
 *   containers booting at once during a rolling deploy).
 */
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import pg from 'pg';

import type { Logger } from './logger.ts';

export const MIGRATIONS_DIR = fileURLToPath(new URL('../migrations/', import.meta.url));

// Arbitrary constant shared by every instance of this app.
const ADVISORY_LOCK_KEY = 7_340_162_011;

const FILE_PATTERN = /^(\d{4})_[a-z0-9_]+\.sql$/;

export interface MigrationFile {
  version: string;
  name: string;
  sql: string;
  sha256: string;
}

export async function readMigrations(dir = MIGRATIONS_DIR): Promise<MigrationFile[]> {
  const names = (await readdir(dir)).filter((n) => n.endsWith('.sql')).sort();
  const files: MigrationFile[] = [];
  const seen = new Set<string>();
  for (const name of names) {
    const m = FILE_PATTERN.exec(name);
    if (!m) throw new Error(`Bad migration file name: ${name} (expected NNNN_name.sql)`);
    if (seen.has(m[1])) throw new Error(`Duplicate migration version ${m[1]}`);
    seen.add(m[1]);
    const sql = await readFile(path.join(dir, name), 'utf8');
    files.push({ version: m[1], name, sql, sha256: createHash('sha256').update(sql).digest('hex') });
  }
  return files;
}

/** Apply pending migrations. Uses its own connection (no statement timeout). */
export async function migrate(
  databaseUrl: string,
  logger: Logger,
  dir = MIGRATIONS_DIR
): Promise<{ applied: string[] }> {
  const files = await readMigrations(dir);
  const client = new pg.Client({
    connectionString: databaseUrl,
    application_name: 'timeline-ecopr-migrate',
  });
  await client.connect();
  const applied: string[] = [];
  try {
    await client.query('select pg_advisory_lock($1)', [ADVISORY_LOCK_KEY]);
    try {
      await client.query(`
        create table if not exists schema_migrations (
          version text primary key,
          name text not null,
          sha256 text not null,
          applied_at timestamptz not null default now()
        )
      `);
      const { rows } = await client.query<{ version: string; sha256: string }>(
        'select version, sha256 from schema_migrations'
      );
      const done = new Map(rows.map((r) => [r.version, r.sha256]));

      for (const file of files) {
        const previous = done.get(file.version);
        if (previous !== undefined) {
          if (previous !== file.sha256) {
            logger.warn('migration file changed after it was applied', {
              migration: file.name,
            });
          }
          continue;
        }
        const started = Date.now();
        await client.query('begin');
        try {
          await client.query(file.sql);
          await client.query(
            'insert into schema_migrations (version, name, sha256) values ($1, $2, $3)',
            [file.version, file.name, file.sha256]
          );
          await client.query('commit');
        } catch (error) {
          await client.query('rollback').catch(() => {});
          throw new Error(`Migration ${file.name} failed: ${(error as Error).message}`, {
            cause: error,
          });
        }
        applied.push(file.name);
        logger.info('migration applied', { migration: file.name, ms: Date.now() - started });
      }
    } finally {
      await client.query('select pg_advisory_unlock($1)', [ADVISORY_LOCK_KEY]).catch(() => {});
    }
  } finally {
    await client.end().catch(() => {});
  }
  return { applied };
}
