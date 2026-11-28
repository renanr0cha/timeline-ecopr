import { Hono } from 'hono';
import { z } from 'zod';

import { queryOne } from '../db.ts';
import { requireAuth } from '../middleware/require-auth.ts';
import type { AppDeps, AppEnv } from '../types.ts';
import { PROGRAMS, REGIONS, milestoneDate, parseWith, readJson } from '../validation.ts';

interface ApplicationRow {
  program: string;
  region: string;
  application_received_date: string | null;
  stats_opt_in: boolean;
}

const COLUMNS = 'program, region, application_received_date, stats_opt_in';

const putSchema = z.object(
  {
    program: z.enum(PROGRAMS, { error: `must be one of: ${PROGRAMS.join(', ')}` }),
    region: z.enum(REGIONS, { error: `must be one of: ${REGIONS.join(', ')}` }),
    application_received_date: milestoneDate.nullable(),
    stats_opt_in: z.boolean({ error: 'must be a boolean' }),
  },
  { error: 'Request body must be a JSON object' }
);

export function applicationRoutes(deps: AppDeps) {
  const { pool } = deps;
  const app = new Hono<AppEnv>();
  app.use('*', requireAuth(pool));

  app.get('/', async (c) => {
    const { user } = c.get('session');
    const application = await queryOne<ApplicationRow>(
      pool,
      `select ${COLUMNS} from applications where user_id = $1`,
      [user.id]
    );
    return c.json({ application });
  });

  app.put('/', async (c) => {
    const { user } = c.get('session');
    const input = parseWith(putSchema, await readJson(c));
    const application = await queryOne<ApplicationRow>(
      pool,
      `insert into applications (user_id, program, region, application_received_date, stats_opt_in)
       values ($1, $2, $3, $4, $5)
       on conflict (user_id) do update
         set program = excluded.program,
             region = excluded.region,
             application_received_date = excluded.application_received_date,
             stats_opt_in = excluded.stats_opt_in
       returning ${COLUMNS}`,
      [user.id, input.program, input.region, input.application_received_date, input.stats_opt_in]
    );
    return c.json({ application }, 200);
  });

  return app;
}
