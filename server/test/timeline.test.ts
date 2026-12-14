import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { startTestServer, utcDate, type TestServer } from './helpers.ts';

let s: TestServer;
before(async () => {
  s = await startTestServer();
});
after(async () => {
  await s?.close();
});

function assertError(res: { status: number; body: any }, status: number, code: string) {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.equal(res.body?.error?.code, code, JSON.stringify(res.body));
}

const ENTRY_KEYS = ['created_at', 'entry_date', 'entry_type', 'id', 'notes', 'updated_at'];

describe('timeline entries', () => {
  test('create, list (entry_date desc), shape', async () => {
    const { token } = await s.signup();
    assert.deepEqual((await s.api('GET', '/v1/timeline', { token })).body, { entries: [] });

    const a = await s.api('POST', '/v1/timeline', {
      token,
      body: { entry_type: 'aor', entry_date: '2025-03-10', notes: 'AOR received' },
    });
    assert.equal(a.status, 201);
    assert.deepEqual(Object.keys(a.body.entry).sort(), ENTRY_KEYS);
    assert.equal(a.body.entry.entry_date, '2025-03-10');
    assert.equal(a.body.entry.notes, 'AOR received');
    assert.match(a.body.entry.created_at, /^\d{4}-\d{2}-\d{2}T/);

    const b = await s.api('POST', '/v1/timeline', { token, body: { entry_type: 'submission', entry_date: '2025-01-02' } });
    assert.equal(b.status, 201);
    assert.equal(b.body.entry.notes, null);
    const c = await s.api('POST', '/v1/timeline', { token, body: { entry_type: 'p1', entry_date: '2025-06-30' } });
    assert.equal(c.status, 201);

    const list = await s.api('GET', '/v1/timeline', { token });
    assert.deepEqual(
      list.body.entries.map((e: any) => [e.entry_type, e.entry_date]),
      [
        ['p1', '2025-06-30'],
        ['aor', '2025-03-10'],
        ['submission', '2025-01-02'],
      ]
    );
  });

  test('duplicate type -> 409 unless replace: true', async () => {
    const { token } = await s.signup();
    const first = await s.api('POST', '/v1/timeline', {
      token,
      body: { entry_type: 'p2', entry_date: '2025-05-01', notes: 'first' },
    });
    assert.equal(first.status, 201);
    assertError(
      await s.api('POST', '/v1/timeline', { token, body: { entry_type: 'p2', entry_date: '2025-05-02' } }),
      409,
      'duplicate_entry'
    );
    assertError(
      await s.api('POST', '/v1/timeline', { token, body: { entry_type: 'p2', entry_date: '2025-05-02', replace: false } }),
      409,
      'duplicate_entry'
    );
    const replaced = await s.api('POST', '/v1/timeline', {
      token,
      body: { entry_type: 'p2', entry_date: '2025-05-03', notes: 'second', replace: true },
    });
    assert.equal(replaced.status, 200);
    assert.equal(replaced.body.entry.id, first.body.entry.id);
    assert.equal(replaced.body.entry.entry_date, '2025-05-03');
    assert.equal(replaced.body.entry.notes, 'second');
    assert.ok(replaced.body.entry.updated_at >= first.body.entry.updated_at);

    // replace without notes clears them (date and notes are overwritten)
    const cleared = await s.api('POST', '/v1/timeline', {
      token,
      body: { entry_type: 'p2', entry_date: '2025-05-04', replace: true },
    });
    assert.equal(cleared.status, 200);
    assert.equal(cleared.body.entry.notes, null);

    // replace: true with no existing entry creates one
    const created = await s.api('POST', '/v1/timeline', {
      token,
      body: { entry_type: 'ecopr', entry_date: '2025-07-01', replace: true },
    });
    assert.equal(created.status, 201);

    const list = await s.api('GET', '/v1/timeline', { token });
    assert.equal(list.body.entries.length, 2);
  });

  test('date validation', async () => {
    const { token } = await s.signup();
    const bad = [
      utcDate(2), // after tomorrow
      utcDate(400),
      '2014-12-31', // before 2015
      '1999-01-01',
      '2025-02-30', // not a real date
      '2025-13-01',
      '2025-1-01',
      '20250101',
      '2025-01-01T00:00:00Z',
      '',
      42,
      null,
    ];
    for (const entry_date of bad) {
      assertError(
        await s.api('POST', '/v1/timeline', { token, body: { entry_type: 'aor', entry_date } }),
        400,
        'validation_error'
      );
    }
    assertError(await s.api('POST', '/v1/timeline', { token, body: { entry_type: 'aor' } }), 400, 'validation_error');

    // boundaries: 2015-01-01 and tomorrow (UTC) are accepted
    assert.equal(
      (await s.api('POST', '/v1/timeline', { token, body: { entry_type: 'submission', entry_date: '2015-01-01' } })).status,
      201
    );
    assert.equal(
      (await s.api('POST', '/v1/timeline', { token, body: { entry_type: 'aor', entry_date: utcDate(1) } })).status,
      201
    );
    assert.equal(
      (await s.api('POST', '/v1/timeline', { token, body: { entry_type: 'p1', entry_date: utcDate(0) } })).status,
      201
    );
  });

  test('database trigger is a backstop for future dates', async () => {
    const { user } = await s.signup();
    await assert.rejects(
      s.db.pool.query("insert into timeline_entries (user_id, entry_type, entry_date) values ($1, 'aor', $2)", [
        user.id,
        utcDate(3),
      ]),
      (err: any) => err.code === '23514'
    );
  });

  test('entry_type and notes validation', async () => {
    const { token } = await s.signup();
    for (const entry_type of ['AOR', 'unknown', '', null, 1]) {
      assertError(
        await s.api('POST', '/v1/timeline', { token, body: { entry_type, entry_date: '2025-01-01' } }),
        400,
        'validation_error'
      );
    }
    assertError(
      await s.api('POST', '/v1/timeline', {
        token,
        body: { entry_type: 'aor', entry_date: '2025-01-01', notes: 'x'.repeat(501) },
      }),
      400,
      'validation_error'
    );
    assertError(
      await s.api('POST', '/v1/timeline', { token, body: { entry_type: 'aor', entry_date: '2025-01-01', notes: 5 } }),
      400,
      'validation_error'
    );
    assertError(
      await s.api('POST', '/v1/timeline', { token, body: { entry_type: 'aor', entry_date: '2025-01-01', replace: 'yes' } }),
      400,
      'validation_error'
    );
    // 500 characters (code points, like Postgres char_length) are fine, even astral ones
    const ok = await s.api('POST', '/v1/timeline', {
      token,
      body: { entry_type: 'aor', entry_date: '2025-01-01', notes: '🍁'.repeat(500) },
    });
    assert.equal(ok.status, 201);
    const explicitNull = await s.api('POST', '/v1/timeline', {
      token,
      body: { entry_type: 'p1', entry_date: '2025-01-01', notes: null },
    });
    assert.equal(explicitNull.status, 201);
    assert.equal(explicitNull.body.entry.notes, null);
  });

  test('PATCH updates fields; 409 on type clash; validation', async () => {
    const { token } = await s.signup();
    const aor = (await s.api('POST', '/v1/timeline', { token, body: { entry_type: 'aor', entry_date: '2025-01-05' } }))
      .body.entry;
    await s.api('POST', '/v1/timeline', { token, body: { entry_type: 'p1', entry_date: '2025-02-05' } });

    const upd = await s.api('PATCH', `/v1/timeline/${aor.id}`, {
      token,
      body: { entry_date: '2025-01-06', notes: 'fixed date' },
    });
    assert.equal(upd.status, 200);
    assert.equal(upd.body.entry.entry_date, '2025-01-06');
    assert.equal(upd.body.entry.notes, 'fixed date');
    assert.equal(upd.body.entry.entry_type, 'aor');

    const clearNotes = await s.api('PATCH', `/v1/timeline/${aor.id}`, { token, body: { notes: null } });
    assert.equal(clearNotes.body.entry.notes, null);
    assert.equal(clearNotes.body.entry.entry_date, '2025-01-06');

    assertError(
      await s.api('PATCH', `/v1/timeline/${aor.id}`, { token, body: { entry_type: 'p1' } }),
      409,
      'duplicate_entry'
    );
    const retyped = await s.api('PATCH', `/v1/timeline/${aor.id}`, { token, body: { entry_type: 'submission' } });
    assert.equal(retyped.status, 200);
    assert.equal(retyped.body.entry.entry_type, 'submission');

    assertError(
      await s.api('PATCH', `/v1/timeline/${aor.id}`, { token, body: { entry_date: utcDate(5) } }),
      400,
      'validation_error'
    );
    assertError(
      await s.api('PATCH', `/v1/timeline/${aor.id}`, { token, body: { notes: 'n'.repeat(501) } }),
      400,
      'validation_error'
    );
    assertError(
      await s.api('PATCH', '/v1/timeline/00000000-0000-0000-0000-000000000000', { token, body: { notes: 'x' } }),
      404,
      'not_found'
    );
    assertError(await s.api('PATCH', '/v1/timeline/not-a-uuid', { token, body: { notes: 'x' } }), 404, 'not_found');

    const empty = await s.api('PATCH', `/v1/timeline/${aor.id}`, { token, body: {} });
    assert.equal(empty.status, 200);
    assert.equal(empty.body.entry.id, aor.id);
  });

  test('DELETE', async () => {
    const { token } = await s.signup();
    const e = (await s.api('POST', '/v1/timeline', { token, body: { entry_type: 'aor', entry_date: '2025-01-05' } }))
      .body.entry;
    const res = await s.api('DELETE', `/v1/timeline/${e.id}`, { token });
    assert.equal(res.status, 204);
    assert.equal(res.body, null);
    assertError(await s.api('DELETE', `/v1/timeline/${e.id}`, { token }), 404, 'not_found');
    assertError(await s.api('DELETE', '/v1/timeline/xyz', { token }), 404, 'not_found');
    assert.deepEqual((await s.api('GET', '/v1/timeline', { token })).body.entries, []);
  });
});

