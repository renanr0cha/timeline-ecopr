/**
 * Community statistics: eligibility, rounding, masking and the endpoint's
 * parameters. Most figures are read with a fixed "today" (readCommunityFigures'
 * test option), so nothing depends on the day the tests run. The privacy
 * rules themselves are tested in stats-privacy.test.ts.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { readCommunityFigures } from '../src/routes/stats.ts';
import { addDays, startTestServer, type TestServer } from './helpers.ts';

let s: TestServer;
let token: string;

/** Current quarter Oct-Dec 2026, previous Jul-Sep 2026: the cohorts below are outside both. */
const TODAY = '2026-11-15';
const MAY = '2026-05-01'; // aor-p2 cohort
const JUNE = '2026-06-01'; // ecopr-pr_card and p2-ecopr cohorts
const APRIL = '2026-04-01'; // a 10-person cohort (quartiles shown)

/**
 * Insert a user directly. `application` null = no application row.
 * Accounts are 30 days old unless `ageDays` says otherwise (default minimum is 7),
 * and have a confirmed email unless `verified` is false.
 */
async function seedUser(
  entries: Array<[string, string]>,
  application: { program: string; stats_opt_in: boolean; explicit?: boolean } | null,
  ageDays = 30,
  verified = true
): Promise<string> {
  const { rows } = await s.db.pool.query(
    `insert into users (email, password_hash, created_at, email_verified_at)
     values (gen_random_uuid()::text || '@seed.test', 'x', now() - make_interval(days => $1),
             case when $2::boolean then now() end)
     returning id`,
    [ageDays, verified]
  );
  const id = rows[0].id as string;
  for (const [type, date] of entries) {
    await s.db.pool.query('insert into timeline_entries (user_id, entry_type, entry_date) values ($1, $2, $3)', [
      id,
      type,
      date,
    ]);
  }
  if (application) {
    await s.db.pool.query(
      `insert into applications (user_id, program, region, stats_opt_in, stats_choice_at)
       values ($1, $2, 'roc', $3, case when $4::boolean then now() end)`,
      [id, application.program, application.stats_opt_in, application.explicit ?? true]
    );
  }
  return id;
}

const read = (program: string | null, transition: string | null = null, minAccountAgeDays = 7) =>
  readCommunityFigures(s.db.pool, { program, transition, minAccountAgeDays }, { today: TODAY });

/** A DB-clock month `monthsAgo` months back (YYYY-MM-01). */
async function dbMonth(monthsAgo: number): Promise<string> {
  const { rows } = await s.db.pool.query(
    `select to_char(date_trunc('month', (now() at time zone 'utc')::date) - make_interval(months => $1), 'YYYY-MM-DD') as m`,
    [monthsAgo]
  );
  return rows[0].m as string;
}

