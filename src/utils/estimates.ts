import type { BarListItem } from '../components/charts/bar-list';
import { getLanguage, Language, lowerFirst, t, tp, upperFirst } from '../i18n';
import { monthList, withFrenchDe } from '../i18n/format';
import {
  approximate,
  durationText,
  irccText,
  parseIrccDuration,
  valueAfterLabel,
} from '../i18n/ircc-text';
import {
  CohortEstimate,
  OfficialDataOrigin,
  OfficialEstimate,
  OfficialEstimateStatus,
  OfficialHistoryPoint,
  OfficialStepTime,
} from '../types';
import {
  daysBetween,
  daysSince,
  formatDateOnly,
  formatDisplayDate,
  formatMonthYear,
  formatMonthYearLong,
  todayDateOnly,
} from './dates';

/** "about 4 months", "less than a month" ("environ 4 mois", "moins d'un mois") */
export function formatMonths(months: number, language: Language = getLanguage()): string {
  if (months < 1) return t('estimate.months.lessThanOne', undefined, language);
  return tp('estimate.months.about', Math.round(months), undefined, language);
}

/** "37 days" / "37 jours" */
export const daysText = (days: number, language: Language = getLanguage()): string =>
  tp('units.days', days, undefined, language);

export interface EstimateSummary {
  /** Main line, e.g. "About 4 months left" */
  headline: string;
  /** Supporting sentence explaining what the number is */
  explanation: string;
  /** e.g. "IRCC data updated Nov 17, 2026" */
  asOf: string | null;
  /** True when `explanation` already ends with addReceivedDateHint() */
  asksForReceivedDate: boolean;
  /**
   * False when IRCC publishes no figure at all for the program ("No official
   * estimate"): there is then no estimate to call "not a guarantee"
   */
  hasFigure: boolean;
}

/** Asks a user with no received date to add it */
export const addReceivedDateHint = (language: Language = getLanguage()): string =>
  t('estimate.addReceivedDateHint', undefined, language);

/**
 * Turn IRCC's estimate into plain language. The wording stays close to
 * IRCC's own: this is their estimate of time to a final decision, not a
 * prediction of any single step, and not a guarantee.
 *
 * With `programWide` (see programWideFigure) covering the user's month, the
 * explanation says the figure is the same for every recent month, a figure
 * for the whole program rather than for the month's place in the queue.
 */
export function summariseEstimate(
  estimate: OfficialEstimate,
  language: Language = getLanguage(),
  programWide: ProgramWideFigure | null = null
): EstimateSummary {
  // Months in running prose are written in full ("April 2026")
  const month = formatMonthYearLong(estimate.application_month, language);
  const updated = formatDisplayDate(estimate.source_last_updated, language);
  const asOf = updated ? t('estimate.asOf', { date: updated }, language) : null;
  const explain = (
    withMonth:
      | 'estimate.explanation.estimate.month'
      | 'estimate.explanation.needMoreTime.month'
      | 'estimate.explanation.over10y.month',
    withoutMonth:
      | 'estimate.explanation.estimate.noMonth'
      | 'estimate.explanation.needMoreTime.noMonth'
      | 'estimate.explanation.over10y.noMonth'
  ) => (month ? t(withMonth, { month }, language) : t(withoutMonth, undefined, language));

  const wide = programWide?.includesUserMonth ? programWide : null;

  switch (estimate.status) {
    case 'estimate':
      if (estimate.months_left !== null) {
        return {
          headline:
            estimate.months_left < 1
              ? t('estimate.headline.lessThanOne', undefined, language)
              : tp(
                  'estimate.headline.about',
                  Math.round(estimate.months_left),
                  undefined,
                  language
                ),
          explanation:
            wide && month && estimate.application_month
              ? programWideExplanation(wide, estimate.application_month, language)
              : explain(
                  'estimate.explanation.estimate.month',
                  'estimate.explanation.estimate.noMonth'
                ),
          asOf,
          asksForReceivedDate: false,
          hasFigure: true,
        };
      }
      break;
    case 'need_more_time':
      return {
        headline: t('estimate.headline.needMoreTime', undefined, language),
        explanation: explain(
          'estimate.explanation.needMoreTime.month',
          'estimate.explanation.needMoreTime.noMonth'
        ),
        asOf,
        asksForReceivedDate: false,
        hasFigure: true,
      };
    case 'over_10y':
      return {
        headline: t('estimate.headline.over10y', undefined, language),
        explanation: explain(
          'estimate.explanation.over10y.month',
          'estimate.explanation.over10y.noMonth'
        ),
        asOf,
        asksForReceivedDate: false,
        hasFigure: true,
      };
  }

  if (estimate.current_text) {
    const asksForReceivedDate = !estimate.application_month;
    return {
      // IRCC's "applying today" figure, in its own words (rebuilt in French)
      headline: currentText(estimate.current_text, estimate.current_months, language),
      explanation: t(
        asksForReceivedDate
          ? 'estimate.explanation.applyingToday.addDate'
          : 'estimate.explanation.applyingToday.noMonthEstimate',
        undefined,
        language
      ),
      asOf,
      asksForReceivedDate,
      hasFigure: true,
    };
  }

  return {
    headline: t('estimate.headline.none', undefined, language),
    explanation: t('estimate.explanation.none', undefined, language),
    asOf,
    asksForReceivedDate: false,
    hasFigure: false,
  };
}

