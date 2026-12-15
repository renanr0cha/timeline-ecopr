/**
 * Plain-language views of how IRCC's published figures moved over time, for
 * the trend charts. Only IRCC's own published numbers are used: no
 * projections, no verdicts ("faster", "late"), no judgement of the user's
 * application.
 */
import type { BarListItem } from '../components/charts/bar-list';
import type { ColumnChartItem } from '../components/charts/column-chart';
import { getProgramGroup } from '../constants/programs';
import { getLanguage, Language, t, tp } from '../i18n';
import { withFrenchDe } from '../i18n/format';
import {
  approximate,
  durationText,
  irccTextInSentence,
  parseIrccDuration,
} from '../i18n/ircc-text';
import {
  CommunityQuarter,
  OfficialDataOrigin,
  OfficialHistoryPoint,
  OfficialStepHistoryPoint,
  Program,
} from '../types';
import {
  formatDisplayDate,
  formatMonthRange,
  formatMonthYear,
  formatMonthYearCompact,
  formatMonthYearLong,
} from './dates';
import { daysText as dayCount, formatMonths, statusValueText, stepRawText } from './estimates';

/**
 * Where the figures shown come from: copies saved by the Internet Archive
 * (origin 'archive', stored from the server's bundled seed) or this app's own
 * daily download (origin 'live'). It only says where each stored copy came
 * from: an archived copy may also have been confirmed later by a daily check,
 * so it never calls archived updates "from before" those checks.
 * Null when no point says where it came from (older servers).
 */
