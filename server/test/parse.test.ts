// Tests for the IRCC processing-time file parser.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

import { parseFlpt, parseLastUpdated, parseWaitTime, splitProgramKey } from '../src/ircc/parse.ts';
import { FIXTURE_PATH } from './helpers.ts';

// Trimmed from the real flpt-en.json downloaded 2026-11-27 (flpt_lastupdated "November 17, 2026"),
// plus two synthetic entries at the end of "wait-times" to exercise unknown strings.
const FIXTURE = {
  'default-update': {
    flpt_lastupdated: 'November 17, 2026',
    flpt_interval: 'monthly',
  },
  'total-people': {
    cec: 'About 48,200 people waiting',
    fsw: 'About 60,100 people waiting',
    'spousal-canada-quebec': 'About 14,700 people waiting',
    'spousal-canada-roc': 'About 55,100 people waiting',
    'self-employed': 'About 8,000 people waiting',
  },
  'current-flpt': {
    cec: '6 months',
    fsw: 'About 9 months',
    'spousal-canada-quebec': 'About 33 months',
    'spousal-canada-roc': 'About 27 months',
    'self-employed': 'More than 10 years',
  },
  'people-ahead': {
    'cec-2016/01': 'Less than 100 people ahead of you',
    'cec-2025/05': 'About 2,200 people ahead of you',
    'cec-2026/01': 'About 5,600 people ahead of you',
    'cec-2026/10': 'About 48,200 people ahead of you',
    'spousal-canada-quebec-2025/01': 'About 3,300 people ahead of you',
    'humanitarian-quebec-2023/09': 'About 7,100 people ahead of you',
    'citizen-grants-2017/04': 'About 100 people ahead of you',
  },
  'wait-times': {
    'cec-2016/01': 'We need more time to process your application',
    'cec-2025/05': 'We need more time to process your application',
    'cec-2026/01': 'About 1 month left',
    'cec-2026/10': '4 months left',
    'spousal-canada-quebec-2025/01': '8 months left',
    'humanitarian-quebec-2023/09': 'More than 10 years',
    'citizen-grants-2017/04': 'No data available',
    // synthetic
    'fsw-2026/10': 'Processing paused until further notice',
    'not-a-cohort-key': '3 months left',
  },
};

test('parses metadata', () => {
  const parsed = parseFlpt(FIXTURE);
  assert.equal(parsed.source_last_updated, '2026-11-17');
  assert.equal(parsed.update_interval, 'monthly');
});

test('parses program-level rows with region suffixes', () => {
  const parsed = parseFlpt(FIXTURE);
  assert.equal(parsed.programs.length, 5);
  const byKey = new Map(parsed.programs.map((p) => [`${p.program_key}|${p.region}`, p]));
  assert.deepEqual(byKey.get('cec|all'), {
    program_key: 'cec',
    region: 'all',
    current_months: 6,
    current_text: '6 months',
    total_waiting: 48200,
    total_waiting_text: 'About 48,200 people waiting',
  });
  assert.equal(byKey.get('fsw|all')?.current_months, 9);
  assert.equal(byKey.get('spousal-canada|roc')?.current_months, 27);
  assert.equal(byKey.get('spousal-canada|quebec')?.total_waiting, 14700);
  const se = byKey.get('self-employed|all');
  assert.equal(se?.current_months, null);
  assert.equal(se?.current_text, 'More than 10 years');
});

