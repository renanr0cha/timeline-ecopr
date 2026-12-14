/**
 * Privacy rules of the community statistics (see the comment at the top of
 * src/routes/stats.ts): each test reproduces an attack that worked against
 * the earlier rules and checks that it no longer does.
 *
 * Figures are read with a fixed "today" (readCommunityFigures' test option),
 * so no test depends on the day or month it runs in. Each scenario uses its
 * own program, so scenarios do not see each other's people.
 */
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import {
  pickQuarters,
  readCommunityFigures,
  STATS_MIN_GROUP_SIZE,
  STATS_MIN_QUARTILE_SIZE,
  type CommunityFigures,
  type CommunityQuarter,
  type CommunityStat,
  type QuarterCandidate,
} from '../src/routes/stats.ts';
import { addDays, startTestServer, type TestServer } from './helpers.ts';

let s: TestServer;
let token: string;

/** One opted-in person (30-day-old account, confirmed email) with a completed pair, or only a start date. */
async function person(program: string, start: [string, string], end?: [string, string]): Promise<void> {
  const { rows } = await s.db.pool.query(
    `insert into users (email, password_hash, created_at, email_verified_at)
     values (gen_random_uuid()::text || '@seed.test', 'x', now() - interval '30 days', now())
     returning id`
  );
  const id = rows[0].id as string;
  for (const [type, date] of end ? [start, end] : [start]) {
    await s.db.pool.query('insert into timeline_entries (user_id, entry_type, entry_date) values ($1, $2, $3)', [
      id,
      type,
      date,
    ]);
  }
  await s.db.pool.query(
    `insert into applications (user_id, program, region, stats_opt_in, stats_choice_at)
     values ($1, $2, 'roc', true, now())`,
    [id, program]
  );
}

/** aor -> p2 starting on `start`, taking `days` */
const aorP2 = (program: string, start: string, days: number) =>
  person(program, ['aor', start], ['p2', addDays(start, days)]);

const read = (program: string | null, today: string, transition: string | null = null) =>
  readCommunityFigures(s.db.pool, { program, transition, minAccountAgeDays: 7 }, { today });

/** A DB-clock month `monthsAgo` months back (YYYY-MM-01). */
async function dbMonth(monthsAgo: number): Promise<string> {
  const { rows } = await s.db.pool.query(
    `select to_char(date_trunc('month', (now() at time zone 'utc')::date) - make_interval(months => $1), 'YYYY-MM-DD') as m`,
    [monthsAgo]
  );
  return rows[0].m as string;
}

const monthsOf = (q: CommunityQuarter) => [q.from_month, q.to_month];
const overlaps = (a: CommunityQuarter, b: CommunityQuarter) =>
  a.from_month <= b.to_month && b.from_month <= a.to_month;

before(async () => {
  s = await startTestServer();
  token = (await s.signup()).token;
});

after(async () => {
  await s?.close();
});

describe('1. one granularity: per program only', () => {
  test('a single FSW person cannot be recovered by subtracting CEC from "all programs"', async () => {
    // The reviewer's example. Month 9 back on the database clock: inside the
    // 24 months, outside the current and previous quarter, also if the month
    // changes during the test.
    const m = await dbMonth(9);
    for (const d of [30, 40, 50, 60, 70]) await aorP2('cec', m, d);
    await aorP2('fsw', m, 55); // x = 55
    // waiting: 4 cec + 1 fsw (5 in all, which the old unfiltered figure showed)
    for (let i = 0; i < 4; i++) await person('cec', ['aor', m]);
    await person('fsw', ['aor', m]);

    const responses: Array<[string, CommunityFigures]> = [];
    for (const query of [
      '',
      '?transition=aor-p2',
      '?program=cec',
      '?program=cec&transition=aor-p2',
      '?program=fsw',
      '?program=fsw&transition=aor-p2',
      '?program=bogus',
      '?program=',
    ]) {
      const res = await s.api('GET', `/v1/stats/community${query}`, { token });
      assert.equal(res.status, 200, query);
      responses.push([query, res.body]);
    }
    const rowsForM = responses.flatMap(([query, body]) =>
      body.stats.filter((r) => r.start_month === m).map((r) => ({ query, ...r }))
    );
    // Only the CEC group is ever published for month M: count 5, never 6;
    // no response holds a second, overlapping group to subtract it from.
    assert.ok(rowsForM.length > 0);
    for (const row of rowsForM) {
      assert.match(row.query, /program=cec/);
      assert.equal(row.count, 5);
      assert.equal(row.median_days, 50);
      assert.equal(row.p25_days, null);
      assert.equal(row.p75_days, null);
      assert.equal(row.waiting_count, 0); // 4 cec waiting: masked; the 5th (fsw) is never added
    }
    for (const [query, body] of responses) {
      if (!query.includes('program=cec')) assert.deepEqual(body, { stats: [], quarters: [] }, query);
    }
  });
});

