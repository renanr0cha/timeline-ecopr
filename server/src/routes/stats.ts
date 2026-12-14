import { Hono } from 'hono';

import { queryOne, queryRows, withTransaction, type Pool, type Queryable } from '../db.ts';
import { validationError } from '../errors.ts';
import { requireAuth } from '../middleware/require-auth.ts';
import type { AppDeps, AppEnv } from '../types.ts';
import { PROGRAMS, TRANSITIONS } from '../validation.ts';

/*
 * Community step-duration statistics: what is published, and why.
 *
 * Everything here is an aggregate of the dates shared by users who explicitly
 * chose to share them (stats_opt_in with stats_choice_at set, migration 0004),
 * whose email address is confirmed (users.email_verified_at, migration 0006)
 * and whose account is at least STATS_MIN_ACCOUNT_AGE_DAYS old. All three
 * rules live in ELIGIBLE_CTE, which every query below (monthly rows, waiting
 * counts, quarters) reads from. No user ids or single rows leave these queries. Durations are whole days from the start
 * milestone of a step to its end milestone (end on or after start).
 *
 * Publication rules
 *  1. One granularity: always ONE program. Without a valid `program` the
 *     endpoint returns nothing. Every published group therefore belongs to
 *     exactly one program, and groups of different programs are disjoint
 *     (one application, so one program, per user). Earlier the same month was
 *     published both for one program and for all programs; subtracting one
 *     from the other isolated the people of the other programs (a single FSW
 *     person's exact duration could be recovered from the CEC and the "all"
 *     percentiles, and the same for waiting_count). The only other filter,
 *     `transition`, selects whole rows; it never changes who is in a group.
 *  2. Monthly rows: per transition and calendar start month (UTC), the last
 *     24 months up to the current one. A month is published only with at
 *     least STATS_MIN_GROUP_SIZE (5) completed pairs. waiting_count (started,
 *     not finished) is reported as 0 when below 5.
 *  3. Pooled quarter: per transition, at most ONE calendar quarter: the
 *     current quarter if it qualifies, otherwise the previous quarter if it
 *     qualifies, otherwise none. Never a longer period. Qualifies = at least 5
 *     people, and the people in it who are NOT in a published monthly row of
 *     the same response (R = quarter count minus the published months inside
 *     it) are 0 or at least 5.
 *  4. Quartiles: median for groups of 5 or more; p25 and p75 only for groups
 *     of at least STATS_MIN_QUARTILE_SIZE (10), for monthly rows and quarters
 *     alike (null otherwise).
 *  5. Monthly rows and the quarter are read in one REPEATABLE READ
 *     transaction, so rule 3 is checked on exactly the data that is returned.
 *
 * Why these rules hold against the attacks we know of
 *  - Differencing two groups only isolates people when one group contains
 *    the other (or they overlap) and the difference is 1 to 4 people.
 *  - Program: see rule 1; there is no "all programs" figure to subtract from.
 *  - Time windows: a period anchored on "now" (the last 3 months) slides by
 *    one month without any data changing: on Dec 31 it holds Oct-Dec, on
 *    Jan 1 Nov-Jan, and the difference is the October people. A 3-then-6
 *    month fallback leaks the same way (months 4-6). Calendar quarters do not
 *    slide: two quarters are either the same quarter or disjoint. Switching
 *    the published quarter from the previous one to the current one (when the
 *    current one starts to qualify), or back, or from Q4 as "current" on
 *    Dec 31 to Q4 as "previous" on Jan 1, only ever puts disjoint or
 *    identical sets of people side by side. Monthly rows are whole calendar
 *    months, so the same holds for them, and every month lies entirely inside
 *    or entirely outside a quarter.
 *  - Quarter vs months: subtracting every published month of the quarter
 *    leaves exactly R people (0 or >= 5). Subtracting only some of them
 *    leaves R plus whole published months (each >= 5). Two different
 *    quarters are never published at the same time for one transition.
 *  - One attacker-chosen value: with 5 people, p25/median/p75 sit on the
 *    2nd/3rd/4th values, so an attacker who adds one account with a 0-day
 *    pair makes three real people's exact durations appear. Hence rule 4.
 *
 * Residual risk (not closed; stated in the privacy policy too)
 *  - A median (and, from 10 people, a quartile) can equal one real person's
 *    exact duration; it does not say whose.
 *  - Someone who controls 4 accounts in a group of 5 (accounts at least the
 *    minimum age, plausible dates, explicit opt-in) can learn the fifth
 *    person's duration from the median. The account-age rule and the
 *    confirmed-email rule raise the cost: each fake account now needs its own
 *    working mailbox and has to wait out the minimum age. Mailboxes are cheap
 *    to create (free providers, aliases, a domain with a catch-all address),
 *    so this does not eliminate the risk; it only makes the attack slower and
 *    more deliberate.
 *  - Figures change when people add, edit or delete dates, change program,
 *    change their sharing choice, confirm their email, or when an account
 *    reaches the minimum age. Someone who saves the figures every day and sees exactly one
 *    person change between two days can learn something about that person.
 *    Whole days, the minimum group sizes and the quartile threshold limit
 *    this; they do not remove it.
 */

