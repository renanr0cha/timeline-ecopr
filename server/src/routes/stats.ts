import { Hono } from 'hono';

import { queryRows, type Queryable } from '../db.ts';
import { validationError } from '../errors.ts';
import { requireAuth } from '../middleware/require-auth.ts';
import type { AppDeps, AppEnv } from '../types.ts';
import { TRANSITIONS } from '../validation.ts';

export interface CommunityStat {
  transition_type: string;
  start_month: string;
  count: number;
  median_days: number;
  p25_days: number;
  p75_days: number;
  waiting_count: number;
}

/** Groups below this many completed pairs are hidden; waiting counts below it are reported as 0. */
export const STATS_MIN_GROUP_SIZE = 5;

/**
 * Community step-duration statistics.
 * Aggregates only; no user ids or individual rows leave this query.
 *  - only users with an application row that has stats_opt_in = true (explicit
 *    opt-in); with a program filter only users whose application has that program
 *  - only accounts at least `minAccountAgeDays` old (0 disables), for both the
 *    completed pairs and waiting_count; raises the cost of seeding fake accounts
 *  - pairs with end date >= start date count as completed (whole days)
 *  - median / p25 / p75 rounded to whole days
 *  - waiting_count: start milestone in that month but no end milestone yet;
 *    reported as 0 when below 5 so small counts are not exposed
 *  - last 24 start months including the current one (UTC)
 *  - groups with fewer than 5 completed pairs are hidden
 */
export async function getCommunityStatistics(
  db: Queryable,
  transition: string | null,
  program: string | null,
  minAccountAgeDays: number
): Promise<CommunityStat[]> {
  return queryRows<CommunityStat>(
    db,
    `with transitions (t_type, start_type, end_type) as (
       values ('aor-p2', 'aor', 'p2'),
              ('p2-ecopr', 'p2', 'ecopr'),
              ('ecopr-pr_card', 'ecopr', 'pr_card')
     ),
     eligible as (
       select te.user_id, te.entry_type, te.entry_date
         from timeline_entries te
         join applications a on a.user_id = te.user_id
         join users u on u.id = te.user_id
        where a.stats_opt_in
          and ($2::text is null or a.program = $2::text)
          and u.created_at <= now() - make_interval(days => $3::int)
     ),
     pairs as (
       select tr.t_type,
              date_trunc('month', s.entry_date)::date as s_month,
              case when e.entry_date >= s.entry_date
                   then e.entry_date - s.entry_date end as days,
              (e.user_id is null) as is_waiting
         from transitions tr
         join eligible s on s.entry_type = tr.start_type
         left join eligible e on e.user_id = s.user_id and e.entry_type = tr.end_type
        where ($1::text is null or tr.t_type = $1::text)
          and s.entry_date >= (date_trunc('month', (now() at time zone 'utc')::date)
                               - interval '23 months')::date
     )
     select p.t_type::text as transition_type,
            p.s_month as start_month,
            count(p.days)::integer as count,
            round((percentile_cont(0.5) within group (order by p.days))::numeric) as median_days,
            round((percentile_cont(0.25) within group (order by p.days))::numeric) as p25_days,
            round((percentile_cont(0.75) within group (order by p.days))::numeric) as p75_days,
            case when count(*) filter (where p.is_waiting) >= $4
                 then (count(*) filter (where p.is_waiting))::integer
                 else 0 end as waiting_count
       from pairs p
      group by p.t_type, p.s_month
     having count(p.days) >= $4
      order by p.s_month asc, p.t_type asc`,
    [transition, program, minAccountAgeDays, STATS_MIN_GROUP_SIZE]
  );
}

export function statsRoutes(deps: AppDeps) {
  const { pool, config } = deps;
  const app = new Hono<AppEnv>();
  app.use('*', requireAuth(pool));

  app.get('/community', async (c) => {
    const transitionParam = c.req.query('transition');
    const programParam = c.req.query('program');
    const transition = transitionParam === undefined || transitionParam === '' ? null : transitionParam;
    const program = programParam === undefined || programParam === '' ? null : programParam;

    if (transition !== null && !(TRANSITIONS as readonly string[]).includes(transition)) {
      throw validationError(`transition: must be one of ${TRANSITIONS.join(', ')}`);
    }
    if (program !== null && program.length > 50) {
      throw validationError('program: too long');
    }

    const stats = await getCommunityStatistics(pool, transition, program, config.statsMinAccountAgeDays);
    return c.json({ stats });
  });

  return app;
}