test('parses cohort rows and statuses', () => {
  const parsed = parseFlpt(FIXTURE);
  const byKey = new Map(
    parsed.cohorts.map((c) => [`${c.program_key}|${c.region}|${c.application_month}`, c])
  );

  assert.deepEqual(byKey.get('cec|all|2026-10-01'), {
    program_key: 'cec',
    region: 'all',
    application_month: '2026-10-01',
    months_left: 4,
    status: 'estimate',
    people_ahead: 48200,
    people_ahead_text: 'About 48,200 people ahead of you',
    raw_text: '4 months left',
  });
  assert.equal(byKey.get('cec|all|2026-01-01')?.months_left, 1);
  assert.equal(byKey.get('cec|all|2025-05-01')?.status, 'need_more_time');

  const old = byKey.get('cec|all|2016-01-01');
  assert.equal(old?.status, 'need_more_time');
  assert.equal(old?.people_ahead, null);
  assert.equal(old?.people_ahead_text, 'Less than 100 people ahead of you');

  assert.equal(byKey.get('spousal-canada|quebec|2025-01-01')?.months_left, 8);

  const hum = byKey.get('humanitarian|quebec|2023-09-01');
  assert.equal(hum?.status, 'over_10y');
  assert.equal(hum?.months_left, null);

  assert.equal(byKey.get('citizen-grants|all|2017-04-01')?.status, 'no_data');
});

test('unknown strings map to no_data, keep raw_text, never throw', () => {
  const parsed = parseFlpt(FIXTURE);
  const fsw = parsed.cohorts.find((c) => c.program_key === 'fsw');
  assert.equal(fsw?.status, 'no_data');
  assert.equal(fsw?.months_left, null);
  assert.equal(fsw?.raw_text, 'Processing paused until further notice');
  assert.equal(fsw?.people_ahead_text, null);
  assert.equal(parsed.cohorts.length, 8); // 'not-a-cohort-key' skipped
  assert.equal(
    parsed.warnings.some((w) => w.includes('not-a-cohort-key')),
    true
  );
  assert.equal(
    parsed.warnings.some((w) => w.includes('Processing paused')),
    true
  );

  for (const bad of [null, undefined, 42, 'text', [], { 'wait-times': 'oops' }]) {
    const r = parseFlpt(bad);
    assert.deepEqual(r.cohorts, []);
    assert.deepEqual(r.programs, []);
  }
});

test('helpers', () => {
  assert.deepEqual(splitProgramKey('pgp-roc'), { program_key: 'pgp', region: 'roc' });
  assert.deepEqual(splitProgramKey('quebec-business'), {
    program_key: 'quebec-business',
    region: 'all',
  });
  assert.deepEqual(splitProgramKey('protected-persons-in-canada-quebec'), {
    program_key: 'protected-persons-in-canada',
    region: 'quebec',
  });
  assert.equal(parseLastUpdated('February 30, 2026'), null);
  assert.equal(parseLastUpdated('garbage'), null);
  assert.deepEqual(parseWaitTime('About 2 years left'), { status: 'estimate', months_left: 24 });
  assert.deepEqual(parseWaitTime(''), { status: 'no_data', months_left: null });
  assert.deepEqual(parseWaitTime(null), { status: 'no_data', months_left: null });
});

test('repo fixture (trimmed real file) parses without warnings', () => {
  const parsed = parseFlpt(JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')));
  assert.equal(parsed.source_last_updated, '2026-11-17');
  assert.deepEqual(parsed.warnings, []);
  assert.equal(parsed.programs.length, 8);
  assert.equal(parsed.cohorts.length, 73);
});

// Optional: the full downloaded file (not committed). IRCC_FULL_FILE=/path/to/flpt-en.json npm test
const fullFile = process.env.IRCC_FULL_FILE;
test(
  'full real IRCC file parses',
  { skip: !fullFile || !existsSync(fullFile) ? 'IRCC_FULL_FILE not set' : false },
  () => {
    const parsed = parseFlpt(JSON.parse(readFileSync(fullFile!, 'utf8')));
    assert.equal(parsed.source_last_updated, '2026-11-17');
    assert.equal(parsed.programs.length, 28);
    assert.equal(parsed.cohorts.length, 3683);
    for (const c of parsed.cohorts) {
      assert.match(c.application_month, /^\d{4}-\d{2}-01$/);
      if (c.status === 'estimate') assert.equal(typeof c.months_left, 'number');
    }
  }
);
