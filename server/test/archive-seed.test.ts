/**
 * Archive seeding (src/ircc/seed.ts) with a small temporary seed directory
 * built from the test fixtures, plus integrity checks of the real bundle in
 * server/seed/.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { gunzipSync, gzipSync } from 'node:zlib';

import { ingestBytes, recordIngestRun } from '../src/ircc/ingest.ts';
import { ingestPtimeBytes, PTIME_SOURCE } from '../src/ircc/ingest-ptime.ts';
import { parseDurationDays, parseFlpt, parsePtimeNonCountry } from '../src/ircc/parse.ts';
import {
  prCardExcerpt,
  SEED_DIR,
  seedArchive,
  type FlptManifest,
  type PrCardSeed,
  type PrCardSeedEntry,
} from '../src/ircc/seed.ts';
import { silentLogger } from '../src/logger.ts';
import { fixtureBytes, ptimeFixtureBytes, startTestServer, type TestServer } from './helpers.ts';

const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

/** The trimmed fixture as another IRCC release. */
function flptRelease(date: string, cecOct: string, cecOctPeople = 'About 48,200 people ahead of you'): Uint8Array {
  const doc = JSON.parse(new TextDecoder().decode(fixtureBytes()));
  doc['default-update'].flpt_lastupdated = date;
  doc['wait-times']['cec-2026/10'] = cecOct;
  doc['people-ahead']['cec-2026/10'] = cecOctPeople;
  return new TextEncoder().encode(JSON.stringify(doc, null, 2));
}

const LIVE_DEC = flptRelease('December 7, 2026', 'About 1 month left', 'About 11,000 people ahead of you');
const ARCHIVE_MAY = flptRelease('May 12, 2026', '6 months left', 'About 60,900 people ahead of you');
const ARCHIVE_JUN = flptRelease('June 8, 2026', '5 months left', 'About 60,900 people ahead of you');
// Same IRCC date as the live December file, different bytes (e.g. re-saved)
const ARCHIVE_DEC_OTHER_BYTES = flptRelease('December 7, 2026', 'About 1 month left', 'About 10,999 people ahead of you');

function flptEntry(file: string, date: string, bytes: Uint8Array, capture: string) {
  return {
    file,
    source_last_updated: date,
    sha256: sha(bytes),
    bytes: bytes.byteLength,
    captured_at: capture,
    capture_url: `https://web.archive.org/web/${capture.replace(/\D/g, '').slice(0, 14)}id_/https://www.canada.ca/content/dam/ircc/documents/json/flpt-en.json`,
  };
}

function prEntry(date: string, rawText: string, capture: string, bytesSha: string): PrCardSeedEntry {
  return {
    source_last_updated: date,
    date_field: 'pr_card.lastupdated',
    raw_text: rawText,
    days: parseDurationDays(rawText),
    captured_at: capture,
    capture_url: `https://web.archive.org/web/${capture.replace(/\D/g, '').slice(0, 14)}id_/https://www.canada.ca/content/dam/ircc/documents/json/data-ptime-non-country-en.json`,
    sha256: bytesSha,
  };
}

let s: TestServer;
let seedDir: string;
let token: string;

async function writeSeed(dir: string, releases: Array<[string, Uint8Array, ReturnType<typeof flptEntry>]>, pr: PrCardSeedEntry[]) {
  await mkdir(path.join(dir, 'flpt'), { recursive: true });
  for (const [file, bytes] of releases) {
    await writeFile(path.join(dir, 'flpt', file), gzipSync(bytes));
  }
  const manifest: FlptManifest = {
    description: 'test',
    source_url: 'https://www.canada.ca/content/dam/ircc/documents/json/flpt-en.json',
    releases: releases.map(([, , entry]) => entry),
    skipped: [],
  };
  await writeFile(path.join(dir, 'flpt', 'manifest.json'), JSON.stringify(manifest));
  const prSeed: PrCardSeed = { description: 'test', source_url: 'x', entries: pr, skipped: [] };
  await writeFile(path.join(dir, 'pr-card-history.json'), JSON.stringify(prSeed));
}

