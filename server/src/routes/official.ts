import { Hono } from 'hono';

import { queryOne, queryRows, type Queryable } from '../db.ts';
import { requireAuth } from '../middleware/require-auth.ts';
import type { AppDeps, AppEnv } from '../types.ts';

/**
 * The date a stored file speaks for: IRCC's own "last updated" date, or the
 * UTC day it was first stored when IRCC's date could not be read. The
 * "current" file is the one with the newest such date (ties: the most
 * recently fetched), never simply the newest row: archived releases are
 * inserted after newer ones (see ircc/seed.ts).
 *
 * An IRCC date more than 1 day after the fetch date (a typo such as 2062 for
 * 2026; 1 day allows for time zones) is ignored and the fetch date used
 * instead, so a mistyped future date cannot keep that file "current" after
 * IRCC publishes newer ones. For archive rows fetched_at is the capture time,
 * which is never before the real release date.
 */
export const UPDATE_DATE_SQL = (alias: string) =>
  `(case when ${alias}.source_last_updated <= (${alias}.fetched_at at time zone 'utc')::date + 1
         then ${alias}.source_last_updated
         else (${alias}.fetched_at at time zone 'utc')::date end)`;

/**
 * checked_at for the current file of `source`: the latest successful daily
 * check (stored or unchanged) that found IRCC publishing this release (a file
 * with the same or a newer update date). Archive seeding is not a check and
 * is not counted. If IRCC's live file ever went back to an older release, this
 * stops advancing, which the app shows as "not checked since".
 */
const CHECKED_AT_SQL = (source: string, snapAlias: string) => `(
  select max(r.checked_at)
    from official_ingest_runs r
    join official_snapshots rs on rs.id = r.snapshot_id
   where r.source = '${source}'
     and r.status in ('inserted', 'unchanged')
     and ${UPDATE_DATE_SQL('rs')} >= ${snapAlias}.update_date
)`;

export interface OfficialEstimate {
  program: string;
  region: string;
  application_month: string | null;
  snapshot_id: number;
  source_last_updated: string | null;
  fetched_at: Date;
  /** Latest successful check of IRCC's file (stored or unchanged); null if none recorded. */
  checked_at: Date | null;
  /**
   * Where the current file came from: 'live' = downloaded by this server,
   * 'archive' = an Internet Archive copy (server/seed/). An archive file with
   * checked_at null has never been confirmed by a check of IRCC's live file.
   */
  origin: 'live' | 'archive';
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
 * Port of get_my_official_estimate(): the current 'flpt' snapshot's (newest
 * IRCC update date, see UPDATE_DATE_SQL) cohort row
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
       select s.id, s.source_last_updated, s.fetched_at, s.origin, ${UPDATE_DATE_SQL('s')} as update_date
         from official_snapshots s
        where s.source = 'flpt'
        order by update_date desc, s.fetched_at desc, s.id desc
        limit 1
     )
     select app.program,
            app.region,
            app.application_month,
            snap.id as snapshot_id,
            snap.source_last_updated,
            snap.fetched_at,
            ${CHECKED_AT_SQL('flpt', 'snap')} as checked_at,
            snap.origin,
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

export interface OfficialHistoryPoint {
  snapshot_id: number;
  source_last_updated: string | null;
  fetched_at: Date;
  /** Program-level "applying today" figure in that snapshot */
  current_months: number | null;
  current_text: string | null;
  /** The user's application month in that snapshot (null without a month or a row) */
  months_left: number | null;
  status: string | null;
  people_ahead: number | null;
  /** IRCC's wait-times text for that month, e.g. "About 1 month left" (added December 2026) */
  raw_text: string | null;
  /**
   * 'live' = downloaded by this server; 'archive' = an Internet Archive copy of
   * an earlier release, stored from server/seed/ (added December 2026)
   */
  origin: 'live' | 'archive';
}

export const HISTORY_LIMIT = 24;

/**
 * How IRCC's figures for the user's program (and application month) moved
 * across stored snapshots, oldest first. One point per IRCC update date
 * (source_last_updated, or the UTC fetch date when IRCC's date was not
 * parsed); when several stored files share a date, the latest fetched wins.
 * At most HISTORY_LIMIT points (the most recent). Region matching is the same
 * as getOfficialEstimate, per snapshot. Snapshots with no row at all for the
 * program are left out, so a program IRCC does not publish gives [].
 *
 * Program keys are matched exactly, release by release; renamed keys are not
 * mapped. In the January 2026 release IRCC added `caregiver`,
 * `protected-persons-in-canada-*` and `dependants-abroad-*` and dropped
 * `protected-persons-*`, `childcare-pilot-*` and `support-worker-*`. None of
 * the dropped keys is a clear predecessor of an app program (the caregiver
 * pilots were two separate streams; protected persons is not an app program),
 * so a `caregiver` user's history starts with January 2026 rather than
 * borrowing figures from a different program.
 */