describe('2. fixed calendar quarters instead of sliding windows', () => {
  // fst aor-p2: 1 person in Oct, 3 in Nov, 2 in Dec 2025; no month reaches 5
  // p2-ecopr (fst): 5 people in Q4 2025, then 5 in Feb 2026 (the current quarter takes over)
  before(async () => {
    await aorP2('fst', '2025-10-05', 10); // the "October person"
    for (const d of [11, 12, 13]) await aorP2('fst', '2025-11-03', d);
    for (const d of [14, 15]) await aorP2('fst', '2025-12-02', d);

    for (const [start, d] of [
      ['2025-10-10', 5],
      ['2025-10-11', 6],
      ['2025-11-10', 7],
      ['2025-11-11', 8],
      ['2025-12-10', 9],
    ] as const) {
      await person('fst', ['p2', start], ['ecopr', addDays(start, d)]);
    }
    for (const d of [20, 21, 22, 23, 24]) {
      await person('fst', ['p2', '2026-02-01'], ['ecopr', addDays('2026-02-01', d)]);
    }
  });

  test('Dec 31 and Jan 1 publish the same quarter: the October person cannot be isolated', async () => {
    const dec31 = await read('fst', '2025-12-31', 'aor-p2');
    const jan1 = await read('fst', '2026-01-01', 'aor-p2');
    const expected: CommunityQuarter = {
      transition_type: 'aor-p2',
      quarter: '2025-Q4',
      from_month: '2025-10-01',
      to_month: '2025-12-01',
      count: 6,
      median_days: 13, // [10, 11, 12, 13, 14, 15]: 12.5
      p25_days: null,
      p75_days: null,
    };
    assert.deepEqual(dec31.quarters, [expected]); // as the current quarter
    assert.deepEqual(jan1.quarters, [expected]); // as the previous quarter: identical
    // the old rule published Oct-Dec (6) on Dec 31 and Nov-Jan (5) on Jan 1
    assert.ok(![...dec31.quarters, ...jan1.quarters].some((q) => q.from_month === '2025-11-01'));
  });

  test('every day for five months, published periods are identical or disjoint', async () => {
    const seen = new Map<string, CommunityQuarter[]>();
    for (let day = '2025-11-20'; day <= '2026-04-20'; day = addDays(day, 1)) {
      const { quarters } = await read('fst', day);
      for (const q of quarters) {
        // always exactly one calendar quarter
        assert.match(q.from_month, /^\d{4}-(01|04|07|10)-01$/);
        const lastMonth = String(Number(q.from_month.slice(5, 7)) + 2).padStart(2, '0');
        assert.equal(q.to_month, `${q.from_month.slice(0, 4)}-${lastMonth}-01`);
        const earlier = seen.get(q.transition_type) ?? [];
        for (const e of earlier) {
          if (overlaps(e, q)) assert.deepEqual(q, e, `${day}: ${monthsOf(q)} overlaps ${monthsOf(e)}`);
        }
        seen.set(q.transition_type, [...earlier, q]);
      }
    }
    // p2-ecopr switched from Q4 2025 (previous quarter) to Q1 2026 (current): disjoint
    const p2 = [...new Set(seen.get('p2-ecopr')!.map((q) => q.quarter))];
    assert.deepEqual(p2, ['2025-Q4', '2026-Q1']);
  });
});

