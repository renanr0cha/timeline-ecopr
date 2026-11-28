import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { getCommunityStatistics } from '../src/routes/stats.ts';
import { addDays, monthStart, startTestServer, type TestServer } from './helpers.ts';

let s: TestServer;
let token: string;

const M3 = monthStart(3); // aor-p2 cohort
const M2 = monthStart(2); // ecopr-pr_card and p2-ecopr cohorts

/**
 * Insert a user directly. `application` null = no application row.
 * Accounts are 30 days old unless `ageDays` says otherwise (default minimum is 7).
 */
async function seedUser(
  entries: Array<[string, string]>,
  application: { program: string; stats_opt_in: boolean } | null,
  ageDays = 30
): Promise<string> {
  const { rows } = await s.db.pool.query(
    `insert into users (email, password_hash, created_at)
     values (gen_random_uuid()::text || '@seed.test', 'x', now() - make_interval(days => $1))
     returning id`,
    [ageDays]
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
      "insert into applications (user_id, program, region, stats_opt_in) values ($1, $2, 'roc', $3)",
      [id, application.program, application.stats_opt_in]
    );
  }
  return id;
}

before(async () => {
  s = await startTestServer();
  token = (await s.signup()).token;
  const cec = { program: 'cec', stats_opt_in: true };
  const fsw = { program: 'fsw', stats_opt_in: true };

  // aor-p2 starting in M3: 10..60 days. U1-U5 cec, U6 fsw.
  const days = [10, 20, 30, 40, 50, 60];
  for (let i = 0; i < days.length; i++) {
    await seedUser(
      [
        ['aor', addDays(M3, i)],
        ['p2', addDays(M3, i + days[i])],
      ],
      i < 5 ? cec : fsw
    );
  }
  // still waiting for p2: 4 cec + 1 fsw = 5 overall (shown), 4 for cec (masked to 0)
  for (let i = 0; i < 4; i++) await seedUser([['aor', addDays(M3, 3)]], cec);
  await seedUser([['aor', addDays(M3, 4)]], fsw);
  // end before start: neither completed nor waiting
  await seedUser(
    [
      ['aor', addDays(M3, 10)],
      ['p2', addDays(M3, 5)],
    ],
    cec
  );
  // excluded, each would pull the median down if counted:
  const quick: Array<[string, string]> = [
    ['aor', addDays(M3, 1)],
    ['p2', addDays(M3, 2)],
  ];
  for (let i = 0; i < 3; i++) await seedUser(quick, { program: 'cec', stats_opt_in: false }); // opted out
  await seedUser(quick, null); // no application row: not opted in
  await seedUser(quick, cec, 2); // account younger than 7 days
  await seedUser([['aor', addDays(M3, 3)]], cec, 2); // young account, waiting: not counted as waiting either

  // ecopr-pr_card starting in M2: 1,2,3,4,40 days
  for (const d of [1, 2, 3, 4, 40]) {
    await seedUser(
      [
        ['ecopr', M2],
        ['pr_card', addDays(M2, d)],
      ],
      fsw
    );
  }

  // p2-ecopr in M2: only 4 completed pairs -> hidden
  for (const d of [5, 6, 7, 8]) {
    await seedUser(
      [
        ['p2', addDays(M2, 1)],
        ['ecopr', addDays(M2, 1 + d)],
      ],
      fsw
    );
  }

  // window: 23 months ago is the oldest included start month, 24 months ago is excluded
  for (const ago of [23, 24]) {
    for (let i = 0; i < 5; i++) {
      await seedUser(
        [
          ['aor', monthStart(ago, i)],
          ['p2', monthStart(ago, i + 100)],
        ],
        fsw,
        800
      );
    }
  }
});

after(async () => {
  await s.close();
});

test('community statistics: explicit opt-in, account age, whole days, masked waiting, window, ordering', async () => {
  const res = await s.api('GET', '/v1/stats/community', { token });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, {
    stats: [
      {
        transition_type: 'aor-p2',
        start_month: monthStart(23),
        count: 5,
        median_days: 100,
        p25_days: 100,
        p75_days: 100,
        waiting_count: 0,
      },
      {
        transition_type: 'aor-p2',
        start_month: M3,
        count: 6,
        median_days: 35,
        p25_days: 23, // 22.5 rounded to whole days
        p75_days: 48, // 47.5
        waiting_count: 5,
      },
      {
        transition_type: 'ecopr-pr_card',
        start_month: M2,
        count: 5,
        median_days: 3,
        p25_days: 2,
        p75_days: 4,
        // 4 p2-ecopr users reached ecopr in M2 without a pr_card: below 5, reported as 0
        waiting_count: 0,
      },
    ],
  });
  for (const row of res.body.stats as Array<Record<string, unknown>>) {
    for (const key of ['count', 'median_days', 'p25_days', 'p75_days', 'waiting_count']) {
      assert.equal(typeof row[key], 'number', key);
      assert.ok(Number.isInteger(row[key]), `${key} is a whole number`);
    }
    assert.equal('min_days' in row || 'max_days' in row || 'avg_days' in row, false);
  }
});

test('transition filter', async () => {
  const res = await s.api('GET', '/v1/stats/community?transition=ecopr-pr_card', { token });
  assert.equal(res.status, 200);
  assert.deepEqual(
    res.body.stats.map((r: any) => [r.transition_type, r.start_month, r.count]),
    [['ecopr-pr_card', M2, 5]]
  );
  const none = await s.api('GET', '/v1/stats/community?transition=p2-ecopr', { token });
  assert.deepEqual(none.body, { stats: [] });
});

test('program filter: only users whose application has that program; small waiting count masked', async () => {
  const res = await s.api('GET', '/v1/stats/community?program=cec', { token });
  assert.deepEqual(res.body, {
    stats: [
      {
        transition_type: 'aor-p2',
        start_month: M3,
        count: 5,
        median_days: 30,
        p25_days: 20,
        p75_days: 40,
        waiting_count: 0, // 4 cec users are waiting
      },
    ],
  });
  const both = await s.api('GET', '/v1/stats/community?transition=aor-p2&program=pgp', { token });
  assert.deepEqual(both.body, { stats: [] });
});

test('minimum account age: 0 disables it; young accounts count for pairs and waiting', async () => {
  const withYoung = await getCommunityStatistics(s.db.pool, 'aor-p2', null, 0);
  const m3 = withYoung.find((r) => r.start_month === M3)!;
  assert.equal(m3.count, 7);
  assert.equal(m3.waiting_count, 6);
  assert.equal(m3.median_days, 30); // [1, 10, 20, 30, 40, 50, 60]

  // a larger minimum drops accounts younger than it (the 30-day-old seeds)
  const strict = await getCommunityStatistics(s.db.pool, 'aor-p2', null, 60);
  assert.deepEqual(
    strict.map((r) => r.start_month),
    [monthStart(23)]
  );
});

test('invalid transition -> 400; auth required', async () => {
  const res = await s.api('GET', '/v1/stats/community?transition=aor-ecopr', { token });
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, 'validation_error');
  const anon = await s.api('GET', '/v1/stats/community');
  assert.equal(anon.status, 401);
});