export async function getOfficialHistory(
  db: Queryable,
  userId: string
): Promise<OfficialHistoryPoint[]> {
  return queryRows<OfficialHistoryPoint>(
    db,
    `with app as (
       select a.program,
              a.region,
              date_trunc('month', a.application_received_date)::date as application_month
         from applications a
        where a.user_id = $1
     ),
     dated as (
       select s.id, s.source_last_updated, s.fetched_at, s.origin, ${UPDATE_DATE_SQL('s')} as update_date
         from official_snapshots s
        where s.source = 'flpt'
     ),
     per_date as (
       select distinct on (update_date) id, source_last_updated, fetched_at, origin, update_date
         from dated
        order by update_date, fetched_at desc, id desc
     ),
     points as (
       select pd.id as snapshot_id,
              pd.source_last_updated,
              pd.fetched_at,
              pd.origin,
              pd.update_date,
              p.current_months,
              p.current_text,
              c.months_left,
              c.status,
              c.people_ahead,
              c.raw_text,
              (p.has_row or c.has_row) as has_data
         from per_date pd
        cross join app
         left join lateral (
           select pe.current_months, pe.current_text, true as has_row
             from official_program_estimates pe
            where pe.snapshot_id = pd.id
              and pe.program_key = app.program
              and pe.region in (app.region, 'all')
            order by (pe.region = app.region) desc
            limit 1
         ) p on true
         left join lateral (
           select ce.months_left, ce.status, ce.people_ahead, ce.raw_text, true as has_row
             from official_cohort_estimates ce
            where ce.snapshot_id = pd.id
              and ce.program_key = app.program
              and ce.region in (app.region, 'all')
              and ce.application_month = app.application_month
            order by (ce.region = app.region) desc
            limit 1
         ) c on true
     )
     select snapshot_id, source_last_updated, fetched_at, current_months, current_text,
            months_left, status, people_ahead, raw_text, origin
       from (
         select *
           from points
          where has_data
          order by update_date desc
          limit ${HISTORY_LIMIT}
       ) recent
      order by update_date asc`,
    [userId]
  );
}

export interface OfficialStepTime {
  /** Timeline step the figure applies to; today only 'ecopr_to_pr_card'. */
  step: string;
  /** IRCC's figure in whole days; null when IRCC gives no number (raw_text says why). */
  days: number | null;
  /** IRCC's text, e.g. "37 days" or "Not enough data". */
  raw_text: string;
  snapshot_id: number;
  /** IRCC's "last updated" date for the file, YYYY-MM-DD (null if unreadable). */
  source_last_updated: string | null;
  /** When this content was first downloaded. */
  fetched_at: Date;
  /** Latest successful check of the file (stored or unchanged); null if none recorded. */
  checked_at: Date | null;
  /** 'live' or 'archive', as for OfficialEstimate.origin */
  origin: 'live' | 'archive';
}

/**
 * IRCC's published per-step processing times from the current 'ptime_nc'
 * snapshot (newest IRCC date, see UPDATE_DATE_SQL). Not tied to the user's application (IRCC does not split
 * these by program), so it is returned even when `estimate` is null. [] until
 * the file has been ingested once.
 */
export async function getOfficialSteps(db: Queryable): Promise<OfficialStepTime[]> {
  return queryRows<OfficialStepTime>(
    db,
    `with snap as (
       select s.id, s.source_last_updated, s.fetched_at, s.origin, ${UPDATE_DATE_SQL('s')} as update_date
         from official_snapshots s
        where s.source = 'ptime_nc'
        order by update_date desc, s.fetched_at desc, s.id desc
        limit 1
     )
     select st.step,
            st.days,
            st.raw_text,
            snap.id as snapshot_id,
            snap.source_last_updated,
            snap.fetched_at,
            ${CHECKED_AT_SQL('ptime_nc', 'snap')} as checked_at,
            snap.origin
       from snap
       join official_step_times st on st.snapshot_id = snap.id
      order by st.step`
  );
}

export interface OfficialStepHistoryPoint {
  step: string;
  /** IRCC's date for the figure, YYYY-MM-DD (or the UTC fetch date if unreadable) */
  source_last_updated: string;
  days: number | null;
  raw_text: string;
  origin: 'live' | 'archive';
}

/** At most this many months of per-step history (one point per month) */
export const STEP_HISTORY_MONTHS = 120;

/**
 * IRCC's published time for each step over time, oldest first: one point per
 * calendar month (the figure with the latest IRCC date in that month; IRCC
 * updates this file about weekly), at most the STEP_HISTORY_MONTHS most recent
 * months. Includes archived releases (origin 'archive').
 */
export async function getOfficialStepHistory(db: Queryable): Promise<OfficialStepHistoryPoint[]> {
  return queryRows<OfficialStepHistoryPoint>(
    db,
    `with dated as (
       select st.step, st.days, st.raw_text, s.origin, s.fetched_at, s.id,
              ${UPDATE_DATE_SQL('s')} as update_date
         from official_snapshots s
         join official_step_times st on st.snapshot_id = s.id
        where s.source = 'ptime_nc'
     ),
     per_month as (
       select distinct on (step, date_trunc('month', update_date))
              step, days, raw_text, origin, update_date
         from dated
        order by step, date_trunc('month', update_date), update_date desc, fetched_at desc, id desc
     ),
     ranked as (
       select *, row_number() over (partition by step order by update_date desc) as rn
         from per_month
     )
     select step, update_date as source_last_updated, days, raw_text, origin
       from ranked
      where rn <= ${STEP_HISTORY_MONTHS}
      order by step, update_date`
  );
}

export function officialRoutes(deps: AppDeps) {
  const { pool } = deps;
  const app = new Hono<AppEnv>();
  app.use('*', requireAuth(pool));

  app.get('/estimate', async (c) => {
    const { user } = c.get('session');
    const estimate = await getOfficialEstimate(pool, user.id);
    const [[cohorts, history], steps, stepHistory] = await Promise.all([
      estimate
        ? Promise.all([
            getOfficialCohorts(pool, estimate.snapshot_id, estimate.program, estimate.region),
            getOfficialHistory(pool, user.id),
          ])
        : Promise.resolve([[], []] as [OfficialCohort[], OfficialHistoryPoint[]]),
      getOfficialSteps(pool),
      getOfficialStepHistory(pool),
    ]);
    return c.json({ estimate, cohorts, history, steps, step_history: stepHistory });
  });

  return app;
}