describe('isolation between users', () => {
  test("user A cannot read, update or delete user B's entries or application", async () => {
    const a = await s.signup();
    const b = await s.signup();
    const bEntry = (
      await s.api('POST', '/v1/timeline', { token: b.token, body: { entry_type: 'aor', entry_date: '2025-04-01', notes: 'B' } })
    ).body.entry;
    await s.api('PUT', '/v1/application', {
      token: b.token,
      body: {
        program: 'fsw',
        region: 'quebec',
        application_received_date: '2025-03-01',
        stats_opt_in: false,
        stats_choice_explicit: true,
      },
    });

    assert.deepEqual((await s.api('GET', '/v1/timeline', { token: a.token })).body.entries, []);
    assert.deepEqual((await s.api('GET', '/v1/application', { token: a.token })).body, { application: null });

    assertError(
      await s.api('PATCH', `/v1/timeline/${bEntry.id}`, { token: a.token, body: { notes: 'hacked' } }),
      404,
      'not_found'
    );
    assertError(await s.api('DELETE', `/v1/timeline/${bEntry.id}`, { token: a.token }), 404, 'not_found');

    // A creating the same entry type does not touch B's entry, even with replace
    const own = await s.api('POST', '/v1/timeline', {
      token: a.token,
      body: { entry_type: 'aor', entry_date: '2025-04-02', replace: true },
    });
    assert.equal(own.status, 201);
    assert.notEqual(own.body.entry.id, bEntry.id);

    // A's application upsert creates A's own row
    await s.api('PUT', '/v1/application', {
      token: a.token,
      body: { program: 'cec', region: 'roc', application_received_date: null, stats_opt_in: true },
    });

    const bList = (await s.api('GET', '/v1/timeline', { token: b.token })).body.entries;
    assert.equal(bList.length, 1);
    assert.equal(bList[0].notes, 'B');
    assert.equal(bList[0].entry_date, '2025-04-01');
    assert.deepEqual((await s.api('GET', '/v1/application', { token: b.token })).body.application, {
      program: 'fsw',
      region: 'quebec',
      application_received_date: '2025-03-01',
      stats_opt_in: false,
      stats_choice_explicit: true,
    });
  });
});