/**
 * IRCC's "applying today" text ("About 6 months") in the app's language: as
 * published in English; rebuilt in French from its wording, or from the
 * number when the wording is not recognised (IRCC's English as a last resort).
 *
 * A bare number of months or years ("11 months": IRCC writes Quebec skilled
 * workers this way, and some updates of other programs) gets "About", like
 * every other estimate in the app ("About 11 months"): IRCC alternates
 * between "6 months" and "About 6 months" for the same kind of figure, and
 * the app's month-by-month figures always say "about".
 */
export function currentText(
  text: string,
  months: number | null,
  language: Language = getLanguage()
): string {
  const duration = parseIrccDuration(text);
  if (duration && duration.qualifier === 'exact' && !duration.left && duration.unit !== 'day') {
    return upperFirst(durationText(approximate(duration), language));
  }
  const shown = irccText(text, language) ?? text;
  if (language !== 'en' && shown === text && months !== null) {
    const words = formatMonths(months, language);
    return words.charAt(0).toUpperCase() + words.slice(1);
  }
  return shown;
}

/**
 * Fewest consecutive newest application months with the program-wide figure
 * before they are shown as one. Two can match by chance in a single release
 * (CEC in June 2026: IRCC carried its May counts over and the newest two
 * months both equalled the total); three or more have only happened where the
 * program stopped receiving applications (caregivers, Quebec parents and
 * grandparents in 2026 releases).
 */
export const PROGRAM_WIDE_MIN_MONTHS = 3;

export interface ProgramWideFigure {
  /** Oldest application month with the program-wide figure (YYYY-MM-01) */
  fromMonth: string;
  /** Newest application month with it (YYYY-MM-01) */
  toMonth: string;
  /** Every application month with it, oldest first (only months IRCC listed) */
  months: string[];
  /** Region of IRCC's figure ('roc', 'quebec'; 'all' or null when not split) */
  estimateRegion: string | null;
  /**
   * No month between fromMonth and toMonth is missing from IRCC's list, so
   * "every application month from … to …" is true
   */
  continuous: boolean;
  status: OfficialEstimateStatus;
  monthsLeft: number | null;
  /** IRCC's total waiting in the program, which is also its people-ahead count for these months */
  totalWaiting: number;
  /** The user's own application month has this figure */
  includesUserMonth: boolean;
}

/**
 * The newest application months for which IRCC's figure is the program-wide
 * one rather than a place in the queue, from the current release's months
 * (`cohorts`, oldest first) and IRCC's program total (`estimate`).
 *
 * IRCC counts "people ahead of you" as the applications waiting that it
 * received before or in that month, so the count can only grow with later
 * months, up to the program's "people waiting" total. When it equals that
 * total for several months in a row, with the same time left, IRCC holds
 * (almost) no applications from those months: it gives every one of them the
 * whole program's figure. Detected from IRCC's own fields, never from program
 * names: the newest PROGRAM_WIDE_MIN_MONTHS or more months must all have
 * people ahead equal to the total, and the same status and months left.
 *
 * The user's month is included when it is one of those months, or when it is
 * older than every month the server sent, every one of those is in the run,
 * and the user's month has the same figure (people ahead equal to the total).
 * `fromMonth`/`toMonth` only ever span months actually seen with the figure:
 * a month in between that is not seen could differ (IRCC has given single
 * months "need more time" inside such a stretch). Null when there is no run.
 */
