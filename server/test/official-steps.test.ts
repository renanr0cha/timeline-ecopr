// IRCC's per-step figure (PR card for a new PR) from data-ptime-non-country-en.json:
// ingestion (ptime_nc source) and the additive `steps` field of GET /v1/official/estimate.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import {
  ingestPtimeBytes,
  PTIME_SOURCE_URL,
  runPtimeIngest,
} from '../src/ircc/ingest-ptime.ts';
import { SOURCE_URL, USER_AGENT } from '../src/ircc/ingest.ts';
import { silentLogger } from '../src/logger.ts';
import { startScheduler } from '../src/scheduler.ts';
import { fixtureBytes, ptimeFixtureBytes, startTestServer, type TestServer } from './helpers.ts';

let s: TestServer;
const fixture = ptimeFixtureBytes();

function fakeFetch(bytes: Uint8Array | string, status = 200) {
  const calls: Array<{ url: string; headers: Headers }> = [];
  const impl = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), headers: new Headers(init?.headers) });
    return new Response(typeof bytes === 'string' ? bytes : Buffer.from(bytes), { status });
  }) as typeof fetch;
  return { impl, calls };
}

/** The real file with pr_card.new_pr and the update date replaced. */
function docWith(newPr: unknown, lastUpdated = 'December 9, 2026'): string {
  const doc = JSON.parse(new TextDecoder().decode(fixture));
  doc['default-update'].lastupdated = lastUpdated;
  doc.pr_card.new_pr = newPr;
  return JSON.stringify(doc);
}

async function runs() {
  const { rows } = await s.db.pool.query(
    `select source, status, snapshot_id, reason from official_ingest_runs
      where source = 'ptime_nc' order by id`
  );
  return rows as Array<{ source: string; status: string; snapshot_id: number | null; reason: string | null }>;
}

async function stepRows() {
  const { rows } = await s.db.pool.query(
    `select st.step, st.days, st.raw_text, s.source_last_updated
       from official_step_times st join official_snapshots s on s.id = st.snapshot_id
      order by st.snapshot_id`
  );
  return rows;
}

async function getSteps(token: string) {
  const res = await s.api('GET', '/v1/official/estimate', { token });
  assert.equal(res.status, 200);
  return res.body;
}

before(async () => {
  s = await startTestServer();
});
after(async () => {
  await s?.close();
});

