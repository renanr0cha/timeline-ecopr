import { Hono } from 'hono';

import { queryOne, queryRows, type Queryable } from '../db.ts';
import { requireAuth } from '../middleware/require-auth.ts';
import type { AppDeps, AppEnv } from '../types.ts';

export interface OfficialEstimate {
  program: string;
  region: string;
  application_month: string | null;
  snapshot_id: number;
  source_last_updated: string | null;
  fetched_at: Date;
  estimate_region: string | null;
  months_left: number | null;
  status: string | null;
  people_ahead: number | null;
  people_ahead_text: string | null;
  raw_text: string | null;
  current_months: number | null;
  current_text: string | null;
  total_waiting: number | null;
  total_waiting_text: string | null;
}

export interface OfficialCohort {
  application_month: string;
  months_left: number | null;
  status: string;
  people_ahead: number | null;
}

/**
 * Port of get_my_official_estimate(): the latest 'flpt' snapshot's cohort row
 * for (program, region, month of application_received_date) plus the
 * program-level figures. Rows IRCC does not split by region are stored with
 * region 'all' and match either app region; an exact region match wins.
 * null when the user has no application or no snapshot exists; cohort/program
 * fields are null when IRCC has no matching row.
 */
export async function getOfficialEstimate(
  db: Queryable,
  userId: string
): Promise<OfficialEstimate | null> {
  return queryOne<OfficialEstimate>(
    db,
    `with app as (
       select a.program,
              a.region,
              date_trunc('month', a.application_received_date)::date as application_month
         from applications a
        where a.user_id = $1
     ),
     snap as (
       select s.id, s.source_last_updated, s.fetched_at
         from official_snapshots s
        where s.source = 'flpt'
        order by s.fetched_at desc, s.id desc
        limit 1
     )
     select app.program,
            app.region,
            app.application_month,
            snap.id as snapshot_id,
            snap.source_last_updated,
            snap.fetched_at,
            coalesce(c.region, p.region) as estimate_region,
            c.months_left,
            c.status,
            c.people_ahead,
            c.people_ahead_text,
            c.raw_text,
            p.current_months,
            p.current_text,
            p.total_waiting,
            p.total_waiting_text
       from app
      cross join snap
       left join lateral (
         select pe.region, pe.current_months, pe.current_text, pe.total_waiting, pe.total_waiting_text
           from official_program_estimates pe
          where pe.snapshot_id = snap.id
            and pe.program_key = app.program
            and pe.region in (app.region, 'all')
          order by (pe.region = app.region) desc
          limit 1
       ) p on true
       left join lateral (
         select ce.region, ce.months_left, ce.status, ce.people_ahead, ce.people_ahead_text, ce.raw_text
           from official_cohort_estimates ce
          where ce.snapshot_id = snap.id
            and ce.program_key = app.program
            and ce.region in (app.region, 'all')
            and ce.application_month = app.application_month
          order by (ce.region = app.region) desc
          limit 1
       ) c on true`,
    [userId]
  );
}

/**
 * The 12 most recent application months for the program in the snapshot,
 * oldest first. The region is matched like the estimate: the user's region if
 * IRCC publishes cohorts for it, otherwise 'all'.
 */
export async function getOfficialCohorts(
  db: Queryable,
  snapshotId: number,
  program: string,
  region: string
): Promise<OfficialCohort[]> {
  return queryRows<OfficialCohort>(
    db,
    `with matched as (
       select ce.region
         from official_cohort_estimates ce
        where ce.snapshot_id = $1
          and ce.program_key = $2
          and ce.region in ($3, 'all')
        order by (ce.region = $3) desc
        limit 1
     )
     select application_month, months_left, status, people_ahead
       from (
         select ce.application_month, ce.months_left, ce.status, ce.people_ahead
           from official_cohort_estimates ce
           join matched m on m.region = ce.region
          where ce.snapshot_id = $1
            and ce.program_key = $2
          order by ce.application_month desc
          limit 12
       ) recent
      order by application_month asc`,
    [snapshotId, program, region]
  );
}

export function officialRoutes(deps: AppDeps) {
  const { pool } = deps;
  const app = new Hono<AppEnv>();
  app.use('*', requireAuth(pool));

  app.get('/estimate', async (c) => {
    const { user } = c.get('session');
    const estimate = await getOfficialEstimate(pool, user.id);
    const cohorts = estimate
      ? await getOfficialCohorts(pool, estimate.snapshot_id, estimate.program, estimate.region)
      : [];
    return c.json({ estimate, cohorts });
  });

  return app;
}