describe('2b. no fallback to a longer period', () => {
  test('3 people in each of two quarters: nothing is pooled (the old rule published a 6-month window of 6)', async () => {
    for (const d of [1, 2, 3]) await aorP2('pnp-ee', '2025-11-05', d);
    for (const d of [4, 5, 6]) await aorP2('pnp-ee', '2025-08-05', d);
    for (const today of ['2025-11-30', '2025-12-31', '2026-01-01', '2026-02-15']) {
      assert.deepEqual(await read('pnp-ee', today), { stats: [], quarters: [] }, today);
    }
  });
});

describe('2c. quarter vs published months', () => {
  test('withheld when the people outside published months are 1 to 4', async () => {
    // spousal-canada aor-p2: Nov 2025 has 5 (published as a month) + 2 in Oct
    for (const d of [10, 11, 12, 13, 14]) await aorP2('spousal-canada', '2025-11-02', d);
    for (const d of [30, 31]) await aorP2('spousal-canada', '2025-10-02', d);
    const f = await read('spousal-canada', '2025-12-15');
    assert.deepEqual(
      f.stats.map((r) => [r.start_month, r.count]),
      [['2025-11-01', 5]]
    );
    assert.deepEqual(f.quarters, []); // 7 - 5 = 2 people would be isolated
  });
});

describe('3. quartiles only from 10 people', () => {
  test('one chosen 0-day account no longer exposes three real values', async () => {
    const m = '2025-05-01'; // outside the quarters of 2025-12-15
    for (const d of [20, 30, 40, 50]) {
      await person('pnp-base', ['ecopr', m], ['pr_card', addDays(m, d)]);
    }
    await person('pnp-base', ['ecopr', m], ['pr_card', m]); // the attacker: 0 days
    let row = (await read('pnp-base', '2025-12-15')).stats[0];
    // before: p25 = 20, median = 30, p75 = 40, three real people's exact values
    assert.deepEqual([row.count, row.median_days, row.p25_days, row.p75_days], [5, 30, null, null]);

    for (const d of [60, 70, 80, 90]) {
      await person('pnp-base', ['ecopr', m], ['pr_card', addDays(m, d)]);
    }
    row = (await read('pnp-base', '2025-12-15')).stats[0];
    assert.deepEqual([row.count, row.p25_days, row.p75_days], [9, null, null]);

    await person('pnp-base', ['ecopr', m], ['pr_card', addDays(m, 100)]);
    row = (await read('pnp-base', '2025-12-15')).stats[0];
    assert.deepEqual([row.count, row.median_days, row.p25_days, row.p75_days], [10, 55, 33, 78]);
  });

  test('the same for the pooled quarter', async () => {
    // caregiver aor-p2 in Q4 2025, spread over months so none is published alone
    const starts = ['2025-10-05', '2025-10-06', '2025-11-05', '2025-11-06', '2025-12-05'];
    for (const [i, start] of starts.entries()) await aorP2('caregiver', start, 10 + i);
    let q = (await read('caregiver', '2025-12-20')).quarters[0];
    assert.deepEqual([q.count, q.median_days, q.p25_days, q.p75_days], [5, 12, null, null]);
    for (const [i, start] of starts.entries()) await aorP2('caregiver', start, 20 + i);
    q = (await read('caregiver', '2025-12-20')).quarters[0];
    assert.equal(q.count, 10);
    assert.equal(typeof q.p25_days, 'number');
    assert.equal(typeof q.p75_days, 'number');
  });
});