before(async () => {
  s = await startTestServer();
  token = (await s.signup()).token;
  const cec = { program: 'cec', stats_opt_in: true };
  const fsw = { program: 'fsw', stats_opt_in: true };

  // cec aor-p2 starting in May: 10..50 days
  for (const [i, d] of [10, 20, 30, 40, 50].entries()) {
    await seedUser(
      [
        ['aor', addDays(MAY, i)],
        ['p2', addDays(MAY, i + d)],
      ],
      cec
    );
  }
  // fsw aor-p2 in May: one pair, hidden (and never added to the cec figures)
  await seedUser(
    [
      ['aor', addDays(MAY, 5)],
      ['p2', addDays(MAY, 65)],
    ],
    fsw
  );
  // still waiting for p2: 5 cec (shown) + 1 fsw
  for (let i = 0; i < 5; i++) await seedUser([['aor', addDays(MAY, 3)]], cec);
  await seedUser([['aor', addDays(MAY, 4)]], fsw);
  // end before start: neither completed nor waiting
  await seedUser(
    [
      ['aor', addDays(MAY, 10)],
      ['p2', addDays(MAY, 5)],
    ],
    cec
  );
  // excluded, each would pull the median down if counted:
  const quick: Array<[string, string]> = [
    ['aor', addDays(MAY, 1)],
    ['p2', addDays(MAY, 2)],
  ];
  for (let i = 0; i < 3; i++) await seedUser(quick, { program: 'cec', stats_opt_in: false }); // opted out
  await seedUser(quick, null); // no application row: not opted in
  // true without an explicit choice (pre-0004 row or an old build): not counted
  await seedUser(quick, { program: 'cec', stats_opt_in: true, explicit: false });
  await seedUser(quick, cec, 2); // account younger than 7 days
  await seedUser([['aor', addDays(MAY, 3)]], cec, 2); // young account, waiting: not counted as waiting either
  // email not confirmed (old enough, explicit yes): neither a pair nor waiting
  await seedUser(quick, cec, 30, false);
  await seedUser([['aor', addDays(MAY, 3)]], cec, 30, false);

  // fsw ecopr-pr_card starting in June: 1,2,3,4,40 days
  for (const d of [1, 2, 3, 4, 40]) {
    await seedUser(
      [
        ['ecopr', JUNE],
        ['pr_card', addDays(JUNE, d)],
      ],
      fsw
    );
  }
  // fsw p2-ecopr in June: only 4 completed pairs -> hidden; they wait for a PR card (4, masked)
  for (const d of [5, 6, 7, 8]) {
    await seedUser(
      [
        ['p2', addDays(JUNE, 1)],
        ['ecopr', addDays(JUNE, 1 + d)],
      ],
      fsw
    );
  }

  // cec ecopr-pr_card in April: 10 people, so p25/p75 are published
  for (let d = 1; d <= 10; d++) {
    await seedUser(
      [
        ['ecopr', APRIL],
        ['pr_card', addDays(APRIL, d * 10)],
      ],
      cec
    );
  }

  // 24-month range: Dec 2024 (23 months before Nov 2026) is the oldest start
  // month included, Nov 2024 is excluded
  for (const month of ['2024-12-01', '2024-11-01']) {
    for (let i = 0; i < 5; i++) {
      await seedUser(
        [
          ['aor', addDays(month, i)],
          ['p2', addDays(month, i + 100)],
        ],
        fsw,
        800
      );
    }
  }
});

after(async () => {
  await s?.close();
});

test('cec: explicit opt-in (with a recorded choice), confirmed email, account age, whole days, quartiles from 10, waiting count', async () => {
  const figures = await read('cec');
  assert.deepEqual(figures, {
    stats: [
      {
        transition_type: 'ecopr-pr_card',
        start_month: APRIL,
        count: 10,
        median_days: 55, // 50 and 60
        p25_days: 33, // 32.5 rounded to whole days
        p75_days: 78, // 77.5
        waiting_count: 0,
      },
      {
        transition_type: 'aor-p2',
        start_month: MAY,
        count: 5,
        median_days: 30,
        p25_days: null, // fewer than 10 people: median only
        p75_days: null,
        waiting_count: 5,
      },
    ],
    quarters: [],
  });
  for (const row of figures.stats as unknown as Array<Record<string, unknown>>) {
    for (const key of ['count', 'median_days', 'waiting_count']) {
      assert.ok(Number.isInteger(row[key]), `${key} is a whole number`);
    }
    assert.equal('min_days' in row || 'max_days' in row || 'avg_days' in row, false);
  }
});

test('fsw: small waiting count masked, 24-month range', async () => {
  const figures = await read('fsw');
  assert.deepEqual(
    figures.stats.map((r) => [r.transition_type, r.start_month, r.count, r.median_days, r.waiting_count]),
    [
      ['aor-p2', '2024-12-01', 5, 100, 0],
      // 4 p2-ecopr users reached ecopr in June without a pr_card: below 5, reported as 0
      ['ecopr-pr_card', JUNE, 5, 3, 0],
    ]
  );
});

test('transition filter selects whole rows', async () => {
  const one = await read('fsw', 'ecopr-pr_card');
  assert.deepEqual(
    one.stats.map((r) => [r.transition_type, r.start_month, r.count]),
    [['ecopr-pr_card', JUNE, 5]]
  );
  assert.deepEqual(await read('fsw', 'p2-ecopr'), { stats: [], quarters: [] });
  assert.deepEqual(await read('pgp', 'aor-p2'), { stats: [], quarters: [] });
});

