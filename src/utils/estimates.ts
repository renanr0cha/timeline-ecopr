import type { BarListItem } from '../components/charts/bar-list';
import {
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
  todayDateOnly,
} from './dates';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** "about 4 months", "less than a month" */
export function formatMonths(months: number): string {
  if (months < 1) return 'less than a month';
  return `about ${plural(Math.round(months), 'month')}`;
}

export interface EstimateSummary {
  /** Main line, e.g. "About 4 months left" */
  headline: string;
  /** Supporting sentence explaining what the number is */
  explanation: string;
  /** e.g. "IRCC data updated Nov 17, 2026" */
  asOf: string | null;
  /** True when `explanation` already ends with ADD_RECEIVED_DATE_HINT */
  asksForReceivedDate: boolean;
}

/** Asks a user with no received date to add it */
export const ADD_RECEIVED_DATE_HINT =
  'Add the date IRCC received your application to see the estimate for your month.';

/**
 * Turn IRCC's estimate into plain language. The wording stays close to
 * IRCC's own: this is their estimate of time to a final decision, not a
 * prediction of any single step, and not a guarantee.
 */
export function summariseEstimate(estimate: OfficialEstimate): EstimateSummary {
  const month = formatMonthYear(estimate.application_month);
  const forCohort = month ? `applications received in ${month}` : 'your application';
  const updated = formatDisplayDate(estimate.source_last_updated);
  const asOf = updated ? `IRCC data updated ${updated}` : null;

  switch (estimate.status) {
    case 'estimate':
      if (estimate.months_left !== null) {
        const text = formatMonths(estimate.months_left);
        return {
          headline: `${text.charAt(0).toUpperCase()}${text.slice(1)} left`,
          explanation: `IRCC's estimate of the time left to a final decision for ${forCohort}.`,
          asOf,
          asksForReceivedDate: false,
        };
      }
      break;
    case 'need_more_time':
      return {
        headline: 'Past the usual processing time',
        explanation: `IRCC says it needs more time for ${forCohort} and gives no estimate. This is common for older applications and does not mean a problem with yours.`,
        asOf,
        asksForReceivedDate: false,
      };
    case 'over_10y':
      return {
        headline: 'More than 10 years',
        explanation: `IRCC's current estimate for ${forCohort}.`,
        asOf,
        asksForReceivedDate: false,
      };
  }

  if (estimate.current_text) {
    const asksForReceivedDate = !estimate.application_month;
    return {
      headline: estimate.current_text,
      explanation: asksForReceivedDate
        ? `IRCC's estimate for someone applying today. ${ADD_RECEIVED_DATE_HINT}`
        : "IRCC's estimate for someone applying today. No estimate is published for your application month.",
      asOf,
      asksForReceivedDate,
    };
  }

  return {
    headline: 'No official estimate',
    explanation: 'IRCC does not publish a processing-time estimate for this program.',
    asOf,
    asksForReceivedDate: false,
  };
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
  monthsLeft: number | null
): string {
  if (status === 'estimate' && monthsLeft !== null) return `${formatMonths(monthsLeft)} left`;
  if (status === 'need_more_time') return 'no estimate';
  if (status === 'over_10y') return 'over 10 years';
  if (status === 'no_data') return 'no data';
  return 'not published';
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
export const UNVERIFIED_ARCHIVE_TEXT =
  "from an archived copy, not yet checked against IRCC's current file";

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
  origin?: OfficialDataOrigin | null
): Freshness | null {
  const day = timestampToLocalDay(checkedAt);
  if (!day) {
    return origin === 'archive' ? { text: UNVERIFIED_ARCHIVE_TEXT, stale: true } : null;
  }
  const days = daysBetween(day, today);
  if (days === null) return null;
  if (days <= 0) return { text: 'checked for updates today', stale: false };
  if (days === 1) return { text: 'checked for updates yesterday', stale: false };
  if (days <= STALE_AFTER_DAYS)
    return { text: `checked for updates ${days} days ago`, stale: false };
  return { text: `not checked for updates since ${formatDisplayDate(day)}`, stale: true };
}