async function count(sql: string, params: unknown[] = []): Promise<number> {
  const { rows } = await s.db.pool.query(`select count(*)::int as n from (${sql}) x`, params);
  return rows[0].n;
}

before(async () => {
  s = await startTestServer();
  token = (await s.signup()).token;
  await s.api('PUT', '/v1/application', {
    token,
    body: {
      program: 'cec',
      region: 'roc',
      application_received_date: '2026-10-15',
      stats_opt_in: false,
      stats_choice_explicit: true,
    },
  });

  // What production already has: live downloads of the newest releases
  const live = await ingestBytes(s.db.pool, LIVE_DEC, silentLogger);
  assert.equal(live.status, 'inserted');
  await recordIngestRun(s.db.pool, live as { status: 'inserted'; snapshot_id: number }, silentLogger);
  const livePtime = await ingestPtimeBytes(s.db.pool, ptimeFixtureBytes(), silentLogger);
  assert.equal(livePtime.status, 'inserted');
  await recordIngestRun(s.db.pool, livePtime as { status: 'inserted'; snapshot_id: number }, silentLogger, PTIME_SOURCE);

  seedDir = await mkdtemp(path.join(tmpdir(), 'seed-'));
  await writeSeed(
    seedDir,
    [
      ['2026-05-12.json.gz', ARCHIVE_MAY, flptEntry('2026-05-12.json.gz', '2026-05-12', ARCHIVE_MAY, '2026-05-15T06:39:28Z')],
      ['2026-06-08.json.gz', ARCHIVE_JUN, flptEntry('2026-06-08.json.gz', '2026-06-08', ARCHIVE_JUN, '2026-06-14T13:42:14Z')],
      // the release production downloaded itself, byte for byte
      ['2026-12-07.json.gz', LIVE_DEC, flptEntry('2026-12-07.json.gz', '2026-12-07', LIVE_DEC, '2026-12-10T07:48:54Z')],
      // a copy of the same release with different bytes: still "already stored" (by date)
      ['2026-12-07b.json.gz', ARCHIVE_DEC_OTHER_BYTES, flptEntry('2026-12-07b.json.gz', '2026-12-07', ARCHIVE_DEC_OTHER_BYTES, '2026-12-11T00:00:00Z')],
    ],
    [
      prEntry('2018-08-26', '62 days', '2018-09-09T13:31:47Z', 'a'.repeat(64)),
      prEntry('2021-03-23', '125 days', '2021-03-29T00:00:00Z', 'b'.repeat(64)),
      prEntry('2022-01-04', 'Not enough data', '2022-01-10T00:00:00Z', 'c'.repeat(64)),
      prEntry('2022-01-25', '90 days', '2022-01-30T00:00:00Z', 'd'.repeat(64)),
      // same bytes as the live fixture (sha256), as the real December 2026 capture is
      prEntry('2026-12-09', '37 days', '2026-12-10T07:48:54Z', sha(ptimeFixtureBytes())),
    ]
  );
});

after(async () => {
  if (seedDir) await rm(seedDir, { recursive: true, force: true });
  await s?.close();
});

