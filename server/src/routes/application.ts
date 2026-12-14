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
  /** true only after an explicit yes (stats_choice_explicit is then true) */
  stats_opt_in: boolean;
  /**
   * false when the user has never saved an explicit yes or no (rows from
   * before migration 0004, or saved only by older app builds): the app then
   * shows neither option selected.
   */
  stats_choice_explicit: boolean;
}

const COLUMNS =
  'program, region, application_received_date, stats_opt_in, (stats_choice_at is not null) as stats_choice_explicit';

const putSchema = z.object(
  {
    program: z.enum(PROGRAMS, { error: `must be one of: ${PROGRAMS.join(', ')}` }),
    region: z.enum(REGIONS, { error: `must be one of: ${REGIONS.join(', ')}` }),
    application_received_date: milestoneDate.nullable(),
    stats_opt_in: z.boolean({ error: 'must be a boolean' }),
    /**
     * Sent as true by app versions where the user picks yes or no with nothing
     * pre-selected. Older builds showed a switch that was already on and do
     * not send it; they get no error, but their true is not stored as a yes.
     */
    stats_choice_explicit: z.boolean({ error: 'must be a boolean' }).optional(),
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
    const explicit = input.stats_choice_explicit === true;
    // Explicit choice: store it and when it was made.
    // Without the marker (older builds): a "no" is always honoured; a "yes"
    // only keeps an explicit yes the user already saved, and otherwise is
    // stored as no.
    // stats_choice_at without the marker: unchanged, except when an older
    // build's "no" turns an explicit yes into no. That is a real change of
    // answer (older builds show the saved yes as a switch that is on, so a
    // "no" means the user switched it off), and it is the more private one,
    // so it is recorded as the user's explicit answer, made now. Clearing
    // stats_choice_at instead would make the current app ask again as if the
    // user had never answered, and the time of the yes would keep describing
    // an answer the user has withdrawn.
    const application = await queryOne<ApplicationRow>(
      pool,
      `insert into applications
         (user_id, program, region, application_received_date, stats_opt_in, stats_choice_at)
       values ($1, $2, $3, $4,
               $6::boolean and $5::boolean,
               case when $6::boolean then now() end)
       on conflict (user_id) do update
         set program = excluded.program,
             region = excluded.region,
             application_received_date = excluded.application_received_date,
             stats_opt_in = case
               when $6::boolean then $5::boolean
               else $5::boolean
                    and applications.stats_opt_in
                    and applications.stats_choice_at is not null
             end,
             stats_choice_at = case
               when $6::boolean then now()
               when not $5::boolean
                    and applications.stats_opt_in
                    and applications.stats_choice_at is not null then now()
               else applications.stats_choice_at
             end
       returning ${COLUMNS}`,
      [
        user.id,
        input.program,
        input.region,
        input.application_received_date,
        input.stats_opt_in,
        explicit,
      ]
    );
    return c.json({ application }, 200);
  });

  return app;
}