export function programWideFigure(
  cohorts: CohortEstimate[],
  estimate: OfficialEstimate | null
): ProgramWideFigure | null {
  const total = estimate?.total_waiting ?? null;
  if (total === null || cohorts.length === 0) return null;
  const newestFirst = [...cohorts].sort((a, b) =>
    b.application_month.localeCompare(a.application_month)
  );
  const newest = newestFirst[0];
  const sameFigure = (c: {
    status: string | null;
    months_left: number | null;
    people_ahead: number | null;
  }) =>
    c.people_ahead === total && c.status === newest.status && c.months_left === newest.months_left;
  let run = 0;
  while (run < newestFirst.length && sameFigure(newestFirst[run])) run++;
  if (run < PROGRAM_WIDE_MIN_MONTHS) return null;

  const months = newestFirst
    .slice(0, run)
    .map((c) => c.application_month)
    .reverse();
  const fromMonth = months[0];
  const oldestSent = newestFirst[newestFirst.length - 1].application_month;
  const continuous = months.every(
    (m, i) => i === 0 || monthNumber(m) === monthNumber(months[i - 1]) + 1
  );
  // The user's own figure must be the program-wide one, and their month one
  // IRCC listed with it (or older than every listed month, all of which have it)
  const userMonth = estimate?.application_month ?? null;
  const includesUserMonth =
    userMonth !== null &&
    sameFigure({
      status: estimate?.status ?? null,
      months_left: estimate?.months_left ?? null,
      people_ahead: estimate?.people_ahead ?? null,
    }) &&
    (months.includes(userMonth) || (userMonth < oldestSent && run === newestFirst.length));
  return {
    fromMonth,
    toMonth: newest.application_month,
    months,
    continuous,
    estimateRegion: estimate?.estimate_region ?? null,
    status: newest.status,
    monthsLeft: newest.months_left,
    totalWaiting: total,
    includesUserMonth,
  };
}

/** Months since year 0, for "YYYY-MM-01" */
const monthNumber = (month: string): number =>
  Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1;

/** The application month is one IRCC listed with the program-wide figure */
export const inProgramWide = (figure: ProgramWideFigure | null, month: string): boolean =>
  figure !== null && figure.months.includes(month);

/**
 * The program-wide stretch as words for running prose, months in full: a
 * range when no month is missing ({ from, to }: "December 2025" … "November
 * 2026"; French "de décembre 2025" … "novembre 2026", with "d’" before
 * "avril", "août", "octobre"), else the listed months ({ months }).
 */
function programWideMonths(
  figure: ProgramWideFigure,
  language: Language
): { from: string; to: string } | { months: string } {
  if (figure.continuous) {
    return {
      from: withFrenchDe(formatMonthYearLong(figure.fromMonth, language), language),
      to: formatMonthYearLong(figure.toMonth, language),
    };
  }
  return {
    months: monthList(
      figure.months.map((m) => formatMonthYearLong(m, language)),
      language
    ),
  };
}

/** The user's month is one IRCC listed with the figure, not an older one */
const userMonthListed = (figure: ProgramWideFigure, userMonth: string): boolean =>
  figure.months.includes(userMonth);

/**
 * Why the user's month has the program-wide figure: IRCC publishes the same
 * estimate for every month of the stretch, the user's among them; or, for a
 * month older than all of them, the same estimate as every month it lists.
 */
function programWideExplanation(
  figure: ProgramWideFigure,
  userMonth: string,
  language: Language
): string {
  const scope = programScope(figure.estimateRegion, language);
  if (!userMonthListed(figure, userMonth)) {
    return t(
      'estimate.explanation.programWideOlder',
      { month: formatMonthYearLong(userMonth, language), scope },
      language
    );
  }
  const months = programWideMonths(figure, language);
  return 'months' in months
    ? t('estimate.explanation.programWideListed', { ...months, scope }, language)
    : t('estimate.explanation.programWide', { ...months, scope }, language);
}