test('minimum account age: 0 disables it; young accounts count for pairs and waiting', async () => {
  const withYoung = await read('cec', 'aor-p2', 0);
  const may = withYoung.stats.find((r) => r.start_month === MAY)!;
  // the young accounts are added; the unconfirmed ones (old enough) still are not
  assert.equal(may.count, 6);
  assert.equal(may.waiting_count, 6);
  assert.equal(may.median_days, 25); // [1, 10, 20, 30, 40, 50]

  // a larger minimum drops accounts younger than it (the 30-day-old seeds)
  const strict = await read('fsw', 'aor-p2', 60);
  assert.deepEqual(
    strict.stats.map((r) => r.start_month),
    ['2024-12-01']
  );
});

test('unconfirmed emails are left out of monthly rows, waiting counts and the quarter', async () => {
  // October 2026: in the current quarter for TODAY (Oct-Dec 2026)
  const OCT = '2026-10-01';
  const aip = { program: 'aip', stats_opt_in: true };
  for (const d of [10, 20, 30, 40, 50]) {
    await seedUser(
      [
        ['aor', addDays(OCT, 1)],
        ['p2', addDays(OCT, 1 + d)],
      ],
      aip
    );
  }
  for (let i = 0; i < 5; i++) await seedUser([['aor', addDays(OCT, 2)]], aip);
  // Five unconfirmed accounts with 0-day pairs and five waiting: would change
  // every figure below if they were counted
  for (let i = 0; i < 5; i++) {
    await seedUser(
      [
        ['aor', addDays(OCT, 3)],
        ['p2', addDays(OCT, 3)],
      ],
      aip,
      30,
      false
    );
    await seedUser([['aor', addDays(OCT, 3)]], aip, 30, false);
  }

  const expectedMonth = {
    transition_type: 'aor-p2',
    start_month: OCT,
    count: 5,
    median_days: 30,
    p25_days: null,
    p75_days: null,
    waiting_count: 5,
  };
  const expectedQuarter = {
    transition_type: 'aor-p2',
    quarter: '2026-Q4',
    from_month: OCT,
    to_month: '2026-12-01',
    count: 5,
    median_days: 30,
    p25_days: null,
    p75_days: null,
  };
  assert.deepEqual(await read('aip'), { stats: [expectedMonth], quarters: [expectedQuarter] });

  // Confirming the emails brings them in (the ten unconfirmed accounts above)
  await s.db.pool.query(
    `update users set email_verified_at = now()
      where email_verified_at is null
        and id in (select user_id from applications where program = 'aip')`
  );
  const after = await read('aip');
  assert.equal(after.stats[0].count, 10);
  assert.equal(after.stats[0].waiting_count, 10);
  assert.equal(after.quarters[0].count, 10);
});

test('endpoint: per program only; no or unknown program -> empty lists, not an error', async () => {
  // A cohort relative to the database clock, 9 months back: still inside the
  // 24 months and outside the current and previous quarter even if the month
  // changes while the test runs.
  const month = await dbMonth(9);
  for (const d of [3, 4, 5, 6, 7]) {
    await seedUser(
      [
        ['aor', month],
        ['p2', addDays(month, d)],
      ],
      { program: 'qsw', stats_opt_in: true }
    );
  }
  const res = await s.api('GET', '/v1/stats/community?program=qsw', { token });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, {
    stats: [
      {
        transition_type: 'aor-p2',
        start_month: month,
        count: 5,
        median_days: 5,
        p25_days: null,
        p75_days: null,
        waiting_count: 0,
      },
    ],
    quarters: [],
  });

  for (const query of ['', '?program=', '?program=bogus', '?transition=aor-p2', '?program=CEC']) {
    const empty = await s.api('GET', `/v1/stats/community${query}`, { token });
    assert.equal(empty.status, 200, query);
    assert.deepEqual(empty.body, { stats: [], quarters: [] }, query);
  }
});

test('invalid transition -> 400; auth required', async () => {
  const res = await s.api('GET', '/v1/stats/community?transition=aor-ecopr&program=cec', { token });
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, 'validation_error');
  const anon = await s.api('GET', '/v1/stats/community?program=cec');
  assert.equal(anon.status, 401);
});