describe('ptime_nc ingestion', () => {
  test('before any ingest: steps is [] (additive; other fields unchanged)', async () => {
    const { token } = await s.signup();
    assert.deepEqual(await getSteps(token), {
      estimate: null,
      cohorts: [],
      history: [],
      steps: [],
      step_history: [],
    });
  });

  test('failures are recorded under ptime_nc, never thrown, and store nothing', async () => {
    for (const f of [
      fakeFetch('not json'),
      fakeFetch('{}'),
      fakeFetch('{"pr_card": {"existing_pr": "51 days"}}'),
      fakeFetch('[]'),
      fakeFetch('oops', 503),
    ]) {
      const result = await runPtimeIngest(s.db.pool, silentLogger, { fetchImpl: f.impl });
      assert.equal(result.status, 'failed');
    }
    const throwing = (async () => {
      throw new Error('network down');
    }) as typeof fetch;
    assert.deepEqual(await runPtimeIngest(s.db.pool, silentLogger, { fetchImpl: throwing }), {
      status: 'failed',
      reason: 'network down',
    });
    assert.deepEqual(
      (await runs()).map((r) => [r.status, r.snapshot_id, r.reason]),
      [
        ['failed', null, 'Upstream body is not JSON'],
        ['failed', null, 'Parsed no rows; not stored'],
        ['failed', null, 'Parsed no rows; not stored'],
        ['failed', null, 'Parsed no rows; not stored'],
        ['failed', null, 'Upstream returned HTTP 503'],
        ['failed', null, 'network down'],
      ]
    );
    const { rows } = await s.db.pool.query('select count(*)::int as n from official_snapshots');
    assert.equal(rows[0].n, 0);
  });

  test('size limit applies (1 MB by default; here a smaller one)', async () => {
    const big = fakeFetch('x'.repeat(5000));
    const result = await runPtimeIngest(s.db.pool, silentLogger, { fetchImpl: big.impl, maxBytes: 1000 });
    assert.equal(result.status, 'failed');
    assert.match(result.status === 'failed' ? result.reason : '', /too large/);
  });

  test('real file is ingested; same sha256 twice -> one snapshot, both checks recorded', async () => {
    const f = fakeFetch(fixture);
    const first = await runPtimeIngest(s.db.pool, silentLogger, { fetchImpl: f.impl });
    assert.equal(f.calls[0].url, PTIME_SOURCE_URL);
    assert.equal(f.calls[0].headers.get('user-agent'), USER_AGENT);
    assert.equal(first.status, 'inserted');
    if (first.status !== 'inserted') return;
    assert.equal(first.source_last_updated, '2026-12-09');
    assert.equal(first.steps, 1);
    assert.equal(first.warnings, 0);

    const second = await runPtimeIngest(s.db.pool, silentLogger, { fetchImpl: fakeFetch(fixture).impl });
    assert.deepEqual(second, { status: 'unchanged', sha256: first.sha256, snapshot_id: first.snapshot_id });
    const ok = (await runs()).filter((r) => r.status !== 'failed');
    assert.deepEqual(
      ok.map((r) => [r.status, r.snapshot_id]),
      [
        ['inserted', first.snapshot_id],
        ['unchanged', first.snapshot_id],
      ]
    );
    assert.deepEqual(await stepRows(), [
      { step: 'ecopr_to_pr_card', days: 37, raw_text: '37 days', source_last_updated: '2026-12-09' },
    ]);
    // the whole document is kept raw (e.g. existing_pr, not parsed today)
    const { rows } = await s.db.pool.query(
      "select raw->'pr_card'->>'existing_pr' as existing, source from official_snapshots where id = $1",
      [first.snapshot_id]
    );
    assert.deepEqual(rows[0], { existing: '51 days', source: 'ptime_nc' });
  });

  test('GET /v1/official/estimate returns steps even without an application', async () => {
    const { token } = await s.signup();
    const body = await getSteps(token);
    assert.equal(body.estimate, null);
    assert.deepEqual(body.cohorts, []);
    assert.deepEqual(body.history, []);
    assert.equal(body.steps.length, 1);
    const [step] = body.steps;
    assert.deepEqual(Object.keys(step).sort(), [
      'checked_at',
      'days',
      'fetched_at',
      'origin',
      'raw_text',
      'snapshot_id',
      'source_last_updated',
      'step',
    ]);
    assert.equal(step.step, 'ecopr_to_pr_card');
    assert.equal(step.days, 37);
    assert.equal(step.raw_text, '37 days');
    assert.equal(step.source_last_updated, '2026-12-09');
    assert.ok(Date.parse(step.checked_at) >= Date.parse(step.fetched_at));
  });

  test('history is kept; the latest file wins; "Not enough data" gives null days', async () => {
    const weeks = await runPtimeIngest(s.db.pool, silentLogger, {
      fetchImpl: fakeFetch(docWith('6 weeks', 'December 16, 2026')).impl,
    });
    assert.equal(weeks.status, 'inserted');
    const { token } = await s.signup();
    let [step] = (await getSteps(token)).steps;
    assert.deepEqual([step.days, step.raw_text, step.source_last_updated], [42, '6 weeks', '2026-12-16']);

    const none = await runPtimeIngest(s.db.pool, silentLogger, {
      fetchImpl: fakeFetch(docWith('Not enough data', 'December 23, 2026')).impl,
    });
    assert.equal(none.status, 'inserted');
    [step] = (await getSteps(token)).steps;
    assert.deepEqual([step.days, step.raw_text], [null, 'Not enough data']);

    assert.deepEqual(
      (await stepRows()).map((r) => [r.days, r.raw_text, r.source_last_updated]),
      [
        [37, '37 days', '2026-12-09'],
        [42, '6 weeks', '2026-12-16'],
        [null, 'Not enough data', '2026-12-23'],
      ]
    );
  });

  test('checked_at follows ptime_nc checks only; a failed check does not move it', async () => {
    const { token } = await s.signup();
    await s.db.pool.query("update official_ingest_runs set checked_at = checked_at - interval '7 days'");
    const before = (await getSteps(token)).steps[0].checked_at;
    assert.ok(Date.parse(before) < Date.now() - 6 * 86_400_000);

    await runPtimeIngest(s.db.pool, silentLogger, { fetchImpl: fakeFetch('oops', 500).impl });
    // an flpt check does not count for this source
    await s.db.pool.query("insert into official_ingest_runs (source, status) values ('flpt', 'unchanged')");
    assert.equal((await getSteps(token)).steps[0].checked_at, before);

    const unchanged = await runPtimeIngest(s.db.pool, silentLogger, {
      fetchImpl: fakeFetch(docWith('Not enough data', 'December 23, 2026')).impl,
    });
    assert.equal(unchanged.status, 'unchanged');
    assert.ok(Date.parse((await getSteps(token)).steps[0].checked_at) > Date.now() - 86_400_000);
  });

  test('ingestPtimeBytes is idempotent under concurrency', async () => {
    const bytes = new TextEncoder().encode(docWith('40 days', 'December 30, 2026'));
    const results = await Promise.all([
      ingestPtimeBytes(s.db.pool, bytes, silentLogger),
      ingestPtimeBytes(s.db.pool, bytes, silentLogger),
    ]);
    const ids = new Set(results.map((r) => (r.status === 'failed' ? -1 : r.snapshot_id)));
    assert.equal(ids.size, 1);
    assert.ok(!ids.has(-1));
    const { rows } = await s.db.pool.query(
      "select count(*)::int as n from official_step_times where raw_text = '40 days'"
    );
    assert.equal(rows[0].n, 1);
  });
});

describe('scheduler', () => {
  test('a daily run fetches both IRCC files; one failing does not stop the other', async () => {
    const calls: string[] = [];
    const impl = (async (url: string | URL | Request) => {
      calls.push(String(url));
      if (String(url) === SOURCE_URL) return new Response('down', { status: 503 });
      return new Response(Buffer.from(docWith('39 days', 'January 6, 2027')));
    }) as typeof fetch;
    const scheduler = startScheduler(s.db.pool, silentLogger, {
      ingestEnabled: true,
      firstRunDelayMs: 60_000,
      fetchImpl: impl,
    });
    await scheduler.runNow();
    await scheduler.stop();
    assert.deepEqual(calls, [SOURCE_URL, PTIME_SOURCE_URL]);
    const { rows } = await s.db.pool.query(
      'select source, status from official_ingest_runs order by id desc limit 2'
    );
    assert.deepEqual(rows, [
      { source: 'ptime_nc', status: 'inserted' },
      { source: 'flpt', status: 'failed' },
    ]);
    // the flpt fixture served to the ptime URL would simply fail to parse
    assert.equal(
      (await ingestPtimeBytes(s.db.pool, fixtureBytes(), silentLogger)).status,
      'failed'
    );
  });
});