/**
 * The one statement that replaces the identical months in "Time left by
 * application month": the months, IRCC's figure, and the people waiting in
 * the whole program (IRCC's people-ahead count for these months). Then
 * whether the user's month has that figure.
 */
export function programWideSentence(
  figure: ProgramWideFigure,
  userMonth: string | null,
  language: Language = getLanguage()
): string {
  const value = statusValueText(figure.status, figure.monthsLeft, language);
  const months = programWideMonths(figure, language);
  const params = {
    ...months,
    value,
    count: figure.totalWaiting,
    scope: programScope(figure.estimateRegion, language),
  };
  const sentence =
    'months' in months
      ? t('stats.byMonth.programWideListed', params, language)
      : t('stats.byMonth.programWide', params, language);
  if (!figure.includesUserMonth || !userMonth) return sentence;
  const month = formatMonthYearLong(userMonth, language);
  const yours = userMonthListed(figure, userMonth)
    ? t('stats.byMonth.programWideYours', { month }, language)
    : t('stats.byMonth.programWideOlder', { month }, language);
  return `${sentence} ${yours}`;
}

/**
 * Where the program's people are counted: "in this program", or with the
 * region when IRCC's figure is for one ("in this program for Quebec", "in
 * this program outside Quebec"). `estimateRegion` as in OfficialEstimate.
 */
export function programScope(
  estimateRegion: string | null | undefined,
  language: Language = getLanguage()
): string {
  if (estimateRegion === 'quebec') return t('scope.quebec', undefined, language);
  if (estimateRegion === 'roc') return t('scope.roc', undefined, language);
  return t('scope.program', undefined, language);
}

/**
 * IRCC's people-ahead count for the user's month is the program's whole
 * "people waiting" total. Then it is not a place in the queue, whatever the
 * status and whether or not the month is in a program-wide run
 * (programWideFigure): IRCC counts everyone waiting as ahead.
 */
export const peopleIsProgramTotal = (
  estimate: Pick<OfficialEstimate, 'people_ahead' | 'total_waiting'> | null
): boolean =>
  !!estimate &&
  estimate.people_ahead !== null &&
  estimate.total_waiting !== null &&
  estimate.people_ahead === estimate.total_waiting;

/**
 * The people figure on the Home card, with its caption: IRCC's "people ahead
 * of you" ("in the same program"), or when that count is the program's
 * total (peopleIsProgramTotal) the people waiting, captioned with where
 * ("in this program", "in this program for Quebec"). Null without a count.
 */
export function homePeopleLine(
  estimate: OfficialEstimate | null,
  language: Language = getLanguage()
): { text: string; caption: string } | null {
  if (!estimate) return null;
  if (peopleIsProgramTotal(estimate)) {
    return {
      text:
        irccText(estimate.total_waiting_text, language) ??
        tp('ircc.peopleWaiting', estimate.total_waiting ?? 0, undefined, language),
      caption: programScope(estimate.estimate_region, language),
    };
  }
  const ahead = estimate.people_ahead_text ? irccText(estimate.people_ahead_text, language) : null;
  return ahead
    ? { text: ahead, caption: t('estimateCard.inSameProgram', undefined, language) }
    : null;
}

/**
 * The people line of one row in "Time left by application month". Only the
 * user's own month, while they are still waiting, is "ahead of you" (French
 * "devant vous"; English says "people ahead" either way); other months, and
 * the user's month once the application is finalized, are people ahead of
 * those applications. When the user's month's count is the program's total
 * (peopleIsProgramTotal), it is the people waiting in the program.
 */
export function monthPeopleDetail(
  cohort: Pick<CohortEstimate, 'application_month' | 'people_ahead'>,
  context: {
    userMonth: string | null;
    finalized: boolean;
    estimate: Pick<OfficialEstimate, 'total_waiting' | 'estimate_region'>;
  },
  language: Language = getLanguage()
): string | undefined {
  const count = cohort.people_ahead;
  if (count === null) return undefined;
  if (cohort.application_month === context.userMonth) {
    if (
      peopleIsProgramTotal({ people_ahead: count, total_waiting: context.estimate.total_waiting })
    ) {
      return tp(
        'common.peopleWaitingScope',
        count,
        { scope: programScope(context.estimate.estimate_region, language) },
        language
      );
    }
    if (!context.finalized) return tp('common.peopleAhead', count, undefined, language);
  }
  return tp('common.peopleAheadOfMonth', count, undefined, language);
}

