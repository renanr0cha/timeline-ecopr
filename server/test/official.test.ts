import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { fetchFlpt, runIngest, SOURCE_URL, USER_AGENT } from '../src/ircc/ingest.ts';
import { parseFlpt } from '../src/ircc/parse.ts';
import { silentLogger } from '../src/logger.ts';
import { startScheduler } from '../src/scheduler.ts';
import { fixtureBytes, startTestServer, type TestServer } from './helpers.ts';

let s: TestServer;
const fixture = fixtureBytes();
const parsed = parseFlpt(JSON.parse(new TextDecoder().decode(fixture)));

function cohort(program: string, region: string, month: string) {
  const c = parsed.cohorts.find(
    (x) => x.program_key === program && x.region === region && x.application_month === month
  );
  assert.ok(c, `fixture has ${program}/${region}/${month}`);
  return c;
}
function program(key: string, region: string) {
  const p = parsed.programs.find((x) => x.program_key === key && x.region === region);
  assert.ok(p, `fixture has ${key}/${region}`);
  return p;
}

/** A fetch that serves `bytes` and records what it was asked. */
function fakeFetch(bytes: Uint8Array | string, status = 200) {
  const calls: Array<{ url: string; headers: Headers }> = [];
  const impl = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), headers: new Headers(init?.headers) });
    return new Response(typeof bytes === 'string' ? bytes : Buffer.from(bytes), { status });
  }) as typeof fetch;
  return { impl, calls };
}

async function userWithApplication(app: {
  program: string;
  region: string;
  application_received_date: string | null;
}) {
  const { token } = await s.signup();
  if (app) {
    const res = await s.api('PUT', '/v1/application', { token, body: { ...app, stats_opt_in: true } });
    assert.equal(res.status, 200);
  }
  return token;
}

async function snapshotCount(): Promise<number> {
  const { rows } = await s.db.pool.query('select count(*)::int as n from official_snapshots');
  return rows[0].n;
}

before(async () => {
  s = await startTestServer();
});
after(async () => {
  await s.close();
});

describe('before any snapshot', () => {
  test('estimate is null with no snapshot, and with no application', async () => {
    const withApp = await userWithApplication({ program: 'cec', region: 'roc', application_received_date: '2026-10-15' });
    assert.deepEqual((await s.api('GET', '/v1/official/estimate', { token: withApp })).body, {
      estimate: null,
      cohorts: [],
    });
  });
});

