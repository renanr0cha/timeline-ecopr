/**
 * Plain-language views of how IRCC's published figures moved over time, for
 * the trend charts. Only IRCC's own published numbers are used: no
 * projections, no verdicts ("faster", "late"), no judgement of the user's
 * application.
 */
import type { BarListItem } from '../components/charts/bar-list';
import type { ColumnChartItem } from '../components/charts/column-chart';
import { getProgramLabelInSentence } from '../constants/programs';
import {
  CommunityQuarter,
  OfficialDataOrigin,
  OfficialHistoryPoint,
  OfficialStepHistoryPoint,
  Program,
} from '../types';
import { formatDisplayDate, formatMonthYear, formatMonthYearLong } from './dates';
import { statusValueText } from './estimates';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const people = (n: number) => `about ${n.toLocaleString('en-CA')}`;
const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
const upperFirst = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Where the figures shown come from: copies saved by the Internet Archive
 * (origin 'archive', stored from the server's bundled seed) or this app's own
 * daily download (origin 'live'). It only says where each stored copy came
 * from: an archived copy may also have been confirmed later by a daily check,
 * so it never calls archived updates "from before" those checks.
 * Null when no point says where it came from (older servers).
 */
export function historySourceNote(
  points: { origin?: OfficialDataOrigin | null; source_last_updated: string | null }[]
): string | null {
  const archived = points.filter((p) => p.origin === 'archive');
  const live = points.filter((p) => p.origin === 'live');
  if (archived.length === 0 && live.length === 0) return null;
  if (archived.length === 0) {
    return "Every update shown was downloaded from IRCC's file by this app's daily check.";
  }
  if (live.length === 0) {
    return "Every update shown comes from copies of IRCC's file saved by the Internet Archive.";
  }
  const firstLiveIndex = points.findIndex((p) => p.origin === 'live');
  const archivedFirst = points.map((p) => p.origin).lastIndexOf('archive') < firstLiveIndex;
  const firstLive = formatDisplayDate(points[firstLiveIndex].source_last_updated);
  return archivedFirst && firstLive
    ? `Updates before ${firstLive} come from copies of IRCC's file saved by the Internet Archive; later ones were downloaded by this app's daily check.`
    : 'Updates marked "archived copy" come from copies of IRCC\'s file saved by the Internet Archive; the others were downloaded by this app\'s daily check.';
}

/** IRCC date of the earliest release stored on the server (server/seed/flpt/manifest.json) */
export const FIRST_STORED_RELEASE = '2025-10-09';
/** The server sends at most this many history points, the most recent ones */
export const HISTORY_POINTS_MAX = 24;
/**
 * Programs whose IRCC key changed after the first stored release (January
 * 2026: `caregiver` replaced the separate caregiver pilot keys). IRCC
 * published figures for these applicants under the old keys, which the
 * server does not map, so the first stored figure under the current key is
 * never called IRCC's first.
 */
const RENAMED_KEY_PROGRAMS: readonly Program[] = ['caregiver'];

/** "2025-10-09" -> "2025-09-01" */
const monthBefore = (date: string) => {
  const y = Number(date.slice(0, 4));
  const m = Number(date.slice(5, 7));
  return m === 1 ? `${y - 1}-12-01` : `${y}-${String(m - 1).padStart(2, '0')}-01`;
};

/**
 * Whether the first stored update with a figure for the application month is
 * really the first one IRCC published for it. History only reaches back to
 * the earliest stored release (and to the most recent HISTORY_POINTS_MAX),
 * while IRCC published figures for older application months before that.
 * True when:
 * - a stored update before it had no figure for the month (IRCC had not
 *   published one yet; stored releases have no gaps since the first one), or
 * - it is the first stored release and the month is at most one month older
 *   (IRCC lists a month from the following month's release on),
 * and the program's IRCC key was not renamed.
 */
export function isIrccFirstFigure(
  history: OfficialHistoryPoint[],
  applicationMonth: string | null,
  program?: Program | null
): boolean {
  if (!applicationMonth || (program && RENAMED_KEY_PROGRAMS.includes(program))) return false;
  const firstWith = history.findIndex((p) => p.status !== null);
  if (firstWith < 0) return false;
  if (firstWith > 0) return true;
  return (
    history[0].source_last_updated === FIRST_STORED_RELEASE &&
    applicationMonth >= monthBefore(FIRST_STORED_RELEASE)
  );
}

/** "the earliest IRCC update stored here", or the capped variant when the server sent its maximum */
const earliestPhrase = (history: unknown[]) =>
  history.length >= HISTORY_POINTS_MAX
    ? `the earliest of the last ${HISTORY_POINTS_MAX} IRCC updates`
    : 'the earliest IRCC update stored here';

/** The release a point belongs to, e.g. "Dec 7, 2026" */
const releaseLabel = (p: OfficialHistoryPoint) =>
  formatDisplayDate(p.source_last_updated) ?? 'Unknown date';
/** The release month in words, e.g. "December 2026" */
const releaseMonth = (p: OfficialHistoryPoint) =>
  formatMonthYearLong(p.source_last_updated) || releaseLabel(p);
/** Short column label, e.g. "Dec '26" (a month, not a day) */
const shortLabel = (date: string | null) => {
  const m = formatMonthYear(date);
  return m ? `${m.slice(0, 3)} '${m.slice(-2)}` : '?';
};

/** IRCC's figure for the month as a value label, e.g. "6 months left", "about 1 month left" */
function cohortText(p: OfficialHistoryPoint): string {
  if (p.status === 'estimate' && p.raw_text) return lowerFirst(p.raw_text);
  if (p.status === 'need_more_time') return 'no estimate (IRCC said it needs more time)';
  return statusValueText(p.status, p.months_left);
}

type FigureKind = 'estimate' | 'over_10y' | 'need_more_time' | 'none';
const figureKind = (p: OfficialHistoryPoint): FigureKind =>
  p.status === 'estimate' && (p.raw_text || p.months_left !== null)
    ? 'estimate'
    : p.status === 'over_10y' || p.status === 'need_more_time'
      ? p.status
      : 'none';

/** IRCC's figure as a past-tense clause, e.g. "IRCC estimated 6 months left for applications received in April 2026" */
function pastClause(p: OfficialHistoryPoint, forWhat: string): string {
  switch (figureKind(p)) {
    case 'estimate':
      return `IRCC estimated ${cohortText(p)} for ${forWhat}`;
    case 'over_10y':
      return `IRCC estimated over 10 years for ${forWhat}`;
    case 'need_more_time':
      return `IRCC gave no estimate for ${forWhat}; it said it needed more time`;
    default:
      return `IRCC published no figure for ${forWhat}`;
  }
}

/** IRCC's figure as a present-tense predicate for "it", e.g. "estimates about 1 month left" */
function presentClause(p: OfficialHistoryPoint): string {
  switch (figureKind(p)) {
    case 'estimate':
      return `estimates ${cohortText(p)}`;
    case 'over_10y':
      return 'estimates over 10 years';
    case 'need_more_time':
      return 'gives no estimate; it says it needs more time';
    default:
      return 'publishes no figure for this month';
  }
}

const sameFigures = (a: OfficialHistoryPoint, b: OfficialHistoryPoint) =>
  a.status === b.status && a.months_left === b.months_left && a.people_ahead === b.people_ahead;

export interface CohortTrend {
  /** e.g. "Apr 2026" */
  monthLabel: string;
  /** IRCC updates with a figure for the month, oldest first */
  points: OfficialHistoryPoint[];
  /** Months-left column chart, oldest first */
  monthsChart: ColumnChartItem[];
  monthsChartLabel: string;
  /** People-ahead column chart, oldest first; empty when IRCC gave no counts */
  peopleChart: ColumnChartItem[];
  peopleChartLabel: string;
  /** Every update as a row, newest first */
  rows: BarListItem[];
  /** "How IRCC's estimate has moved": earliest stored figure vs the latest */
  moved: string[];
  /** The first point is the first figure IRCC published for the month (see isIrccFirstFigure) */
  firstIsIrccFirst: boolean;
  /** Consecutive updates that repeat the previous figures */
  repeats: string[];
  /** Where the figures come from, or null */
  sourceNote: string | null;
}

/**
 * The user's application month at each stored IRCC update where IRCC
 * published a figure for it (months left and people ahead). Null without an
 * application month or any such update.
 */
export function cohortTrend(
  history: OfficialHistoryPoint[],
  applicationMonth: string | null,
  program?: Program | null
): CohortTrend | null {
  const monthLong = formatMonthYearLong(applicationMonth);
  const monthLabel = formatMonthYear(applicationMonth);
  if (!monthLong) return null;
  const points = history.filter((p) => p.status !== null);
  if (points.length === 0) return null;

  const first = points[0];
  const last = points[points.length - 1];
  const forMonth = `applications received in ${monthLong}`;

  const monthsChart: ColumnChartItem[] = points.map((p) => ({
    key: String(p.snapshot_id),
    label: shortLabel(p.source_last_updated),
    value: p.status === 'estimate' ? p.months_left : null,
    valueText: cohortText(p),
  }));
  const peopleChart: ColumnChartItem[] = points.some((p) => p.people_ahead !== null)
    ? points.map((p) => ({
        key: String(p.snapshot_id),
        label: shortLabel(p.source_last_updated),
        value: p.people_ahead,
        valueText: p.people_ahead !== null ? `${people(p.people_ahead)} ahead` : 'not published',
      }))
    : [];

  const rows: BarListItem[] = points
    .map((p, i) => {
      const previous = i > 0 ? points[i - 1] : null;
      const detail = [
        p.people_ahead !== null ? `${upperFirst(people(p.people_ahead))} people ahead` : null,
        previous && sameFigures(previous, p)
          ? 'same figures as the update before'
          : previous && p.people_ahead !== null && previous.people_ahead === p.people_ahead
            ? 'same people-ahead count as the update before'
            : null,
        p.origin === 'archive' ? 'archived copy' : null,
      ]
        .filter(Boolean)
        .join(' · ');
      return {
        key: String(p.snapshot_id),
        label: releaseLabel(p),
        value: p.status === 'estimate' ? p.months_left : null,
        valueText: cohortText(p),
        detail: detail || undefined,
      };
    })
    .reverse();

  const firstIsIrccFirst = isIrccFirstFigure(history, applicationMonth, program);
  const firstNote = firstIsIrccFirst
    ? `IRCC's first update to include ${monthLong}`
    : earliestPhrase(history);
  const moved: string[] = [];
  if (points.length === 1) {
    moved.push(
      `In ${releaseMonth(first)} (${firstNote}), ${pastClause(first, forMonth)}. Changes will show here after IRCC's next update.`
    );
  } else {
    const same = cohortText(first) === cohortText(last);
    moved.push(
      `In ${releaseMonth(first)} (${firstNote}), ${pastClause(first, forMonth)}.`,
      same && figureKind(last) === 'estimate'
        ? `In ${releaseMonth(last)} it estimates the same: ${cohortText(last)}.`
        : `In ${releaseMonth(last)} it ${same ? 'still ' : ''}${presentClause(last)}.`
    );
    if (first.people_ahead !== null && last.people_ahead !== null) {
      moved.push(
        `People ahead: ${people(first.people_ahead)} in ${releaseMonth(first)}, ${people(last.people_ahead)} in ${releaseMonth(last)}.`
      );
    }
  }

  const repeats: string[] = [];
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    if (sameFigures(a, b)) {
      repeats.push(
        `IRCC's ${releaseLabel(b)} update repeats the figures of its ${releaseLabel(a)} update.`
      );
    } else if (b.people_ahead !== null && a.people_ahead === b.people_ahead) {
      repeats.push(
        `IRCC's ${releaseLabel(b)} update shows the same number of people ahead as its ${releaseLabel(a)} update (${people(b.people_ahead)}).`
      );
    }
  }

  const range =
    points.length === 1 ? releaseLabel(first) : `${releaseLabel(first)} to ${releaseLabel(last)}`;
  return {
    monthLabel,
    points,
    monthsChart,
    monthsChartLabel: `IRCC's estimate of months left for ${forMonth}, at each IRCC update from ${range}. Latest: ${cohortText(last)}.`,
    peopleChart,
    peopleChartLabel:
      last.people_ahead !== null
        ? `People ahead of ${forMonth}, at each IRCC update from ${range}. Latest: ${people(last.people_ahead)}.`
        : `People ahead of ${forMonth}, at each IRCC update from ${range}.`,
    rows,
    moved,
    firstIsIrccFirst,
    repeats,
    sourceNote: historySourceNote(points),
  };
}