/** Days since IRCC received the application, or null if unknown. */
export function daysWaiting(receivedDate: string | null | undefined): number | null {
  if (!receivedDate) return null;
  const days = daysSince(receivedDate);
  return days !== null && days >= 0 ? days : null;
}

/** Value text for one IRCC application-month estimate, e.g. "about 4 months left" */
export function statusValueText(
  status: OfficialEstimateStatus | null,
  monthsLeft: number | null,
  language: Language = getLanguage()
): string {
  if (status === 'estimate' && monthsLeft !== null) {
    return monthsLeft < 1
      ? t('estimate.value.lessThanOne', undefined, language)
      : tp('estimate.value.about', Math.round(monthsLeft), undefined, language);
  }
  if (status === 'need_more_time') return t('estimate.value.noEstimate', undefined, language);
  if (status === 'over_10y') return t('estimate.value.over10y', undefined, language);
  if (status === 'no_data') return t('estimate.value.noData', undefined, language);
  return t('estimate.value.notPublished', undefined, language);
}

/** A server timestamp (ISO 8601) as the local calendar day, YYYY-MM-DD; null if invalid. */
function timestampToLocalDay(value: string | null | undefined): string | null {
  if (!value) return null;
  // A full timestamp with time and zone, so Date parsing is exact (not a date-only string)
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? formatDateOnly(new Date(ms)) : null;
}

/** Days without a successful check after which the data is called out as possibly out of date */
export const STALE_AFTER_DAYS = 3;

export interface Freshness {
  /** e.g. "checked for updates today", "not checked since Dec 8, 2026" */
  text: string;
  /**
   * True when the server has not managed to check IRCC's file for over
   * STALE_AFTER_DAYS days, or when the figure comes from an archived copy that
   * no check of IRCC's live file has confirmed yet
   */
  stale: boolean;
}

/** Shown for an archived copy that no live check has confirmed */
export const unverifiedArchiveText = (language: Language = getLanguage()): string =>
  t('freshness.unverifiedArchive', undefined, language);

/**
 * When the server last confirmed it has IRCC's current file. IRCC changes the
 * file about once a month, so an old "updated" date is normal; an old
 * "checked" date is not. A figure from an archived copy (origin 'archive')
 * with no check at all has never been confirmed against IRCC's live file
 * (e.g. right after a fresh deploy): it is reported as not verified and
 * stale. Null when the server does not report a check for a live figure
 * (older servers).
 */
export function describeFreshness(
  checkedAt: string | null | undefined,
  today: string = todayDateOnly(),
  origin?: OfficialDataOrigin | null,
  language: Language = getLanguage()
): Freshness | null {
  const day = timestampToLocalDay(checkedAt);
  if (!day) {
    return origin === 'archive' ? { text: unverifiedArchiveText(language), stale: true } : null;
  }
  const days = daysBetween(day, today);
  if (days === null) return null;
  if (days <= 0) return { text: t('freshness.today', undefined, language), stale: false };
  if (days === 1) return { text: t('freshness.yesterday', undefined, language), stale: false };
  if (days <= STALE_AFTER_DAYS)
    return { text: tp('freshness.daysAgo', days, undefined, language), stale: false };
  return {
    text: t('freshness.notSince', { date: formatDisplayDate(day, language) }, language),
    stale: true,
  };
}

/** "IRCC data updated Dec 7, 2026, checked for updates today" */
export function dataAsOfLine(
  estimate: OfficialEstimate,
  today?: string,
  language: Language = getLanguage()
): string | null {
  const updated = formatDisplayDate(estimate.source_last_updated, language);
  const freshness = describeFreshness(estimate.checked_at, today, estimate.origin, language);
  if (!updated) {
    return freshness ? t('estimate.freshnessOnly', { freshness: freshness.text }, language) : null;
  }
  return freshness
    ? t('estimate.asOfWithFreshness', { date: updated, freshness: freshness.text }, language)
    : t('estimate.asOf', { date: updated }, language);
}