/** "IRCC data updated Dec 7, 2026, checked for updates today" */
export function dataAsOfLine(estimate: OfficialEstimate, today?: string): string | null {
  const { asOf } = summariseEstimate(estimate);
  const freshness = describeFreshness(estimate.checked_at, today, estimate.origin);
  if (!asOf) return freshness ? `IRCC data ${freshness.text}` : null;
  return freshness ? `${asOf}, ${freshness.text}` : asOf;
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

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

const pointLabel = (point: OfficialHistoryPoint): string =>
  formatDisplayDate(point.source_last_updated) ??
  formatDisplayDate(timestampToLocalDay(point.fetched_at)) ??
  'Unknown date';

/**
 * How IRCC's published estimate moved across its updates. Uses the user's
 * application month when IRCC published something for it at any update,
 * otherwise the "applying today" figure. Wording stays with what IRCC
 * published: no projection, no judgement of whether it is "on track".
 * Null when there is nothing to show.
 */
export function summariseHistory(
  history: OfficialHistoryPoint[],
  applicationMonth: string | null
): HistorySummary | null {
  if (history.length === 0) return null;

  const month = formatMonthYear(applicationMonth);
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

  if (mode === 'your_month') {
    const items: BarListItem[] = newestFirst.map((p) => {
      const detail = [
        p.people_ahead !== null
          ? `About ${p.people_ahead.toLocaleString('en-CA')} people ahead`
          : null,
        p.current_text ? `Applying today: ${p.current_text}` : null,
      ]
        .filter(Boolean)
        .join(' · ');
      return {
        key: String(p.snapshot_id),
        label: pointLabel(p),
        value: p.status === 'estimate' ? p.months_left : null,
        valueText: statusValueText(p.status, p.months_left),
        detail: detail || undefined,
      };
    });

    let sentence: string;
    if (history.length === 1) {
      sentence = onlyOneUpdate(first);
    } else {
      const from = statusValueText(first.status, first.months_left);
      const to = statusValueText(last.status, last.months_left);
      sentence =
        from === to
          ? `From ${pointLabel(first)} to ${pointLabel(last)}, IRCC's estimate for applications received in ${month} stayed at ${to}.`
          : `From ${pointLabel(first)} to ${pointLabel(last)}, IRCC's estimate for applications received in ${month} went from ${from} to ${to}.`;
    }

    return {
      mode,
      description: `IRCC's estimate of time left for applications received in ${month}, as published at each update. Newest first.`,
      sentence,
      items,
      accessibilityLabel: `IRCC's estimate of time left for applications received in ${month}, at each IRCC update, newest first`,
    };
  }

  const todayText = (p: OfficialHistoryPoint): string =>
    p.current_text ??
    (p.current_months !== null ? formatMonths(p.current_months) : 'not published');
  const items: BarListItem[] = newestFirst.map((p) => ({
    key: String(p.snapshot_id),
    label: pointLabel(p),
    value: p.current_months,
    valueText: todayText(p),
  }));

  let sentence: string;
  if (history.length === 1) {
    sentence = onlyOneUpdate(first);
  } else {
    // Mid-sentence, so "About 6 months" reads "about 6 months"
    const from = lowerFirst(todayText(first));
    const to = lowerFirst(todayText(last));
    // IRCC's wording varies between updates ("6 months", "About 6 months"):
    // compare the numbers when both are known
    const unchanged =
      first.current_months !== null && last.current_months !== null
        ? first.current_months === last.current_months
        : from === to;
    sentence = unchanged
      ? `From ${pointLabel(first)} to ${pointLabel(last)}, IRCC's estimate for someone applying today stayed at ${to}.`
      : `From ${pointLabel(first)} to ${pointLabel(last)}, IRCC's estimate for someone applying today went from ${from} to ${to}.`;
  }

  return {
    mode,
    description:
      "IRCC's processing-time estimate for someone applying today, as published at each update. Newest first.",
    sentence,
    items,
    accessibilityLabel:
      "IRCC's processing-time estimate for someone applying today, at each IRCC update, newest first",
  };
}

const onlyOneUpdate = (point: OfficialHistoryPoint): string =>
  `Only one IRCC update (${pointLabel(point)}) has been recorded so far. IRCC updates these estimates about once a month; changes will show here after the next update.`;

/** The server's step key for IRCC's PR card time for a new permanent resident */
export const PR_CARD_STEP = 'ecopr_to_pr_card';

/** Label used wherever IRCC's PR card figure is shown */
export const PR_CARD_OFFICIAL_LABEL = "IRCC's published processing time for new PR cards";

/** IRCC's figure for a step, or null when the server did not send one. */
export function findOfficialStep(
  steps: OfficialStepTime[] | null | undefined,
  step: string = PR_CARD_STEP
): OfficialStepTime | null {
  return steps?.find((s) => s.step === step) ?? null;
}

/**
 * One sentence stating IRCC's PR card figure, for places that mention it in
 * passing. Reads correctly when IRCC gives no number ("Not enough data").
 */
export function officialStepSentence(step: OfficialStepTime): string {
  const updated = formatDisplayDate(step.source_last_updated);
  const when = updated ? ` (updated by IRCC ${updated})` : '';
  if (step.days !== null) {
    return `${PR_CARD_OFFICIAL_LABEL} is ${plural(step.days, 'day')}${when}.`;
  }
  return `IRCC does not publish a number for new PR cards at the moment; it shows "${step.raw_text}"${when}.`;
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
   * The user's days since eCOPR next to IRCC's figure, stated as numbers only.
   * Null without both numbers.
   */
  comparison: string | null;
  /** Why the two numbers may not line up; shown with the comparison */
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
  today?: string
): OfficialStepSummary {
  const valueText = step.days !== null ? plural(step.days, 'day') : step.raw_text;
  const updated = formatDisplayDate(step.source_last_updated);
  const freshness = describeFreshness(step.checked_at, today, step.origin);
  const updatedLine = updated
    ? `Updated by IRCC ${updated}${freshness ? `, ${freshness.text}` : ''}`
    : freshness
      ? `IRCC figure ${freshness.text}`
      : null;

  const official = step.days;
  const canCompare = official !== null && daysSinceEcopr !== null && daysSinceEcopr >= 0;
  return {
    label: PR_CARD_OFFICIAL_LABEL,
    valueText,
    updatedLine,
    stale: freshness?.stale ?? false,
    comparison: canCompare
      ? `It has been ${plural(daysSinceEcopr, 'day')} since your eCOPR. IRCC currently publishes ${plural(official, 'day')} for a new PR card.`
      : null,
    caveat: canCompare
      ? 'IRCC does not say which day it counts from, so the two numbers may not start on the same day.'
      : null,
  };
}