describe('archive seeding', () => {
  test('stores older releases through the ingest path, skips releases already stored', async () => {
    const before = (await s.api('GET', '/v1/official/estimate', { token })).body.estimate;

    const summary = await seedArchive(s.db.pool, silentLogger, seedDir);
    assert.deepEqual(summary, {
      flpt: { bundled: 4, inserted: 2, present: 2, failed: 0 },
      ptime_nc: { bundled: 5, inserted: 4, present: 1, failed: 0 },
    });

    // stored like a live download: parsed rows, marked as archive, fetched_at = capture time
    const { rows } = await s.db.pool.query(
      `select s.source_last_updated, s.origin, s.archive_url, s.fetched_at,
              (select count(*)::int from official_cohort_estimates c where c.snapshot_id = s.id) as cohorts
         from official_snapshots s where s.source = 'flpt' order by s.source_last_updated`
    );
    assert.deepEqual(
      rows.map((r) => [r.source_last_updated, r.origin, r.fetched_at.toISOString(), r.cohorts > 0]),
      [
        ['2026-05-12', 'archive', '2026-05-15T06:39:28.000Z', true],
        ['2026-06-08', 'archive', '2026-06-14T13:42:14.000Z', true],
        ['2026-12-07', 'live', before.fetched_at, true],
      ]
    );
    assert.match(rows[0].archive_url, /^https:\/\/web\.archive\.org\/web\/20260515063928id_\//);
    assert.equal(rows[2].archive_url, null);

    // one 'seeded' run per stored release; they are not checks
    assert.equal(await count("select 1 from official_ingest_runs where status = 'seeded' and source = 'flpt'"), 2);
    assert.equal(await count("select 1 from official_ingest_runs where status = 'seeded' and source = 'ptime_nc'"), 4);

    // "current" is still the newest IRCC release, and checked_at is unchanged
    const afterSeed = (await s.api('GET', '/v1/official/estimate', { token })).body;
    assert.equal(afterSeed.estimate.snapshot_id, before.snapshot_id);
    assert.equal(afterSeed.estimate.source_last_updated, '2026-12-07');
    assert.equal(afterSeed.estimate.raw_text, 'About 1 month left');
    assert.equal(afterSeed.estimate.checked_at, before.checked_at);
    assert.equal(afterSeed.steps[0].source_last_updated, '2026-12-09');
    assert.equal(afterSeed.steps[0].days, 37);
  });

  test('a second run is a no-op', async () => {
    const snapshots = await count('select 1 from official_snapshots');
    const runs = await count('select 1 from official_ingest_runs');
    const summary = await seedArchive(s.db.pool, silentLogger, seedDir);
    assert.deepEqual(summary, {
      flpt: { bundled: 4, inserted: 0, present: 4, failed: 0 },
      ptime_nc: { bundled: 5, inserted: 0, present: 5, failed: 0 },
    });
    assert.equal(await count('select 1 from official_snapshots'), snapshots);
    assert.equal(await count('select 1 from official_ingest_runs'), runs);
  });

  test("a release stored without its 'seeded' row (process stopped in between) gets the row on the next boot", async () => {
    const { rows } = await s.db.pool.query(
      `delete from official_ingest_runs
        where id = (select min(id) from official_ingest_runs where status = 'seeded' and source = 'flpt')
       returning snapshot_id`
    );
    const snapshotId = rows[0].snapshot_id as number;
    const snapshots = await count('select 1 from official_snapshots');
    const summary = await seedArchive(s.db.pool, silentLogger, seedDir);
    assert.equal(summary.flpt.inserted, 0); // not stored again
    assert.equal(await count('select 1 from official_snapshots'), snapshots);
    assert.equal(
      await count("select 1 from official_ingest_runs where status = 'seeded' and snapshot_id = $1", [snapshotId]),
      1
    );
    assert.equal(await count("select 1 from official_ingest_runs where status = 'seeded' and source = 'flpt'"), 2);
    // and only once
    await seedArchive(s.db.pool, silentLogger, seedDir);
    assert.equal(await count("select 1 from official_ingest_runs where status = 'seeded'"), 6);
  });

  test('history is ordered by IRCC release date and says where each point came from', async () => {
    const { history, step_history } = (await s.api('GET', '/v1/official/estimate', { token })).body;
    assert.deepEqual(
      history.map((p: any) => [p.source_last_updated, p.origin, p.months_left, p.people_ahead, p.raw_text]),
      [
        ['2026-05-12', 'archive', 6, 60900, '6 months left'],
        ['2026-06-08', 'archive', 5, 60900, '5 months left'],
        ['2026-12-07', 'live', 1, 11000, 'About 1 month left'],
      ]
    );
    assert.equal(history[0].fetched_at, '2026-05-15T06:39:28.000Z');

    assert.deepEqual(
      step_history.map((p: any) => [p.step, p.source_last_updated, p.days, p.raw_text, p.origin]),
      [
        ['ecopr_to_pr_card', '2018-08-26', 62, '62 days', 'archive'],
        ['ecopr_to_pr_card', '2021-03-23', 125, '125 days', 'archive'],
        // one point per month: the later of the two January 2022 figures
        ['ecopr_to_pr_card', '2022-01-25', 90, '90 days', 'archive'],
        ['ecopr_to_pr_card', '2026-12-09', 37, '37 days', 'live'],
      ]
    );
  });

  test('a corrupt bundled file is skipped and logged; a missing seed directory is a no-op', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'seed-bad-'));
    try {
      const other = flptRelease('April 7, 2026', '7 months left');
      const entry = flptEntry('2026-04-07.json.gz', '2026-04-07', other, '2026-04-12T04:19:44Z');
      await writeSeed(dir, [['2026-04-07.json.gz', ARCHIVE_MAY, entry]], []);
      const summary = await seedArchive(s.db.pool, silentLogger, dir);
      assert.deepEqual(summary.flpt, { bundled: 1, inserted: 0, present: 0, failed: 1 });
      assert.equal(await count("select 1 from official_snapshots where source_last_updated = '2026-04-07'"), 0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
    const none = await seedArchive(s.db.pool, silentLogger, path.join(tmpdir(), 'no-such-seed-dir'));
    assert.deepEqual(none.flpt.bundled + none.ptime_nc.bundled, 0);
  });

  test('the PR card excerpt reads exactly as the archived file did', () => {
    const entry = prEntry('2018-08-26', '62 days', '2018-09-09T13:31:47Z', 'a'.repeat(64));
    const parsed = parsePtimeNonCountry(prCardExcerpt(entry));
    assert.equal(parsed.source_last_updated, '2018-08-26');
    assert.deepEqual(parsed.steps, [{ step: 'ecopr_to_pr_card', days: 62, raw_text: '62 days' }]);
    assert.deepEqual(parsed.warnings, []);
  });
});