describe('ingestion', () => {
  test('failures are reported, never thrown, and store nothing', async () => {
    for (const f of [
      fakeFetch('not json'),
      fakeFetch('{}'),
      fakeFetch('{"wait-times": {}}'),
      fakeFetch('oops', 503),
    ]) {
      const result = await runIngest(s.db.pool, silentLogger, { fetchImpl: f.impl });
      assert.equal(result.status, 'failed');
    }
    const throwing = (async () => {
      throw new Error('network down');
    }) as typeof fetch;
    assert.deepEqual(await runIngest(s.db.pool, silentLogger, { fetchImpl: throwing }), {
      status: 'failed',
      reason: 'network down',
    });
    assert.equal(await snapshotCount(), 0);
  });

  test('download size limit: early reject on Content-Length, streaming abort otherwise', async () => {
    const limit = 1000;
    // declared too large: rejected before the body is read
    let pulled = 0;
    const declared = (async () => {
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          pulled++;
          controller.enqueue(new Uint8Array(100));
        },
      });
      return new Response(body, { headers: { 'content-length': String(limit + 1) } });
    }) as typeof fetch;
    await assert.rejects(fetchFlpt(declared, SOURCE_URL, limit), /Content-Length/);
    assert.ok(pulled <= 1, `pulled ${pulled} chunks`);

    // no Content-Length and an endless body: aborted as soon as the limit is passed
    let chunks = 0;
    let cancelled = false;
    let seenSignal: AbortSignal | undefined;
    const endless = (async (_url: string | URL | Request, init?: RequestInit) => {
      seenSignal = init?.signal ?? undefined;
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          chunks++;
          controller.enqueue(new Uint8Array(300));
        },
        cancel() {
          cancelled = true;
        },
      });
      return new Response(body);
    }) as typeof fetch;
    await assert.rejects(fetchFlpt(endless, SOURCE_URL, limit), /too large/);
    assert.ok(chunks <= 5, `read ${chunks} chunks`);
    assert.equal(cancelled, true);
    assert.equal(seenSignal?.aborted, true);

    // exactly at the limit is fine and returns every byte
    const exact = (async () =>
      new Response(new Uint8Array(limit).fill(7), { headers: { 'content-length': String(limit) } })) as typeof fetch;
    const bytes = await fetchFlpt(exact, SOURCE_URL, limit);
    assert.equal(bytes.byteLength, limit);
    assert.equal(bytes[limit - 1], 7);

    // through runIngest: reported as a failure, nothing stored
    const result = await runIngest(s.db.pool, silentLogger, { fetchImpl: endless, maxBytes: limit });
    assert.equal(result.status, 'failed');
    assert.equal(await snapshotCount(), 0);
  });

  test('fixture is ingested through the real parser; same sha256 twice -> one snapshot', async () => {
    const f = fakeFetch(fixture);
    const first = await runIngest(s.db.pool, silentLogger, { fetchImpl: f.impl });
    assert.equal(first.status, 'inserted');
    assert.equal(f.calls[0].url, SOURCE_URL);
    assert.equal(f.calls[0].headers.get('user-agent'), USER_AGENT);
    assert.doesNotMatch(USER_AGENT, /Mozilla/);
    if (first.status !== 'inserted') return;
    assert.equal(first.source_last_updated, '2026-11-17');
    assert.equal(first.programs, parsed.programs.length);
    assert.equal(first.cohorts, parsed.cohorts.length);
    assert.match(first.sha256, /^[0-9a-f]{64}$/);

    const second = await runIngest(s.db.pool, silentLogger, { fetchImpl: fakeFetch(fixture).impl });
    assert.deepEqual(second, { status: 'unchanged', sha256: first.sha256, snapshot_id: first.snapshot_id });
    assert.equal(await snapshotCount(), 1);

    const { rows } = await s.db.pool.query(
      `select (select count(*)::int from official_program_estimates where snapshot_id = $1) as programs,
              (select count(*)::int from official_cohort_estimates where snapshot_id = $1) as cohorts,
              (select source_last_updated from official_snapshots where id = $1) as updated,
              (select raw->'default-update'->>'flpt_interval' from official_snapshots where id = $1) as interval`,
      [first.snapshot_id]
    );
    assert.deepEqual(rows[0], {
      programs: parsed.programs.length,
      cohorts: parsed.cohorts.length,
      updated: '2026-11-17',
      interval: 'monthly',
    });
  });

  test('scheduler runs ingestion (idempotent) and can be disabled', async () => {
    const f = fakeFetch(fixture);
    const enabled = startScheduler(s.db.pool, silentLogger, {
      ingestEnabled: true,
      firstRunDelayMs: 60_000,
      fetchImpl: f.impl,
    });
    await enabled.runNow();
    await enabled.stop();
    assert.equal(f.calls.length, 1);
    assert.equal(await snapshotCount(), 1);

    const g = fakeFetch(fixture);
    const disabled = startScheduler(s.db.pool, silentLogger, {
      ingestEnabled: false,
      firstRunDelayMs: 5,
      fetchImpl: g.impl,
    });
    await new Promise((r) => setTimeout(r, 50));
    await disabled.runNow();
    await disabled.stop();
    assert.equal(g.calls.length, 0);
  });
});

