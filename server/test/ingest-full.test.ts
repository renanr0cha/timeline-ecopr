// Optional: ingest the full downloaded IRCC file (not committed) into a fresh database.
//   IRCC_FULL_FILE=/path/to/flpt-en.json npm test
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

import { ingestBytes } from '../src/ircc/ingest.ts';
import { parseFlpt } from '../src/ircc/parse.ts';
import { silentLogger } from '../src/logger.ts';
import { createTestDb } from './helpers.ts';

const file = process.env.IRCC_FULL_FILE;

test(
  'full real IRCC file is stored once with every parsed row',
  { skip: !file || !existsSync(file) ? 'IRCC_FULL_FILE not set' : false },
  async () => {
    const db = await createTestDb();
    try {
      const bytes = new Uint8Array(readFileSync(file!));
      const first = await ingestBytes(db.pool, bytes, silentLogger);
      assert.equal(first.status, 'inserted');
      const again = await ingestBytes(db.pool, bytes, silentLogger);
      assert.equal(again.status, 'unchanged');
      const { rows } = await db.pool.query(
        `select (select count(*)::int from official_snapshots) as snapshots,
                (select count(*)::int from official_program_estimates) as programs,
                (select count(*)::int from official_cohort_estimates) as cohorts`
      );
      const parsed = parseFlpt(JSON.parse(new TextDecoder().decode(bytes)));
      assert.deepEqual(rows[0], {
        snapshots: 1,
        programs: parsed.programs.length,
        cohorts: parsed.cohorts.length,
      });
    } finally {
      await db.drop();
    }
  }
);