export interface HistorySummary {
  /** your_month: the user's application month; applying_today: the program-level figure */
  mode: 'your_month' | 'applying_today';
  /** Short explanation shown above the rows */
  description: string;
  /** One-sentence reading of the first and last update, or what to expect with one update */
  sentence: string;
  /** Rows for BarList, newest update first */
  items: BarListItem[];
  /** Screen-reader description of the chart */
  accessibilityLabel: string;
}

const pointLabel = (point: OfficialHistoryPoint, language: Language): string =>
  formatDisplayDate(point.source_last_updated, language) ??
  formatDisplayDate(timestampToLocalDay(point.fetched_at), language) ??
  t('history.unknownDate', undefined, language);

/**
 * How IRCC's published estimate moved across its updates. Uses the user's
 * application month when IRCC published something for it at any update,
 * otherwise the "applying today" figure. Wording stays with what IRCC
 * published: no projection, no judgement of whether it is "on track".
 * Null when there is nothing to show.
 */
export function summariseHistory(
  history: OfficialHistoryPoint[],
  applicationMonth: string | null,
  language: Language = getLanguage()
): HistorySummary | null {
  if (history.length === 0) return null;

  const month = formatMonthYear(applicationMonth, language);
  const mode: HistorySummary['mode'] | null =
    month && history.some((p) => p.status !== null)
      ? 'your_month'
      : history.some((p) => p.current_months !== null || p.current_text)
        ? 'applying_today'
        : null;
  if (!mode) return null;

  const newestFirst = [...history].reverse();
  const first = history[0];
  const last = history[history.length - 1];
  const label = (p: OfficialHistoryPoint) => pointLabel(p, language);

  if (mode === 'your_month') {
    const items: BarListItem[] = newestFirst.map((p) => {
      const detail = [
        p.people_ahead !== null
          ? tp('common.peopleAhead', p.people_ahead, undefined, language)
          : null,
        p.current_text
          ? t(
              'history.applyingToday',
              {
                // Mid-sentence after the colon: "… : environ 6 mois" in French
                value: valueAfterLabel(
                  currentText(p.current_text, p.current_months, language),
                  p.current_text,
                  language
                ),
              },
              language
            )
          : null,
      ]
        .filter(Boolean)
        .join(' · ');
      return {
        key: String(p.snapshot_id),
        label: label(p),
        value: p.status === 'estimate' ? p.months_left : null,
        valueText: statusValueText(p.status, p.months_left, language),
        detail: detail || undefined,
      };
    });

    let sentence: string;
    if (history.length === 1) {
      sentence = onlyOneUpdate(first, language);
    } else {
      const fromValue = statusValueText(first.status, first.months_left, language);
      const toValue = statusValueText(last.status, last.months_left, language);
      sentence =
        fromValue === toValue
          ? t(
              'history.month.stayed',
              { from: label(first), to: label(last), month, value: toValue },
              language
            )
          : t(
              'history.month.changed',
              { from: label(first), to: label(last), month, fromValue, toValue },
              language
            );
    }

    return {
      mode,
      description: t('history.month.description', { month }, language),
      sentence,
      items,
      accessibilityLabel: t('history.month.a11y', { month }, language),
    };
  }

  const todayText = (p: OfficialHistoryPoint): string =>
    p.current_text
      ? currentText(p.current_text, p.current_months, language)
      : p.current_months !== null
        ? formatMonths(p.current_months, language)
        : t('estimate.value.notPublished', undefined, language);
  const items: BarListItem[] = newestFirst.map((p) => ({
    key: String(p.snapshot_id),
    label: label(p),
    value: p.current_months,
    valueText: todayText(p),
  }));

  let sentence: string;
  if (history.length === 1) {
    sentence = onlyOneUpdate(first, language);
  } else {
    // Mid-sentence, so "About 6 months" reads "about 6 months"
    const fromValue = lowerFirst(todayText(first));
    const toValue = lowerFirst(todayText(last));
    // IRCC's wording varies between updates ("6 months", "About 6 months"):
    // compare the numbers when both are known
    const unchanged =
      first.current_months !== null && last.current_months !== null
        ? first.current_months === last.current_months
        : fromValue === toValue;
    sentence = unchanged
      ? t('history.today.stayed', { from: label(first), to: label(last), value: toValue }, language)
      : t(
          'history.today.changed',
          { from: label(first), to: label(last), fromValue, toValue },
          language
        );
  }

  return {
    mode,
    description: t('history.today.description', undefined, language),
    sentence,
    items,
    accessibilityLabel: t('history.today.a11y', undefined, language),
  };
}