describe('4. monthly rows and the quarter come from one snapshot', () => {
  test('rows committed between the two reads are not seen by the second one', async () => {
    // aip aor-p2: 5 in Nov 2025 (a published month), nothing else in Q4
    for (const d of [10, 11, 12, 13, 14]) await aorP2('aip', '2025-11-02', d);
    const f = await readCommunityFigures(
      s.db.pool,
      { program: 'aip', transition: null, minAccountAgeDays: 7 },
      {
        today: '2025-12-20',
        // three more people in December, committed after the monthly read
        afterMonthlyRead: async () => {
          for (const d of [20, 21, 22]) await aorP2('aip', '2025-12-01', d);
        },
      }
    );
    assert.deepEqual(
      f.stats.map((r) => [r.start_month, r.count]),
      [['2025-11-01', 5]]
    );
    // Same snapshot: the quarter holds the same 5 people (R = 0). Reading the
    // quarter outside the snapshot would have counted 8 against monthly rows
    // that do not show the December people.
    assert.deepEqual(
      f.quarters.map((q) => [q.quarter, q.count]),
      [['2025-Q4', 5]]
    );
    // the next read sees all 8: R = 3, so the quarter is withheld
    const next = await read('aip', '2025-12-20');
    assert.deepEqual(next.quarters, []);
  });
});

describe('pickQuarters', () => {
  const candidate = (quartersAgo: number, count: number): QuarterCandidate => ({
    transition_type: 'aor-p2',
    quarters_ago: quartersAgo,
    from_month: quartersAgo === 0 ? '2025-10-01' : '2025-07-01',
    to_month: quartersAgo === 0 ? '2025-12-01' : '2025-09-01',
    count,
    median_days: 30,
    p25_days: 20,
    p75_days: 40,
  });
  const month = (start_month: string, count: number): CommunityStat => ({
    transition_type: 'aor-p2',
    start_month,
    count,
    median_days: 1,
    p25_days: null,
    p75_days: null,
    waiting_count: 0,
  });

  test('R = people outside published months must be 0 or at least 5; current quarter first', () => {
    assert.equal(STATS_MIN_GROUP_SIZE, 5);
    assert.equal(STATS_MIN_QUARTILE_SIZE, 10);
    // R = 0: the quarter is exactly its published months
    assert.equal(pickQuarters([candidate(0, 5)], [month('2025-11-01', 5)])[0].count, 5);
    // R between 1 and 4 in the current quarter -> the previous quarter if it qualifies
    for (const r of [1, 2, 3, 4]) {
      const picked = pickQuarters([candidate(0, 5 + r), candidate(1, 6)], [month('2025-11-01', 5)]);
      assert.deepEqual(
        picked.map((q) => q.quarter),
        ['2025-Q3'],
        `R=${r}`
      );
    }
    // R >= 5
    assert.equal(pickQuarters([candidate(0, 10)], [month('2025-12-01', 5)])[0].quarter, '2025-Q4');
    // months outside the quarter do not count as published inside it
    assert.deepEqual(pickQuarters([candidate(0, 7)], [month('2025-09-01', 5)]).length, 1);
    assert.deepEqual(pickQuarters([candidate(0, 7)], [month('2025-10-01', 5)]), []);
    // fewer than 5 -> never
    assert.deepEqual(pickQuarters([candidate(0, 4), candidate(1, 4)], []), []);
    // at most one per transition, the current one preferred
    const both = pickQuarters([candidate(1, 9), candidate(0, 6)], []);
    assert.deepEqual(
      both.map((q) => q.quarter),
      ['2025-Q4']
    );
    // quartiles only from 10
    assert.deepEqual([both[0].p25_days, both[0].p75_days], [null, null]);
    const ten = pickQuarters([candidate(0, 10)], [])[0];
    assert.deepEqual([ten.p25_days, ten.p75_days], [20, 40]);
    assert.equal('quarters_ago' in ten, false);
  });
});