export interface CommunityStat {
  transition_type: string;
  /** First day of the start month, YYYY-MM-DD */
  start_month: string;
  count: number;
  median_days: number;
  /** null below STATS_MIN_QUARTILE_SIZE people */
  p25_days: number | null;
  p75_days: number | null;
  waiting_count: number;
}

export interface CommunityQuarter {
  transition_type: string;
  /** e.g. "2026-Q3" */
  quarter: string;
  /** First day of the quarter's first month, e.g. 2026-07-01 */
  from_month: string;
  /** First day of the quarter's last month, e.g. 2026-09-01 */
  to_month: string;
  /** Distinct people (one completed pair per person per transition) who started the step in the quarter */
  count: number;
  median_days: number;
  /** null below STATS_MIN_QUARTILE_SIZE people */
  p25_days: number | null;
  p75_days: number | null;
}

export interface CommunityFigures {
  stats: CommunityStat[];
  quarters: CommunityQuarter[];
}

/** Groups below this many completed pairs are hidden; waiting counts below it are reported as 0. */
export const STATS_MIN_GROUP_SIZE = 5;
/** p25 and p75 are published only for groups of at least this many people (the median from 5). */
export const STATS_MIN_QUARTILE_SIZE = 10;
/** Monthly rows cover this many start months, the current one included. */
export const STATS_MONTHS = 24;

export interface CommunityQuery {
  /** null = every transition */
  transition: string | null;
  program: string;
  minAccountAgeDays: number;
  /** Today's date (UTC), YYYY-MM-DD: selects the current month and quarter */
  today: string;
}

const TRANSITIONS_CTE = `transitions (t_type, start_type, end_type) as (
       values ('aor-p2', 'aor', 'p2'),
              ('p2-ecopr', 'p2', 'ecopr'),
              ('ecopr-pr_card', 'ecopr', 'pr_card')
     )`;

/**
 * Who counts: an explicit yes to sharing, a confirmed email, an account at
 * least the minimum age, the requested program. The only source of rows for
 * the monthly figures, the waiting counts and the quarters.
 * $2 = program, $3 = minimum account age in days
 */
const ELIGIBLE_CTE = `eligible as (
       select te.user_id, te.entry_type, te.entry_date
         from timeline_entries te
         join applications a on a.user_id = te.user_id
         join users u on u.id = te.user_id
        where a.stats_opt_in
          and a.stats_choice_at is not null
          and a.program = $2::text
          and u.email_verified_at is not null
          and u.created_at <= now() - make_interval(days => $3::int)
     )`;