/**
 * One line for the Home estimate card: the earliest stored IRCC figure for
 * the user's month (called IRCC's first only when it is, see
 * isIrccFirstFigure), when IRCC has updated it at least once since. Null
 * otherwise.
 */
export function homeTrendLine(
  history: OfficialHistoryPoint[],
  applicationMonth: string | null,
  program?: Program | null
): string | null {
  const trend = cohortTrend(history, applicationMonth, program);
  if (!trend || trend.points.length < 2) return null;
  const first = trend.points[0];
  const when = formatMonthYear(first.source_last_updated);
  if (trend.firstIsIrccFirst) {
    return figureKind(first) === 'estimate'
      ? `IRCC's first estimate for this month (${when}): ${cohortText(first)}.`
      : `IRCC's first update for this month (${when}): ${cohortText(first)}.`;
  }
  return `${upperFirst(earliestPhrase(history))} (${when}), for this month: ${cohortText(first)}.`;
}

export interface StepTrend {
  /** "year": one column per year (its latest stored figure); "month": one per point (one per month) */
  resolution: 'year' | 'month';
  chart: ColumnChartItem[];
  chartLabel: string;
  /** e.g. "IRCC published 62 days in August 2018. A year before its latest update ... " */
  sentence: string;
  /** The last 24 monthly points, newest first */
  rows: BarListItem[];
  sourceNote: string | null;
}

