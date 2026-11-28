import { Hono } from 'hono';
import { z } from 'zod';

import {
  PG_CHECK_VIOLATION,
  PG_UNIQUE_VIOLATION,
  pgErrorCode,
  queryOne,
  queryRows,
} from '../db.ts';
import { ApiError, notFound, validationError } from '../errors.ts';
import { requireAuth } from '../middleware/require-auth.ts';
import type { AppDeps, AppEnv } from '../types.ts';
import { ENTRY_TYPES, milestoneDate, notesSchema, parseWith, readJson } from '../validation.ts';

interface EntryRow {
  id: string;
  entry_type: string;
  entry_date: string;
  notes: string | null;
  created_at: Date;
  updated_at: Date;
}

const ENTRY_COLUMNS = 'id, entry_type, entry_date, notes, created_at, updated_at';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const entryType = z.enum(ENTRY_TYPES, { error: `must be one of: ${ENTRY_TYPES.join(', ')}` });

const createSchema = z.object(
  {
    entry_type: entryType,
    entry_date: milestoneDate,
    notes: notesSchema.optional(),
    replace: z.boolean({ error: 'must be a boolean' }).optional(),
  },
  { error: 'Request body must be a JSON object' }
);

const patchSchema = z.object(
  {
    entry_type: entryType.optional(),
    entry_date: milestoneDate.optional(),
    notes: notesSchema.optional(),
  },
  { error: 'Request body must be a JSON object' }
);

const duplicateEntry = () =>
  new ApiError(409, 'duplicate_entry', 'An entry of this type already exists');

/** Map constraint violations that slipped past validation to API errors. */
function mapDbError(error: unknown): never {
  const code = pgErrorCode(error);
  if (code === PG_UNIQUE_VIOLATION) throw duplicateEntry();
  if (code === PG_CHECK_VIOLATION) throw validationError('Entry violates a data rule (date or notes)');
  throw error;
}

export function timelineRoutes(deps: AppDeps) {
  const { pool } = deps;
  const app = new Hono<AppEnv>();
  app.use('*', requireAuth(pool));

  app.get('/', async (c) => {
    const { user } = c.get('session');
    const entries = await queryRows<EntryRow>(
      pool,
      `select ${ENTRY_COLUMNS} from timeline_entries
        where user_id = $1
        order by entry_date desc, created_at desc`,
      [user.id]
    );
    return c.json({ entries });
  });

  app.post('/', async (c) => {
    const { user } = c.get('session');
    const input = parseWith(createSchema, await readJson(c));
    const notes = input.notes ?? null;

    try {
      if (input.replace === true) {
        // Overwrites date and notes of an existing entry of the same type.
        const row = await queryOne<EntryRow & { inserted: boolean }>(
          pool,
          `insert into timeline_entries (user_id, entry_type, entry_date, notes)
           values ($1, $2, $3, $4)
           on conflict (user_id, entry_type) do update
             set entry_date = excluded.entry_date, notes = excluded.notes
           returning ${ENTRY_COLUMNS}, (xmax = 0) as inserted`,
          [user.id, input.entry_type, input.entry_date, notes]
        );
        const { inserted, ...entry } = row!;
        return c.json({ entry }, inserted ? 201 : 200);
      }
      const entry = await queryOne<EntryRow>(
        pool,
        `insert into timeline_entries (user_id, entry_type, entry_date, notes)
         values ($1, $2, $3, $4)
         returning ${ENTRY_COLUMNS}`,
        [user.id, input.entry_type, input.entry_date, notes]
      );
      return c.json({ entry }, 201);
    } catch (error) {
      mapDbError(error);
    }
  });

  app.patch('/:id', async (c) => {
    const { user } = c.get('session');
    const id = c.req.param('id');
    const input = parseWith(patchSchema, await readJson(c));
    if (!UUID.test(id)) throw notFound('Entry');

    const sets: string[] = [];
    const values: unknown[] = [id, user.id];
    for (const key of ['entry_type', 'entry_date', 'notes'] as const) {
      if (input[key] !== undefined) {
        values.push(input[key]);
        sets.push(`${key} = $${values.length}`);
      }
    }

    try {
      const entry =
        sets.length === 0
          ? await queryOne<EntryRow>(
              pool,
              `select ${ENTRY_COLUMNS} from timeline_entries where id = $1 and user_id = $2`,
              values
            )
          : await queryOne<EntryRow>(
              pool,
              `update timeline_entries set ${sets.join(', ')}
                where id = $1 and user_id = $2
                returning ${ENTRY_COLUMNS}`,
              values
            );
      if (!entry) throw notFound('Entry');
      return c.json({ entry });
    } catch (error) {
      if (error instanceof ApiError) throw error;
      mapDbError(error);
    }
  });

  app.delete('/:id', async (c) => {
    const { user } = c.get('session');
    const id = c.req.param('id');
    if (!UUID.test(id)) throw notFound('Entry');
    const result = await pool.query('delete from timeline_entries where id = $1 and user_id = $2', [
      id,
      user.id,
    ]);
    if (result.rowCount === 0) throw notFound('Entry');
    return c.body(null, 204);
  });

  return app;
}