describe('bundled seed (server/seed)', () => {
  const manifestPath = path.join(SEED_DIR, 'flpt', 'manifest.json');

  test('every flpt file matches its manifest entry and parses with the current parser', { skip: !existsSync(manifestPath) }, () => {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as FlptManifest;
    assert.ok(manifest.releases.length > 0);
    const dates = manifest.releases.map((r) => r.source_last_updated);
    assert.deepEqual(dates, [...dates].sort(), 'oldest first');
    assert.equal(new Set(dates).size, dates.length, 'one file per IRCC date');
    for (const release of manifest.releases) {
      const bytes = new Uint8Array(gunzipSync(readFileSync(path.join(SEED_DIR, 'flpt', release.file))));
      assert.equal(sha(bytes), release.sha256, release.file);
      assert.equal(bytes.byteLength, release.bytes, release.file);
      const parsed = parseFlpt(JSON.parse(new TextDecoder().decode(bytes)));
      assert.equal(parsed.source_last_updated, release.source_last_updated, release.file);
      assert.ok(parsed.programs.length > 20 && parsed.cohorts.length > 1000, release.file);
      assert.match(release.capture_url, /^https:\/\/web\.archive\.org\/web\/\d{14}id_\/https:\/\/www\.canada\.ca\//);
    }
  });

  test('every PR card entry reads the same with the current parser', { skip: !existsSync(path.join(SEED_DIR, 'pr-card-history.json')) }, () => {
    const seed = JSON.parse(readFileSync(path.join(SEED_DIR, 'pr-card-history.json'), 'utf8')) as PrCardSeed;
    assert.ok(seed.entries.length > 0);
    const dates = seed.entries.map((e) => e.source_last_updated);
    assert.deepEqual(dates, [...dates].sort());
    assert.equal(new Set(dates).size, dates.length);
    for (const entry of seed.entries) {
      const parsed = parsePtimeNonCountry(prCardExcerpt(entry));
      assert.equal(parsed.source_last_updated, entry.source_last_updated);
      assert.deepEqual(parsed.steps, [{ step: 'ecopr_to_pr_card', days: entry.days, raw_text: entry.raw_text }]);
      assert.match(entry.sha256, /^[0-9a-f]{64}$/);
    }
  });
});