const daysText = (p: OfficialStepHistoryPoint) =>
  p.days !== null ? plural(p.days, 'day') : `"${p.raw_text}"`;

/** Months between two YYYY-MM-DD dates (whole months, by calendar month) */
const monthIndex = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;

/**
 * IRCC's published processing time for a step over time (today the PR card
 * for a new permanent resident). Up to 24 monthly points are charted as they
 * are; a longer series is charted as one column per year: the latest figure
 * stored for that year, which for past years is the latest archived copy, not
 * necessarily the last figure IRCC published that year. Null when there is
 * nothing to show.
 */
export function stepTrend(
  history: OfficialStepHistoryPoint[],
  step: string = 'ecopr_to_pr_card'
): StepTrend | null {
  const points = history
    .filter((p) => p.step === step)
    .sort((a, b) => a.source_last_updated.localeCompare(b.source_last_updated));
  if (points.length === 0) return null;
  const first = points[0];
  const last = points[points.length - 1];

  let resolution: StepTrend['resolution'] = 'month';
  let charted = points;
  if (points.length > 24) {
    resolution = 'year';
    const byYear = new Map<string, OfficialStepHistoryPoint>();
    for (const p of points) byYear.set(p.source_last_updated.slice(0, 4), p); // latest wins
    charted = [...byYear.values()];
  }
  const chart: ColumnChartItem[] = charted.map((p) => ({
    key: p.source_last_updated,
    label:
      resolution === 'year' ? p.source_last_updated.slice(0, 4) : shortLabel(p.source_last_updated),
    value: p.days,
    valueText:
      resolution === 'year'
        ? `${daysText(p)} (${formatMonthYear(p.source_last_updated)})`
        : daysText(p),
  }));

  // The sentence starts where the chart does. By year, that is the first
  // column: the last figure stored for the first year, not the oldest one
  const start = charted[0];
  const startWhen = formatMonthYearLong(start.source_last_updated);
  const lastWhen =
    formatDisplayDate(last.source_last_updated) ?? formatMonthYearLong(last.source_last_updated);
  let sentence: string;
  if (points.length === 1) {
    sentence = `IRCC published ${daysText(last)} in its ${lastWhen} update.`;
  } else {
    // A point about a year before the latest, when the series reaches that
    // far and it falls after the start
    const target = monthIndex(last.source_last_updated) - 12;
    const yearBefore = [...points]
      .reverse()
      .find((p) => monthIndex(p.source_last_updated) <= target);
    const middle =
      yearBefore && yearBefore.source_last_updated > start.source_last_updated
        ? `${daysText(yearBefore)} in ${formatMonthYearLong(yearBefore.source_last_updated)}`
        : null;
    sentence =
      resolution === 'year'
        ? `The last figure stored here for ${start.source_last_updated.slice(0, 4)} is ` +
          `${daysText(start)}, from ${startWhen}. IRCC published ` +
          (middle ? `${middle} and ` : '') +
          `${daysText(last)} in its ${lastWhen} update.`
        : `IRCC published ${daysText(start)} in ${startWhen}` +
          (middle ? `, ${middle}` : '') +
          ` and ${daysText(last)} in its ${lastWhen} update.`;
  }

  const rows: BarListItem[] = points
    .slice(-24)
    .reverse()
    .map((p) => ({
      key: p.source_last_updated,
      label: formatDisplayDate(p.source_last_updated) ?? p.source_last_updated,
      value: p.days,
      valueText: p.days !== null ? plural(p.days, 'day') : p.raw_text,
      detail: p.origin === 'archive' ? 'archived copy' : undefined,
    }));

  const span =
    points.length === 1
      ? lastWhen
      : resolution === 'year'
        ? `${first.source_last_updated.slice(0, 4)} to ${last.source_last_updated.slice(0, 4)}`
        : `${formatMonthYear(first.source_last_updated)} to ${formatMonthYear(last.source_last_updated)}`;
  return {
    resolution,
    chart,
    chartLabel: `IRCC's published processing time for new PR cards, ${
      resolution === 'year' ? 'the last figure stored here for each year' : 'one point per month'
    }, ${span}. Latest: ${daysText(last)}.`,
    sentence,
    rows,
    sourceNote: historySourceNote(points),
  };
}

