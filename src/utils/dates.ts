/**
 * Date-only helpers.
 *
 * Milestones are calendar dates with no time and no timezone. They are stored
 * and passed around as `YYYY-MM-DD` strings. Never run them through
 * `new Date(string)`: that parses as UTC and shows the previous day anywhere
 * west of Greenwich, which is all of Canada.
 *
 * Display formats follow the app's language (src/i18n): pass `language` to
 * choose one explicitly, otherwise the current one is used.
 */
import { getLanguage, Language } from '../i18n/core';
import { formatDay, formatMonth, monthName } from '../i18n/format';

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})/;

/**
 * Normalise a stored value (`YYYY-MM-DD` or a legacy ISO timestamp) to `YYYY-MM-DD`.
 * Returns null when the value is not a valid calendar date.
 */
export function toDateOnly(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = DATE_ONLY.exec(value);
  if (!match) return null;
  return parseDateOnly(match[0].slice(0, 10)) ? match[0].slice(0, 10) : null;
}

/**
 * Parse `YYYY-MM-DD` (or a legacy ISO timestamp) as local midnight on that calendar day.
 * Returns null for malformed or impossible dates such as 2024-02-31.
 */
export function parseDateOnly(value: string | null | undefined): Date | null {
  if (!value) return null;
  const match = DATE_ONLY.exec(value);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);

  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null;
  }
  return date;
}

/** Format a Date's local calendar day as `YYYY-MM-DD`. */
export function formatDateOnly(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Today's local calendar day as `YYYY-MM-DD`. */
export function todayDateOnly(): string {
  return formatDateOnly(new Date());
}

/** Whole calendar days from `from` to `to` (both `YYYY-MM-DD`). Null if either is invalid. */
export function daysBetween(from: string, to: string): number | null {
  const start = parseDateOnly(from);
  const end = parseDateOnly(to);
  if (!start || !end) return null;
  // UTC of the same calendar days, so daylight-saving changes cannot shift the count
  const startUtc = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate());
  const endUtc = Date.UTC(end.getFullYear(), end.getMonth(), end.getDate());
  return Math.round((endUtc - startUtc) / 86_400_000);
}

/** Whole calendar days from the given date until today. Null if invalid. */
export function daysSince(value: string): number | null {
  return daysBetween(value, todayDateOnly());
}

/** Display format, e.g. "Nov 7, 2024" or "7 nov. 2024" ("1er" for the first). Null if invalid. */
export function formatDisplayDate(
  value: string | null | undefined,
  language: Language = getLanguage()
): string | null {
  const date = parseDateOnly(value);
  if (!date) return null;
  return formatDay(date.getFullYear(), date.getMonth() + 1, date.getDate(), language);
}

/** Year and month (1 to 12) of `YYYY-MM-DD` or `YYYY-MM`, read from the string; null if invalid. */
function yearMonth(value: string | null | undefined): { year: string; month: number } | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})/.exec(value);
  if (!match) return null;
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  return { year: match[1], month };
}

/** Month in words, e.g. "November 2024" or "novembre 2024", from `YYYY-MM-DD` or `YYYY-MM`. Empty if invalid. */
export function formatMonthYearLong(
  value: string | null | undefined,
  language: Language = getLanguage()
): string {
  const ym = yearMonth(value);
  return ym ? formatMonth(ym.year, ym.month, language, 'long') : '';
}

/** Display format for a month, e.g. "Nov 2024" or "nov. 2024", from `YYYY-MM-DD` or `YYYY-MM`. */
export function formatMonthYear(
  value: string | null | undefined,
  language: Language = getLanguage()
): string {
  const ym = yearMonth(value);
  return ym ? formatMonth(ym.year, ym.month, language, 'short') : '';
}

/** A short chart label for a month: "Dec '26" in English, "déc. ’26" in French. */
export function formatMonthYearCompact(
  value: string | null | undefined,
  language: Language = getLanguage()
): string {
  const ym = yearMonth(value);
  if (!ym) return '';
  return language === 'fr'
    ? // "mai ’26": with the apostrophe, never read as a day ("mai 26")
      `${monthName(ym.month, language, 'short')}\u00a0’${ym.year.slice(-2)}`
    : `${formatMonth(ym.year, ym.month, language, 'short').slice(0, 3)} '${ym.year.slice(-2)}`;
}

/**
 * A range of months in the same or different years: "Jul–Sep 2026",
 * "juill.–sept. 2026", or "Nov 2026–Jan 2027". Built from the string parts.
 */
export function formatMonthRange(
  fromMonth: string | null | undefined,
  toMonth: string | null | undefined,
  language: Language = getLanguage()
): string {
  const from = yearMonth(fromMonth);
  const to = yearMonth(toMonth);
  if (!from || !to) {
    return `${formatMonthYear(fromMonth, language)}–${formatMonthYear(toMonth, language)}`;
  }
  if (from.year === to.year) {
    return `${monthName(from.month, language, 'short')}–${formatMonth(to.year, to.month, language, 'short')}`;
  }
  return `${formatMonthYear(fromMonth, language)}–${formatMonthYear(toMonth, language)}`;
}