const onlyOneUpdate = (point: OfficialHistoryPoint, language: Language): string =>
  t('history.onlyOne', { date: pointLabel(point, language) }, language);

/** The server's step key for IRCC's PR card time for a new permanent resident */
export const PR_CARD_STEP = 'ecopr_to_pr_card';

/** Label used wherever IRCC's PR card figure is shown */
export const prCardOfficialLabel = (language: Language = getLanguage()): string =>
  t('prCard.officialLabel', undefined, language);

/** IRCC's figure for a step, or null when the server did not send one. */
export function findOfficialStep(
  steps: OfficialStepTime[] | null | undefined,
  step: string = PR_CARD_STEP
): OfficialStepTime | null {
  return steps?.find((s) => s.step === step) ?? null;
}

/** IRCC's text for a step with no number ("Not enough data"), in the app's language. */
export const stepRawText = (raw: string, language: Language = getLanguage()): string =>
  irccText(raw, language) ?? raw;

/**
 * One sentence stating IRCC's PR card figure, for places that mention it in
 * passing. Reads correctly when IRCC gives no number ("Not enough data").
 */
export function officialStepSentence(
  step: OfficialStepTime,
  language: Language = getLanguage()
): string {
  const date = formatDisplayDate(step.source_last_updated, language);
  if (step.days !== null) {
    const days = daysText(step.days, language);
    return date
      ? t('prCard.sentence.daysUpdated', { days, date }, language)
      : t('prCard.sentence.days', { days }, language);
  }
  const text = stepRawText(step.raw_text, language);
  return date
    ? t('prCard.sentence.noNumberUpdated', { text, date }, language)
    : t('prCard.sentence.noNumber', { text }, language);
}

export interface OfficialStepSummary {
  /** e.g. "IRCC's published processing time for new PR cards" */
  label: string;
  /** e.g. "37 days", or IRCC's text when it gives no number ("Not enough data") */
  valueText: string;
  /** e.g. "Updated by IRCC Dec 9, 2026, checked for updates today" */
  updatedLine: string | null;
  /** True when the server has not managed to check IRCC's file for a while */
  stale: boolean;
  /**
   * Why the user's days since eCOPR and IRCC's figure may not line up. Null
   * without both numbers. (The card already shows both numbers, so no
   * sentence repeats them.)
   */
  caveat: string | null;
}

/**
 * Plain-language view of IRCC's PR card figure. It states the numbers side by
 * side and never says whether the user is early, on track or late: IRCC does
 * not say from which day it counts this time for a first card, so the two
 * numbers may not start on the same day.
 */
export function summariseOfficialStep(
  step: OfficialStepTime,
  daysSinceEcopr: number | null,
  today?: string,
  language: Language = getLanguage()
): OfficialStepSummary {
  const valueText =
    step.days !== null ? daysText(step.days, language) : stepRawText(step.raw_text, language);
  const updated = formatDisplayDate(step.source_last_updated, language);
  const freshness = describeFreshness(step.checked_at, today, step.origin, language);
  const updatedLine = updated
    ? freshness
      ? t('prCard.updatedLineWithFreshness', { date: updated, freshness: freshness.text }, language)
      : t('prCard.updatedLine', { date: updated }, language)
    : freshness
      ? t('prCard.freshnessOnly', { freshness: freshness.text }, language)
      : null;

  const official = step.days;
  const canCompare = official !== null && daysSinceEcopr !== null && daysSinceEcopr >= 0;
  return {
    label: prCardOfficialLabel(language),
    valueText,
    updatedLine,
    stale: freshness?.stale ?? false,
    caveat: canCompare ? t('prCard.caveat', undefined, language) : null,
  };
}