export interface CommunityQuarterSummary {
  /** e.g. "Jul–Sep 2026, all CEC users who shared: median 35 days (12 people)" */
  headline: string;
  /**
   * What the figure counts (always: it is biased towards short times), then
   * the middle-half range when the server sent it (10 people or more)
   */
  detail: string;
}

/** "Jul–Sep 2026" (or "Nov 2026–Jan 2027" if it ever spans two years) */
export function quarterLabel(fromMonth: string, toMonth: string): string {
  const from = formatMonthYear(fromMonth);
  const to = formatMonthYear(toMonth);
  if (!from || !to) return `${from}–${to}`;
  return from.slice(-4) === to.slice(-4) ? `${from.slice(0, 3)}–${to}` : `${from}–${to}`;
}

/** Plain-language lines for a pooled community quarter. */
export function describeCommunityQuarter(
  quarter: CommunityQuarter,
  program: Program
): CommunityQuarterSummary {
  const period = quarterLabel(quarter.from_month, quarter.to_month);
  const range =
    quarter.p25_days !== null && quarter.p75_days !== null
      ? ` Half took ${Math.round(quarter.p25_days)}–${Math.round(quarter.p75_days)} days.`
      : '';
  return {
    headline: `${period}, all ${getProgramLabelInSentence(program)} users who shared: median ${plural(
      Math.round(quarter.median_days),
      'day'
    )} (${quarter.count} ${quarter.count === 1 ? 'person' : 'people'})`,
    detail: `Counts only people who started this step in ${period} and have already finished it, so it leans towards shorter times than the step may take.${range}`,
  };
}