describe('application', () => {
  test('GET null, PUT upsert, validation', async () => {
    const { token } = await s.signup();
    assert.deepEqual((await s.api('GET', '/v1/application', { token })).body, { application: null });

    const body = {
      program: 'cec',
      region: 'roc',
      application_received_date: '2026-01-15',
      stats_opt_in: true,
      stats_choice_explicit: true,
    };
    const put = await s.api('PUT', '/v1/application', { token, body });
    assert.equal(put.status, 200);
    assert.deepEqual(put.body, { application: body });

    const body2 = {
      program: 'spousal-canada',
      region: 'quebec',
      application_received_date: null,
      stats_opt_in: false,
      stats_choice_explicit: true,
    };
    const put2 = await s.api('PUT', '/v1/application', { token, body: body2 });
    assert.equal(put2.status, 200);
    assert.deepEqual(put2.body, { application: body2 });
    assert.deepEqual((await s.api('GET', '/v1/application', { token })).body, { application: body2 });

    const { rows } = await s.db.pool.query(
      'select count(*)::int as n from applications a join sessions s on s.user_id = a.user_id'
    );
    assert.ok(rows[0].n >= 1);

    const invalid = [
      { ...body, program: 'nope' },
      { ...body, region: 'ontario' },
      { ...body, application_received_date: '2026-02-30' },
      { ...body, application_received_date: utcDate(10) },
      { ...body, stats_opt_in: 'yes' },
      { program: 'cec', region: 'roc', stats_opt_in: true }, // date key missing
      { program: 'cec', region: 'roc', application_received_date: null }, // opt-in missing
      { ...body, stats_opt_in: null },
      { ...body, stats_opt_in: 1 },
      { ...body, stats_opt_in: 'false' },
      { ...body, stats_choice_explicit: 'yes' },
    ];
    for (const b of invalid) {
      assertError(await s.api('PUT', '/v1/application', { token, body: b }), 400, 'validation_error');
    }
    // rejected bodies changed nothing
    assert.deepEqual((await s.api('GET', '/v1/application', { token })).body, { application: body2 });
  });

  test('stats_opt_in is never implied: a missing value is rejected, not defaulted', async () => {
    const { token } = await s.signup();
    const res = await s.api('PUT', '/v1/application', {
      token,
      body: { program: 'cec', region: 'roc', application_received_date: null },
    });
    assertError(res, 400, 'validation_error');
    assert.match(res.body.error.message, /^stats_opt_in: /);
    assert.deepEqual((await s.api('GET', '/v1/application', { token })).body, { application: null });
    const { rows } = await s.db.pool.query(
      `select column_default from information_schema.columns
        where table_name = 'applications' and column_name = 'stats_opt_in'`
    );
    assert.equal(rows[0].column_default, 'false');
  });

  test('explicit choice: recorded with a time; older builds without the marker never opt anyone in', async () => {
    const { token, user } = await s.signup();
    const base = { program: 'cec', region: 'roc', application_received_date: null };
    const choiceAt = async () =>
      (await s.db.pool.query('select stats_choice_at from applications where user_id = $1', [user.id])).rows[0]
        ?.stats_choice_at as Date | null | undefined;

    // An old build (pre-selected switch, no marker) saving "true": no 400, stored as no, no choice recorded
    const old = await s.api('PUT', '/v1/application', { token, body: { ...base, stats_opt_in: true } });
    assert.equal(old.status, 200);
    assert.deepEqual(old.body.application, { ...base, stats_opt_in: false, stats_choice_explicit: false });
    assert.equal(await choiceAt(), null);
    // GET tells the app no explicit choice exists, so it shows neither option selected
    assert.equal((await s.api('GET', '/v1/application', { token })).body.application.stats_choice_explicit, false);

    // The current app: explicit yes, with the time it was made
    const yes = await s.api('PUT', '/v1/application', {
      token,
      body: { ...base, stats_opt_in: true, stats_choice_explicit: true },
    });
    assert.deepEqual(yes.body.application, { ...base, stats_opt_in: true, stats_choice_explicit: true });
    const firstChoice = await choiceAt();
    assert.ok(firstChoice instanceof Date);

    // An old build saving the profile again keeps the explicit yes (its switch shows it on) ...
    const keep = await s.api('PUT', '/v1/application', {
      token,
      body: { ...base, program: 'fsw', stats_opt_in: true },
    });
    assert.deepEqual(keep.body.application, {
      ...base,
      program: 'fsw',
      stats_opt_in: true,
      stats_choice_explicit: true,
    });
    assert.deepEqual(await choiceAt(), firstChoice);

    // ... and a "no" from an old build is always honoured, and recorded as a
    // new explicit answer: stats_choice_at moves to the time of the "no"
    await s.db.pool.query(
      `update applications set stats_choice_at = stats_choice_at - interval '1 day' where user_id = $1`,
      [user.id]
    );
    const yesAt = await choiceAt();
    const no = await s.api('PUT', '/v1/application', { token, body: { ...base, stats_opt_in: false } });
    assert.deepEqual(no.body.application, { ...base, stats_opt_in: false, stats_choice_explicit: true });
    const noAt = await choiceAt();
    assert.ok(noAt instanceof Date && yesAt instanceof Date && noAt > yesAt);

    // An old build cannot turn an explicit no back into yes, and repeating
    // the no (or the refused yes) does not move the time of the answer
    const again = await s.api('PUT', '/v1/application', { token, body: { ...base, stats_opt_in: true } });
    assert.equal(again.body.application.stats_opt_in, false);
    await s.api('PUT', '/v1/application', { token, body: { ...base, stats_opt_in: false } });
    assert.deepEqual(await choiceAt(), noAt);

    // An old build's "no" on an account that never answered stays "no answer"
    // (the current app then still asks)
    const { token: t3, user: u3 } = await s.signup();
    const neverAnswered = await s.api('PUT', '/v1/application', {
      token: t3,
      body: { ...base, stats_opt_in: false },
    });
    assert.deepEqual(neverAnswered.body.application, {
      ...base,
      stats_opt_in: false,
      stats_choice_explicit: false,
    });
    const u3At = await s.db.pool.query('select stats_choice_at from applications where user_id = $1', [u3.id]);
    assert.equal(u3At.rows[0].stats_choice_at, null);

    // stats_choice_explicit: false is the same as leaving it out
    const { token: t2 } = await s.signup();
    const f = await s.api('PUT', '/v1/application', {
      token: t2,
      body: { ...base, stats_opt_in: true, stats_choice_explicit: false },
    });
    assert.deepEqual(f.body.application, { ...base, stats_opt_in: false, stats_choice_explicit: false });
  });
});
