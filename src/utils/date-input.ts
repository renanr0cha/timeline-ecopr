/**
 * Typing helpers for a `YYYY-MM-DD` text field.
 *
 * These only shape what is typed. Whether the result is a real calendar date
 * is still decided by the validation in `dates.ts` (`parseDateOnly`).
 */

/** Length of a complete `YYYY-MM-DD` value */
export const DATE_INPUT_LENGTH = 10;

const MAX_DIGITS = 8;

function digitsOf(text: string): string {
  return text.replace(/[^0-9]/g, '');
}

function formatDigits(digits: string, trailingSeparator = false): string {
  const d = digits.slice(0, MAX_DIGITS);
  if (d.length < 4) return d;
  if (d.length === 4) return trailingSeparator ? `${d}-` : d;
  if (d.length < 6) return `${d.slice(0, 4)}-${d.slice(4)}`;
  if (d.length === 6) return `${d.slice(0, 4)}-${d.slice(4)}${trailingSeparator ? '-' : ''}`;
  return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`;
}

/**
 * Shape any text as a (partial) `YYYY-MM-DD`: keep the digits only, at most 8,
 * and put a dash after the year and after the month once a digit follows it.
 * Pasting "2026-04-15", "20260415" or "2026/04/15" all give "2026-04-15".
 *
 * A separator (- / . or space) typed right after a complete year or month is
 * kept as a dash ("2026-", "2026-04-"). That way deleting from the end of the
 * field never needs a correction: each backspace leaves exactly what the
 * formatter would produce, so fast repeated deletes cannot race a rewrite of
 * the text.
 *
 * Idempotent: formatDateInput(formatDateInput(x)) === formatDateInput(x).
 */
export function formatDateInput(text: string): string {
  return formatDigits(digitsOf(text), /[-/. ]$/.test(text));
}

/**
 * The new field value after an edit turned `previous` into `next` (the raw
 * text the text field reports).
 *
 * Backspace right after a dash only removes the dash, which the formatter would
 * put straight back, so the key would seem to do nothing. In that case the
 * digit before the dash is removed instead.
 */
export function applyDateInputEdit(previous: string, next: string): string {
  const formatted = formatDateInput(next);
  if (next.length < previous.length && formatted === formatDateInput(previous)) {
    // Only a dash the formatter puts back was removed: find where the deletion starts
    const previousDigits = digitsOf(previous);
    let start = 0;
    while (start < next.length && next[start] === previous[start]) start++;
    const digitsBefore = digitsOf(previous.slice(0, start)).length;
    if (digitsBefore > 0) {
      return formatDigits(
        previousDigits.slice(0, digitsBefore - 1) + previousDigits.slice(digitsBefore)
      );
    }
  }
  return formatted;
}