export function historySourceNote(
  points: { origin?: OfficialDataOrigin | null; source_last_updated: string | null }[],
  language: Language = getLanguage()
): string | null {
  const archived = points.filter((p) => p.origin === 'archive');
  const live = points.filter((p) => p.origin === 'live');
  if (archived.length === 0 && live.length === 0) return null;
  if (archived.length === 0) return t('trend.source.allLive', undefined, language);
  if (live.length === 0) return t('trend.source.allArchive', undefined, language);
  const firstLiveIndex = points.findIndex((p) => p.origin === 'live');
  const archivedFirst = points.map((p) => p.origin).lastIndexOf('archive') < firstLiveIndex;
  const firstLive = formatDisplayDate(points[firstLiveIndex].source_last_updated, language);
  return archivedFirst && firstLive
    ? t('trend.source.archiveBefore', { date: firstLive }, language)
    : t('trend.source.marked', undefined, language);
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
const earliestPhrase = (history: unknown[], language: Language) =>
  history.length >= HISTORY_POINTS_MAX
    ? t('trend.note.earliestOfLast', { count: HISTORY_POINTS_MAX }, language)
    : t('trend.note.earliestStored', undefined, language);

/** The release a point belongs to, e.g. "Dec 7, 2026" */
const releaseLabel = (p: OfficialHistoryPoint, language: Language) =>
  formatDisplayDate(p.source_last_updated, language) ??
  t('history.unknownDate', undefined, language);
/** The release month in words, e.g. "December 2026" */
const releaseMonth = (p: OfficialHistoryPoint, language: Language) =>
  formatMonthYearLong(p.source_last_updated, language) || releaseLabel(p, language);
/** Short column label, e.g. "Dec '26" (a month, not a day) */
const shortLabel = (date: string | null, language: Language) =>
  formatMonthYearCompact(date, language) || '?';

/**
 * IRCC's figure for the month as a value label, always with "about" like
 * every other estimate in the app (see approximate): "about 6 months left",
 * "environ 1 mois restant". Rebuilt from IRCC's words, else from the number;
 * IRCC's own text only when neither is known.
 */
function cohortText(p: OfficialHistoryPoint, language: Language): string {
  if (p.status === 'estimate' && p.raw_text) {
    const duration = parseIrccDuration(p.raw_text);
    if (duration) return durationText(approximate(duration), language);
    if (language === 'en') return irccTextInSentence(p.raw_text, language);
    if (p.months_left !== null) return statusValueText(p.status, p.months_left, language);
    return p.raw_text;
  }
  if (p.status === 'need_more_time') return t('trend.cohort.needMoreTime', undefined, language);
  return statusValueText(p.status, p.months_left, language);
}

/**
 * The figure as the object of "IRCC estimated ...". English says "6 months
 * left"; French sentences say "estimait le temps restant à 6 mois", so the
 * French value is the duration alone.
 */
function cohortSentenceValue(p: OfficialHistoryPoint, language: Language): string {
  if (language === 'en') return cohortText(p, language);
  const duration = parseIrccDuration(p.raw_text);
  if (duration) return durationText(approximate({ ...duration, left: false }), language);
  if (p.months_left !== null) return formatMonths(p.months_left, language);
  return cohortText(p, language);
}

type FigureKind = 'estimate' | 'over_10y' | 'need_more_time' | 'none';
const figureKind = (p: OfficialHistoryPoint): FigureKind =>
  p.status === 'estimate' && (p.raw_text || p.months_left !== null)
    ? 'estimate'
    : p.status === 'over_10y' || p.status === 'need_more_time'
      ? p.status
      : 'none';

const FIRST_SENTENCES = {
  estimate: 'trend.moved.first.estimate',
  over_10y: 'trend.moved.first.over10y',
  need_more_time: 'trend.moved.first.needMoreTime',
  none: 'trend.moved.first.none',
} as const;

/** "In May 2026 (note), IRCC estimated 6 months left for applications received in April 2026." */
function firstSentence(
  p: OfficialHistoryPoint,
  note: string,
  month: string,
  language: Language
): string {
  return t(
    FIRST_SENTENCES[figureKind(p)],
    { when: releaseMonth(p, language), note, month, value: cohortSentenceValue(p, language) },
    language
  );
}

/** "In December 2026 it estimates about 1 month left.", "In ... it still gives no estimate; ..." */
function lastSentence(p: OfficialHistoryPoint, same: boolean, language: Language): string {
  const when = releaseMonth(p, language);
  const value = cohortSentenceValue(p, language);
  switch (figureKind(p)) {
    case 'estimate':
      return t(
        same ? 'trend.moved.last.same' : 'trend.moved.last.estimate',
        { when, value },
        language
      );
    case 'over_10y':
      return t(
        same ? 'trend.moved.last.over10yStill' : 'trend.moved.last.over10y',
        { when },
        language
      );
    case 'need_more_time':
      return t(
        same ? 'trend.moved.last.needMoreTimeStill' : 'trend.moved.last.needMoreTime',
        { when },
        language
      );
    default:
      return t(same ? 'trend.moved.last.noneStill' : 'trend.moved.last.none', { when }, language);
  }
}

const sameFigures = (a: OfficialHistoryPoint, b: OfficialHistoryPoint) =>
  a.status === b.status && a.months_left === b.months_left && a.people_ahead === b.people_ahead;

export interface CohortTrend {
  /** e.g. "April 2026" (in full: it is used in sentences) */
  monthLabel: string;
  /** IRCC updates with a figure for the month, oldest first */
  points: OfficialHistoryPoint[];
  /** Months-left column chart, oldest first */
  monthsChart: ColumnChartItem[];
  monthsChartLabel: string;
  /** People-ahead column chart, oldest first; empty when IRCC gave no counts */
  peopleChart: ColumnChartItem[];
  peopleChartLabel: string;
  /** Title over the people chart: "People ahead", or "IRCC's count for your application month" */
  peopleTitle: string;
  /** With programTotalScope: the latest count equals everyone waiting in the program */
  peopleNote: string | null;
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
 *
 * `programTotalScope`: IRCC's latest count for the month equals the
 * program's "people waiting" total (peopleIsProgramTotal), so it is not a
 * place in the queue; the phrase says where ("in this program for Quebec",
 * see programScope). The history does not carry IRCC's total at each update,
 * so the counts are then given neutrally as IRCC's count for the month, with
 * a note that the latest one equals everyone waiting; never "people ahead".
 */
export function cohortTrend(
  history: OfficialHistoryPoint[],
  applicationMonth: string | null,
  program?: Program | null,
  language: Language = getLanguage(),
  programTotalScope: string | null = null
): CohortTrend | null {
  const countMode = programTotalScope !== null;
  const monthLong = formatMonthYearLong(applicationMonth, language);
  // Used in sentences: in full, like every month in running prose ("April 2026")
  const monthLabel = monthLong;
  if (!monthLong) return null;
  const points = history.filter((p) => p.status !== null);
  if (points.length === 0) return null;

  const first = points[0];
  const last = points[points.length - 1];
  const release = (p: OfficialHistoryPoint) => releaseLabel(p, language);
  const text = (p: OfficialHistoryPoint) => cohortText(p, language);

  const monthsChart: ColumnChartItem[] = points.map((p) => ({
    key: String(p.snapshot_id),
    label: shortLabel(p.source_last_updated, language),
    value: p.status === 'estimate' ? p.months_left : null,
    // Printed under the chart, in half its width: "no estimate", not IRCC's
    // full "needs more time" wording (that is in the list and the sentences)
    valueText: p.status === 'need_more_time' ? statusValueText(p.status, null, language) : text(p),
  }));
  const peopleChart: ColumnChartItem[] = points.some((p) => p.people_ahead !== null)
    ? points.map((p) => ({
        key: String(p.snapshot_id),
        label: shortLabel(p.source_last_updated, language),
        value: p.people_ahead,
        valueText:
          p.people_ahead !== null
            ? t(
                countMode ? 'trend.countChart.value' : 'trend.peopleChart.value',
                { count: p.people_ahead },
                language
              )
            : t('estimate.value.notPublished', undefined, language),
      }))
    : [];

  const rows: BarListItem[] = points
    .map((p, i) => {
      const previous = i > 0 ? points[i - 1] : null;
      const detail = [
        p.people_ahead !== null
          ? countMode
            ? t('trend.row.count', { count: p.people_ahead }, language)
            : tp('trend.row.peopleAhead', p.people_ahead, undefined, language)
          : null,
        previous && sameFigures(previous, p)
          ? t('trend.row.sameFigures', undefined, language)
          : previous && p.people_ahead !== null && previous.people_ahead === p.people_ahead
            ? t(countMode ? 'trend.row.sameCount' : 'trend.row.samePeople', undefined, language)
            : null,
        p.origin === 'archive' ? t('trend.row.archived', undefined, language) : null,
      ]
        .filter(Boolean)
        .join(' · ');
      return {
        key: String(p.snapshot_id),
        label: release(p),
        value: p.status === 'estimate' ? p.months_left : null,
        valueText: text(p),
        detail: detail || undefined,
      };
    })
    .reverse();

  const firstIsIrccFirst = isIrccFirstFigure(history, applicationMonth, program);
  const firstNote = firstIsIrccFirst
    ? t('trend.note.firstToInclude', { month: monthLong }, language)
    : earliestPhrase(history, language);
  const moved: string[] = [];
  if (points.length === 1) {
    moved.push(
      `${firstSentence(first, firstNote, monthLong, language)} ${t('trend.moved.nextUpdate', undefined, language)}`
    );
  } else {
    const same = text(first) === text(last);
    moved.push(
      firstSentence(first, firstNote, monthLong, language),
      lastSentence(last, same, language)
    );
    if (first.people_ahead !== null && last.people_ahead !== null) {
      moved.push(
        t(
          countMode ? 'trend.moved.count' : 'trend.moved.peopleAhead',
          {
            first: first.people_ahead,
            firstWhen: releaseMonth(first, language),
            last: last.people_ahead,
            lastWhen: releaseMonth(last, language),
          },
          language
        )
      );
    }
  }

  const repeats: string[] = [];
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    if (sameFigures(a, b)) {
      repeats.push(t('trend.repeat.same', { later: release(b), earlier: release(a) }, language));
    } else if (b.people_ahead !== null && a.people_ahead === b.people_ahead) {
      repeats.push(
        t(
          countMode ? 'trend.repeat.sameCount' : 'trend.repeat.samePeople',
          { later: release(b), earlier: release(a), count: b.people_ahead },
          language
        )
      );
    }
  }

  const range =
    points.length === 1 ? { date: release(first) } : { from: release(first), to: release(last) };
  const one = points.length === 1;
  return {
    monthLabel,
    points,
    monthsChart,
    monthsChartLabel: t(
      one ? 'trend.monthsChart.one' : 'trend.monthsChart.many',
      { month: monthLong, ...range, latest: text(last) },
      language
    ),
    peopleChart,
    peopleChartLabel:
      last.people_ahead !== null
        ? t(
            countMode
              ? one
                ? 'trend.countChart.oneLatest'
                : 'trend.countChart.manyLatest'
              : one
                ? 'trend.peopleChart.oneLatest'
                : 'trend.peopleChart.manyLatest',
            {
              month: monthLong,
              ...range,
              count: last.people_ahead,
              scope: programTotalScope ?? '',
            },
            language
          )
        : t(
            countMode
              ? one
                ? 'trend.countChart.one'
                : 'trend.countChart.many'
              : one
                ? 'trend.peopleChart.one'
                : 'trend.peopleChart.many',
            { month: monthLong, ...range },
            language
          ),
    peopleTitle: t(countMode ? 'stats.peopleCount' : 'stats.peopleAhead', undefined, language),
    peopleNote:
      countMode && last.people_ahead !== null
        ? t('stats.peopleCountNote', { scope: programTotalScope ?? '' }, language)
        : null,
    rows,
    moved,
    firstIsIrccFirst,
    repeats,
    sourceNote: historySourceNote(points, language),
  };
}

/**
 * One line for the Home estimate card: the earliest stored IRCC figure for
 * the user's month (called IRCC's first only when it is, see
 * isIrccFirstFigure), when IRCC has updated it at least once since, naming
 * both the application month and the month IRCC published it. Null otherwise.
 */
export function homeTrendLine(
  history: OfficialHistoryPoint[],
  applicationMonth: string | null,
  program?: Program | null,
  language: Language = getLanguage()
): string | null {
  const trend = cohortTrend(history, applicationMonth, program, language);
  if (!trend || trend.points.length < 2) return null;
  const first = trend.points[0];
  // Both months named: the user's application month, and when IRCC published
  // the figure ("this month (May 2026)" read as either)
  const month = formatMonthYearLong(applicationMonth, language);
  const when = formatMonthYearLong(first.source_last_updated, language);
  const value = cohortText(first, language);
  if (trend.firstIsIrccFirst) {
    return figureKind(first) === 'estimate'
      ? t('trend.home.firstEstimate', { month, when, value }, language)
      : t('trend.home.firstUpdate', { month, when, value }, language);
  }
  return history.length >= HISTORY_POINTS_MAX
    ? t('trend.home.earliestOfLast', { count: HISTORY_POINTS_MAX, month, when, value }, language)
    : t('trend.home.earliestStored', { month, when, value }, language);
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

/** "37 days", or IRCC's text in quotes when it gives no number */
const stepValue = (p: OfficialStepHistoryPoint, language: Language) =>
  p.days !== null
    ? dayCount(p.days, language)
    : t('common.quoted', { text: stepRawText(p.raw_text, language) }, language);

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
  step: string = 'ecopr_to_pr_card',
  language: Language = getLanguage()
): StepTrend | null {
  const points = history
    .filter((p) => p.step === step)
    .sort((a, b) => a.source_last_updated.localeCompare(b.source_last_updated));
  if (points.length === 0) return null;
  const first = points[0];
  const last = points[points.length - 1];
  const value = (p: OfficialStepHistoryPoint) => stepValue(p, language);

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
      resolution === 'year'
        ? p.source_last_updated.slice(0, 4)
        : shortLabel(p.source_last_updated, language),
    value: p.days,
    valueText:
      resolution === 'year'
        ? t(
            'trend.step.yearValue',
            { value: value(p), month: formatMonthYear(p.source_last_updated, language) },
            language
          )
        : value(p),
  }));

  // The sentence starts where the chart does. By year, that is the first
  // column: the last figure stored for the first year, not the oldest one
  const start = charted[0];
  const startWhen = formatMonthYearLong(start.source_last_updated, language);
  const lastWhen =
    formatDisplayDate(last.source_last_updated, language) ??
    formatMonthYearLong(last.source_last_updated, language);
  let sentence: string;
  if (points.length === 1) {
    sentence = t('trend.step.one', { value: value(last), when: lastWhen }, language);
  } else {
    // A point about a year before the latest, when the series reaches that
    // far and it falls after the start
    const target = monthIndex(last.source_last_updated) - 12;
    const yearBefore = [...points]
      .reverse()
      .find((p) => monthIndex(p.source_last_updated) <= target);
    const middle =
      yearBefore && yearBefore.source_last_updated > start.source_last_updated
        ? {
            middleValue: value(yearBefore),
            middleWhen: formatMonthYearLong(yearBefore.source_last_updated, language),
          }
        : null;
    const params = {
      year: start.source_last_updated.slice(0, 4),
      startValue: value(start),
      startWhen,
      lastValue: value(last),
      lastWhen,
      ...middle,
    };
    sentence =
      resolution === 'year'
        ? t(middle ? 'trend.step.yearMiddle' : 'trend.step.year', params, language)
        : t(middle ? 'trend.step.monthMiddle' : 'trend.step.month', params, language);
  }

  const rows: BarListItem[] = points
    .slice(-24)
    .reverse()
    .map((p) => ({
      key: p.source_last_updated,
      label: formatDisplayDate(p.source_last_updated, language) ?? p.source_last_updated,
      value: p.days,
      valueText: p.days !== null ? dayCount(p.days, language) : stepRawText(p.raw_text, language),
      detail: p.origin === 'archive' ? t('trend.row.archived', undefined, language) : undefined,
    }));

  const latest = value(last);
  const chartLabel =
    points.length === 1
      ? t('trend.step.chart.single', { when: lastWhen, latest }, language)
      : resolution === 'year'
        ? t(
            'trend.step.chart.year',
            {
              from: withFrenchDe(first.source_last_updated.slice(0, 4), language),
              to: last.source_last_updated.slice(0, 4),
              latest,
            },
            language
          )
        : t(
            'trend.step.chart.month',
            {
              from: withFrenchDe(formatMonthYear(first.source_last_updated, language), language),
              to: formatMonthYear(last.source_last_updated, language),
              latest,
            },
            language
          );
  return {
    resolution,
    chart,
    chartLabel,
    sentence,
    rows,
    sourceNote: historySourceNote(points, language),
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

/** "Jul–Sep 2026" (or "Nov 2026–Jan 2027" if it ever spans two years); "juill.–sept. 2026" */
export function quarterLabel(
  fromMonth: string,
  toMonth: string,
  language: Language = getLanguage()
): string {
  return formatMonthRange(fromMonth, toMonth, language);
}

/** Plain-language lines for a pooled community quarter. */
export function describeCommunityQuarter(
  quarter: CommunityQuarter,
  program: Program,
  language: Language = getLanguage()
): CommunityQuarterSummary {
  const period = quarterLabel(quarter.from_month, quarter.to_month, language);
  const range =
    quarter.p25_days !== null && quarter.p75_days !== null
      ? ` ${t(
          'community.quarter.range',
          { p25: Math.round(quarter.p25_days), p75: Math.round(quarter.p75_days) },
          language
        )}`
      : '';
  return {
    headline: tp(
      'community.quarter.headline',
      quarter.count,
      {
        period,
        group: getProgramGroup(program, language),
        median: dayCount(Math.round(quarter.median_days), language),
      },
      language
    ),
    detail: `${t('community.quarter.detail', { period }, language)}${range}`,
  };
}