describe('official estimate', () => {
  test('program not split by region matches "all"; cohorts are the 12 latest months, oldest first', async () => {
    const token = await userWithApplication({ program: 'cec', region: 'roc', application_received_date: '2026-10-15' });
    const res = await s.api('GET', '/v1/official/estimate', { token });
    assert.equal(res.status, 200);
    const { estimate, cohorts } = res.body;
    const c = cohort('cec', 'all', '2026-10-01');
    const p = program('cec', 'all');
    const { rows } = await s.db.pool.query('select id, fetched_at from official_snapshots');
    assert.deepEqual(estimate, {
      program: 'cec',
      region: 'roc',
      application_month: '2026-10-01',
      snapshot_id: rows[0].id,
      source_last_updated: '2026-11-17',
      fetched_at: rows[0].fetched_at.toISOString(),
      estimate_region: 'all',
      months_left: c.months_left,
      status: c.status,
      people_ahead: c.people_ahead,
      people_ahead_text: c.people_ahead_text,
      raw_text: c.raw_text,
      current_months: p.current_months,
      current_text: p.current_text,
      total_waiting: p.total_waiting,
      total_waiting_text: p.total_waiting_text,
    });
    assert.equal(estimate.months_left, 4);
    assert.equal(estimate.status, 'estimate');
    assert.equal(typeof estimate.people_ahead, 'number');

    const expectedMonths = parsed.cohorts
      .filter((x) => x.program_key === 'cec' && x.region === 'all')
      .map((x) => x.application_month)
      .sort()
      .slice(-12);
    assert.equal(expectedMonths.length, 12);
    assert.deepEqual(
      cohorts.map((x: any) => x.application_month),
      expectedMonths
    );
    assert.equal(cohorts[0].application_month, '2025-11-01');
    assert.equal(cohorts[11].application_month, '2026-10-01');
    assert.deepEqual(Object.keys(cohorts[0]).sort(), ['application_month', 'months_left', 'people_ahead', 'status']);
    const oct = cohorts[11];
    assert.deepEqual(oct, { application_month: '2026-10-01', months_left: 4, status: 'estimate', people_ahead: c.people_ahead });
  });

  test('region-specific program: roc and quebec get their own rows', async () => {
    for (const region of ['roc', 'quebec']) {
      const token = await userWithApplication({
        program: 'spousal-canada',
        region,
        application_received_date: '2025-03-20',
      });
      const { estimate, cohorts } = (await s.api('GET', '/v1/official/estimate', { token })).body;
      const c = cohort('spousal-canada', region, '2025-03-01');
      const p = program('spousal-canada', region);
      assert.equal(estimate.estimate_region, region);
      assert.equal(estimate.application_month, '2025-03-01');
      assert.equal(estimate.raw_text, c.raw_text);
      assert.equal(estimate.months_left, c.months_left);
      assert.equal(estimate.people_ahead_text, c.people_ahead_text);
      assert.equal(estimate.current_months, p.current_months);
      assert.equal(estimate.total_waiting, p.total_waiting);
      const expected = parsed.cohorts
        .filter((x) => x.program_key === 'spousal-canada' && x.region === region)
        .map((x) => x.application_month)
        .sort()
        .slice(-12);
      assert.deepEqual(
        cohorts.map((x: any) => x.application_month),
        expected
      );
      const last = parsed.cohorts.find(
        (x) => x.program_key === 'spousal-canada' && x.region === region && x.application_month === '2026-10-01'
      )!;
      assert.equal(cohorts.at(-1).months_left, last.months_left);
    }
  });

  test('no IRCC data for the program/month -> estimate with null fields', async () => {
    // fst: IRCC publishes nothing
    const fst = await userWithApplication({ program: 'fst', region: 'roc', application_received_date: '2026-01-10' });
    const a = (await s.api('GET', '/v1/official/estimate', { token: fst })).body;
    assert.equal(a.estimate.program, 'fst');
    assert.equal(a.estimate.application_month, '2026-01-01');
    assert.equal(typeof a.estimate.snapshot_id, 'number');
    for (const key of [
      'estimate_region',
      'months_left',
      'status',
      'people_ahead',
      'people_ahead_text',
      'raw_text',
      'current_months',
      'current_text',
      'total_waiting',
      'total_waiting_text',
    ]) {
      assert.equal(a.estimate[key], null, key);
    }
    assert.deepEqual(a.cohorts, []);

    // pgp: program-level row only (no cohorts in the fixture)
    const pgp = await userWithApplication({ program: 'pgp', region: 'quebec', application_received_date: '2025-06-01' });
    const b = (await s.api('GET', '/v1/official/estimate', { token: pgp })).body;
    assert.equal(b.estimate.estimate_region, 'quebec');
    assert.equal(b.estimate.current_months, program('pgp', 'quebec').current_months);
    assert.equal(b.estimate.status, null);
    assert.deepEqual(b.cohorts, []);

    // no received date: program figures, no cohort row, recent cohorts still listed
    const noDate = await userWithApplication({ program: 'cec', region: 'quebec', application_received_date: null });
    const d = (await s.api('GET', '/v1/official/estimate', { token: noDate })).body;
    assert.equal(d.estimate.application_month, null);
    assert.equal(d.estimate.status, null);
    assert.equal(d.estimate.months_left, null);
    assert.equal(d.estimate.current_months, 6);
    assert.equal(d.estimate.estimate_region, 'all');
    assert.equal(d.cohorts.length, 12);

    // month outside IRCC's range
    const early = await userWithApplication({ program: 'cec', region: 'roc', application_received_date: '2024-02-01' });
    const e = (await s.api('GET', '/v1/official/estimate', { token: early })).body;
    assert.equal(e.estimate.status, null);
    assert.equal(e.estimate.current_text, '6 months');
  });

  test('no application -> null', async () => {
    const { token } = await s.signup();
    assert.deepEqual((await s.api('GET', '/v1/official/estimate', { token })).body, { estimate: null, cohorts: [] });
  });

  test('latest snapshot wins', async () => {
    const doc = JSON.parse(new TextDecoder().decode(fixture));
    doc['wait-times']['cec-2026/10'] = '5 months left';
    const result = await runIngest(s.db.pool, silentLogger, { fetchImpl: fakeFetch(JSON.stringify(doc)).impl });
    assert.equal(result.status, 'inserted');
    assert.equal(await snapshotCount(), 2);
    const token = await userWithApplication({ program: 'cec', region: 'roc', application_received_date: '2026-10-02' });
    const { estimate, cohorts } = (await s.api('GET', '/v1/official/estimate', { token })).body;
    assert.equal(estimate.snapshot_id, result.status === 'inserted' ? result.snapshot_id : -1);
    assert.equal(estimate.months_left, 5);
    assert.equal(estimate.raw_text, '5 months left');
    assert.equal(cohorts.at(-1).months_left, 5);
  });

  test("exact region wins over 'all' when both exist", async () => {
    const { rows } = await s.db.pool.query(
      "select id from official_snapshots order by fetched_at desc, id desc limit 1"
    );
    const snap = rows[0].id;
    await s.db.pool.query(
      `insert into official_cohort_estimates
         (snapshot_id, program_key, region, application_month, months_left, status, people_ahead, people_ahead_text, raw_text)
       values ($1, 'cec', 'roc', '2026-10-01', 9, 'estimate', 123, 'About 123 people ahead of you', '9 months left')`,
      [snap]
    );
    await s.db.pool.query(
      `insert into official_program_estimates (snapshot_id, program_key, region, current_months, current_text)
       values ($1, 'cec', 'roc', 7, '7 months')`,
      [snap]
    );
    const roc = await userWithApplication({ program: 'cec', region: 'roc', application_received_date: '2026-10-20' });
    const r = (await s.api('GET', '/v1/official/estimate', { token: roc })).body;
    assert.equal(r.estimate.estimate_region, 'roc');
    assert.equal(r.estimate.months_left, 9);
    assert.equal(r.estimate.people_ahead, 123);
    assert.equal(r.estimate.current_months, 7);
    assert.deepEqual(r.cohorts, [
      { application_month: '2026-10-01', months_left: 9, status: 'estimate', people_ahead: 123 },
    ]);

    const qc = await userWithApplication({ program: 'cec', region: 'quebec', application_received_date: '2026-10-20' });
    const q = (await s.api('GET', '/v1/official/estimate', { token: qc })).body;
    assert.equal(q.estimate.estimate_region, 'all');
    assert.equal(q.estimate.months_left, 5);
    assert.equal(q.estimate.current_months, 6);
    assert.equal(q.cohorts.length, 12);
  });
});