/** Monthly rows (rule 2), for one program. Use readCommunityFigures to get them with the quarter. */
export async function getCommunityStatistics(db: Queryable, q: CommunityQuery): Promise<CommunityStat[]> {
  return queryRows<CommunityStat>(
    db,
    `with ${TRANSITIONS_CTE},
     ${ELIGIBLE_CTE},
     bounds as (
       select date_trunc('month', $4::date)::date as this_month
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
        cross join bounds b
        where ($1::text is null or tr.t_type = $1::text)
          and s.entry_date >= (b.this_month - make_interval(months => $7::int - 1))::date
          and s.entry_date < (b.this_month + interval '1 month')::date
     )
     select p.t_type::text as transition_type,
            p.s_month as start_month,
            count(p.days)::integer as count,
            round((percentile_cont(0.5) within group (order by p.days))::numeric) as median_days,
            case when count(p.days) >= $6
                 then round((percentile_cont(0.25) within group (order by p.days))::numeric) end as p25_days,
            case when count(p.days) >= $6
                 then round((percentile_cont(0.75) within group (order by p.days))::numeric) end as p75_days,
            case when count(*) filter (where p.is_waiting) >= $5
                 then (count(*) filter (where p.is_waiting))::integer
                 else 0 end as waiting_count
       from pairs p
      group by p.t_type, p.s_month
     having count(p.days) >= $5
      order by p.s_month asc, p.t_type asc`,
    [
      q.transition,
      q.program,
      q.minAccountAgeDays,
      q.today,
      STATS_MIN_GROUP_SIZE,
      STATS_MIN_QUARTILE_SIZE,
      STATS_MONTHS,
    ]
  );
}

/** The current or previous quarter for one transition, before the publishing rule. */
export interface QuarterCandidate {
  transition_type: string;
  /** 0 = the quarter containing `today`, 1 = the one before */
  quarters_ago: number;
  from_month: string;
  to_month: string;
  count: number;
  median_days: number | null;
  p25_days: number | null;
  p75_days: number | null;
}

/** Figures for the current and the previous calendar quarter of every transition (rule 3 is applied by pickQuarters). */
export async function getQuarterCandidates(db: Queryable, q: CommunityQuery): Promise<QuarterCandidate[]> {
  return queryRows<QuarterCandidate>(
    db,
    `with ${TRANSITIONS_CTE},
     ${ELIGIBLE_CTE},
     quarters as (
       select k.quarters_ago,
              (date_trunc('quarter', $4::date) - make_interval(months => 3 * k.quarters_ago))::date as from_month
         from (values (0), (1)) as k(quarters_ago)
     ),
     pairs as (
       select tr.t_type, s.entry_date as start_date, e.entry_date - s.entry_date as days
         from transitions tr
         join eligible s on s.entry_type = tr.start_type
         join eligible e on e.user_id = s.user_id and e.entry_type = tr.end_type
        where e.entry_date >= s.entry_date
     )
     select tr.t_type::text as transition_type,
            qu.quarters_ago,
            qu.from_month,
            (qu.from_month + interval '2 months')::date as to_month,
            count(p.days)::integer as count,
            round((percentile_cont(0.5) within group (order by p.days))::numeric) as median_days,
            round((percentile_cont(0.25) within group (order by p.days))::numeric) as p25_days,
            round((percentile_cont(0.75) within group (order by p.days))::numeric) as p75_days
       from transitions tr
      cross join quarters qu
       left join pairs p
         on p.t_type = tr.t_type
        and p.start_date >= qu.from_month
        and p.start_date < (qu.from_month + interval '3 months')::date
      where ($1::text is null or tr.t_type = $1::text)
      group by tr.t_type, qu.quarters_ago, qu.from_month
      order by tr.t_type, qu.quarters_ago`,
    [q.transition, q.program, q.minAccountAgeDays, q.today]
  );
}

const quarterLabel = (fromMonth: string) =>
  `${fromMonth.slice(0, 4)}-Q${Math.floor((Number(fromMonth.slice(5, 7)) - 1) / 3) + 1}`;

