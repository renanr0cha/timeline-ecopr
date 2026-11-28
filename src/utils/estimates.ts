import { OfficialEstimate } from '../types';
import { daysSince, formatDisplayDate, formatMonthYear } from './dates';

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
}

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
        };
      }
      break;
    case 'need_more_time':
      return {
        headline: 'Past the usual processing time',
        explanation: `IRCC says it needs more time for ${forCohort} and gives no estimate. This is common for older applications and does not mean a problem with yours.`,
        asOf,
      };
    case 'over_10y':
      return {
        headline: 'More than 10 years',
        explanation: `IRCC's current estimate for ${forCohort}.`,
        asOf,
      };
  }

  if (estimate.current_text) {
    return {
      headline: estimate.current_text,
      explanation: estimate.application_month
        ? "IRCC's estimate for someone applying today. No estimate is published for your application month."
        : "IRCC's estimate for someone applying today. Add the date IRCC received your application to see the estimate for your month.",
      asOf,
    };
  }

  return {
    headline: 'No official estimate',
    explanation: 'IRCC does not publish a processing-time estimate for this program.',
    asOf,
  };
}

/** Days since IRCC received the application, or null if unknown. */
export function daysWaiting(receivedDate: string | null | undefined): number | null {
  if (!receivedDate) return null;
  const days = daysSince(receivedDate);
  return days !== null && days >= 0 ? days : null;
}
