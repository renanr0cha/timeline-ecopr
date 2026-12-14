/**
 * Which stored file is "current": the newest IRCC release by IRCC's own date,
 * not the most recently stored row (older releases can be stored later, e.g.
 * by archive seeding). checked_at follows the current release.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { ingestBytes, recordIngestRun } from '../src/ircc/ingest.ts';
import { ingestPtimeBytes, PTIME_SOURCE } from '../src/ircc/ingest-ptime.ts';
import { silentLogger } from '../src/logger.ts';
import { fixtureBytes, ptimeFixtureBytes, startTestServer, type TestServer } from './helpers.ts';

let s: TestServer;
let token: string;

/** The trimmed fixture as another IRCC release: different date and one changed figure. */
function flptRelease(date: string, cecOct: string): Uint8Array {
  const doc = JSON.parse(new TextDecoder().decode(fixtureBytes()));
  doc['default-update'].flpt_lastupdated = date;
  doc['wait-times']['cec-2026/10'] = cecOct;
  return new TextEncoder().encode(JSON.stringify(doc));
}

function ptimeRelease(date: string, newPr: string): Uint8Array {
  const doc = JSON.parse(new TextDecoder().decode(ptimeFixtureBytes()));
  doc['default-update'].lastupdated = date;
  doc.pr_card.new_pr = newPr;
  return new TextEncoder().encode(JSON.stringify(doc));
}

before(async () => {
  s = await startTestServer();
  token = (await s.signup()).token;
  await s.api('PUT', '/v1/application', {
    token,
    body: {
      program: 'cec',
      region: 'roc',
      application_received_date: '2026-10-02',
      stats_opt_in: false,
      stats_choice_explicit: true,
    },
  });
});
after(async () => {
  await s?.close();
});

test('an older release stored after a newer one does not become current', async () => {
  const newer = await ingestBytes(s.db.pool, flptRelease('December 7, 2026', '3 months left'), silentLogger);
  assert.equal(newer.status, 'inserted');
  await recordIngestRun(s.db.pool, newer as { status: 'inserted'; snapshot_id: number }, silentLogger);
  const before = (await s.api('GET', '/v1/official/estimate', { token })).body.estimate;
  assert.equal(before.source_last_updated, '2026-12-07');
  assert.equal(before.months_left, 3);
  assert.ok(before.checked_at);

  // stored later (higher id, later fetched_at) but published earlier by IRCC
  const older = await ingestBytes(s.db.pool, flptRelease('October 9, 2026', '5 months left'), silentLogger);
  assert.equal(older.status, 'inserted');
  const after1 = (await s.api('GET', '/v1/official/estimate', { token })).body.estimate;
  assert.equal(after1.snapshot_id, newer.status === 'inserted' ? newer.snapshot_id : -1);
  assert.equal(after1.source_last_updated, '2026-12-07');
  assert.equal(after1.months_left, 3);

  // A successful check that found IRCC serving the older release does not
  // confirm the current one, so checked_at does not move
  await s.db.pool.query("update official_ingest_runs set checked_at = checked_at - interval '7 days'");
  const stale = (await s.api('GET', '/v1/official/estimate', { token })).body.estimate.checked_at;
  await recordIngestRun(
    s.db.pool,
    { status: 'unchanged', snapshot_id: older.status === 'inserted' ? older.snapshot_id : -1 },
    silentLogger
  );
  assert.equal((await s.api('GET', '/v1/official/estimate', { token })).body.estimate.checked_at, stale);
  // ... while a check that found the current release does
  await recordIngestRun(
    s.db.pool,
    { status: 'unchanged', snapshot_id: newer.status === 'inserted' ? newer.snapshot_id : -1 },
    silentLogger
  );
  const fresh = (await s.api('GET', '/v1/official/estimate', { token })).body.estimate.checked_at;
  assert.ok(Date.parse(fresh) > Date.parse(stale));
});

test('the PR card figure comes from the newest IRCC date, not the newest row', async () => {
  const newer = await ingestPtimeBytes(s.db.pool, ptimeRelease('December 9, 2026', '37 days'), silentLogger);
  assert.equal(newer.status, 'inserted');
  await recordIngestRun(s.db.pool, newer as { status: 'inserted'; snapshot_id: number }, silentLogger, PTIME_SOURCE);
  const older = await ingestPtimeBytes(s.db.pool, ptimeRelease('June 3, 2026', '40 days'), silentLogger);
  assert.equal(older.status, 'inserted');

  const { steps } = (await s.api('GET', '/v1/official/estimate', { token })).body;
  assert.equal(steps.length, 1);
  assert.equal(steps[0].source_last_updated, '2026-12-09');
  assert.equal(steps[0].days, 37);
  assert.ok(steps[0].checked_at);
  assert.equal(steps[0].origin, 'live');
});

test('an IRCC date more than 1 day after the download (a typo) does not pin "current"', async () => {
  // e.g. "December 7, 2062" typed for 2026: ignored, the fetch date is used instead
  const typo = await ingestBytes(s.db.pool, flptRelease('December 7, 2062', '9 months left'), silentLogger);
  assert.equal(typo.status, 'inserted');
  const typoId = typo.status === 'inserted' ? typo.snapshot_id : -1;
  // downloaded a month ago
  await s.db.pool.query(`update official_snapshots set fetched_at = now() - interval '30 days' where id = $1`, [
    typoId,
  ]);
  const newer = await ingestBytes(s.db.pool, flptRelease('December 8, 2026', '2 months left'), silentLogger);
  assert.equal(newer.status, 'inserted');
  const estimate = (await s.api('GET', '/v1/official/estimate', { token })).body.estimate;
  assert.equal(estimate.source_last_updated, '2026-12-08');
  assert.equal(estimate.months_left, 2);

  // a date at most 1 day after the download (time zones) is still IRCC's date
  await s.db.pool.query(
    `update official_snapshots set fetched_at = (source_last_updated - 1)::timestamp at time zone 'utc' where id = $1`,
    [typoId]
  );
  const ahead = (await s.api('GET', '/v1/official/estimate', { token })).body.estimate;
  assert.equal(ahead.snapshot_id, typoId);
  await s.db.pool.query('delete from official_snapshots where id = $1', [typoId]);
});

test('origin is exposed; an archived current file has no checked_at until a live check confirms it', async () => {
  // Only an archive copy newer than everything live (e.g. a fresh install
  // whose first download has not run yet)
  const archived = await ingestBytes(s.db.pool, flptRelease('December 11, 2026', '1 month left'), silentLogger, {
    origin: 'archive',
    fetchedAt: '2026-12-12T00:00:00Z',
    archiveUrl: 'https://web.archive.org/web/20261212000000id_/https://www.canada.ca/x.json',
  });
  assert.equal(archived.status, 'inserted');
  await recordIngestRun(s.db.pool, { status: 'seeded', snapshot_id: (archived as { snapshot_id: number }).snapshot_id }, silentLogger);
  const estimate = (await s.api('GET', '/v1/official/estimate', { token })).body.estimate;
  assert.equal(estimate.source_last_updated, '2026-12-11');
  assert.equal(estimate.origin, 'archive');
  assert.equal(estimate.checked_at, null); // the 'seeded' row is not a check
});