/**
 * Rule 3 and 4, separate from SQL so they can be tested on their own. `monthly`
 * must be the monthly rows returned in the same response (same snapshot, same
 * program and transition filter): R is computed from exactly those rows.
 */
export function pickQuarters(candidates: QuarterCandidate[], monthly: CommunityStat[]): CommunityQuarter[] {
  const byTransition = new Map<string, QuarterCandidate[]>();
  for (const c of candidates) {
    byTransition.set(c.transition_type, [...(byTransition.get(c.transition_type) ?? []), c]);
  }
  const picked: CommunityQuarter[] = [];
  for (const [transition, list] of [...byTransition].sort(([a], [b]) => a.localeCompare(b))) {
    const chosen = [...list]
      .sort((a, b) => a.quarters_ago - b.quarters_ago) // current quarter first
      .find((c) => {
        if (c.count < STATS_MIN_GROUP_SIZE || c.median_days === null) return false;
        const inPublishedMonths = monthly
          .filter(
            (m) =>
              m.transition_type === transition &&
              m.start_month >= c.from_month &&
              m.start_month <= c.to_month
          )
          .reduce((sum, m) => sum + m.count, 0);
        const rest = c.count - inPublishedMonths;
        return rest === 0 || rest >= STATS_MIN_GROUP_SIZE;
      });
    if (chosen && chosen.median_days !== null) {
      const quartiles = chosen.count >= STATS_MIN_QUARTILE_SIZE;
      picked.push({
        transition_type: chosen.transition_type,
        quarter: quarterLabel(chosen.from_month),
        from_month: chosen.from_month,
        to_month: chosen.to_month,
        count: chosen.count,
        median_days: chosen.median_days,
        p25_days: quartiles ? chosen.p25_days : null,
        p75_days: quartiles ? chosen.p75_days : null,
      });
    }
  }
  return picked;
}

export interface ReadOptions {
  /** Tests only: today's date instead of the database clock */
  today?: string;
  /** Tests only: runs between the monthly read and the quarter read */
  afterMonthlyRead?: () => Promise<void>;
}

/**
 * Everything the endpoint publishes for one program: monthly rows and at
 * most one quarter per transition, read from one snapshot (rule 5). A null
 * program (missing or not a known program) publishes nothing (rule 1).
 */
export async function readCommunityFigures(
  pool: Pool,
  query: { transition: string | null; program: string | null; minAccountAgeDays: number },
  options: ReadOptions = {}
): Promise<CommunityFigures> {
  const { program } = query;
  if (program === null) return { stats: [], quarters: [] };
  return withTransaction(
    pool,
    async (client) => {
      const today =
        options.today ??
        (await queryOne<{ today: string }>(
          client,
          `select to_char((now() at time zone 'utc')::date, 'YYYY-MM-DD') as today`
        ))!.today;
      const q: CommunityQuery = { ...query, program, today };
      const stats = await getCommunityStatistics(client, q);
      await options.afterMonthlyRead?.();
      const quarters = pickQuarters(await getQuarterCandidates(client, q), stats);
      return { stats, quarters };
    },
    { isolation: 'repeatable read', readOnly: true }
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
    if (transition !== null && !(TRANSITIONS as readonly string[]).includes(transition)) {
      throw validationError(`transition: must be one of ${TRANSITIONS.join(', ')}`);
    }
    // Statistics are published per program only (rule 1). A missing or
    // unknown program is not an error, so builds that did not send one keep
    // working: they get empty lists.
    const program =
      programParam !== undefined && (PROGRAMS as readonly string[]).includes(programParam)
        ? programParam
        : null;

    const figures = await readCommunityFigures(pool, {
      transition,
      program,
      minAccountAgeDays: config.statsMinAccountAgeDays,
    });
    return c.json(figures);
  });

  return app;
}
