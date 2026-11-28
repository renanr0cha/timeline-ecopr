import {
  daysBetween,
  formatDateOnly,
  formatDisplayDate,
  formatMonthYear,
  parseDateOnly,
  toDateOnly,
} from '../../src/utils/dates';

describe('date-only helpers', () => {
  it('parses a stored date as the same local calendar day', () => {
    const date = parseDateOnly('2024-01-15')!;
    expect(date.getFullYear()).toBe(2024);
    expect(date.getMonth()).toBe(0);
    expect(date.getDate()).toBe(15);
  });

  it('round-trips without shifting the day, whatever the timezone', () => {
    // The original bug: new Date('2024-01-15') is UTC midnight, which is
    // Jan 14 in every Canadian timezone.
    expect(formatDateOnly(parseDateOnly('2024-01-15')!)).toBe('2024-01-15');
  });

  it('reads the calendar day out of a legacy ISO timestamp', () => {
    expect(toDateOnly('2024-01-15T00:00:00+00:00')).toBe('2024-01-15');
    expect(formatDisplayDate('2024-01-15T00:00:00+00:00')).toBe('Jan 15, 2024');
  });

  it('rejects malformed and impossible dates', () => {
    expect(parseDateOnly('2024-02-31')).toBeNull();
    expect(parseDateOnly('15/01/2024')).toBeNull();
    expect(parseDateOnly('')).toBeNull();
    expect(toDateOnly(undefined)).toBeNull();
    expect(formatDisplayDate('not a date')).toBeNull();
  });

  it('counts calendar days, including across daylight-saving changes', () => {
    expect(daysBetween('2026-03-07', '2026-03-09')).toBe(2); // spring forward in Canada
    expect(daysBetween('2026-10-31', '2026-11-02')).toBe(2); // fall back
    expect(daysBetween('2024-01-15', '2024-01-15')).toBe(0);
    expect(daysBetween('2024-01-15', '2024-01-14')).toBe(-1);
    expect(daysBetween('2023-12-31', '2024-12-31')).toBe(366); // leap year
    expect(daysBetween('bad', '2024-01-01')).toBeNull();
  });

  it('formats months from the string parts, not through Date', () => {
    expect(formatMonthYear('2025-01-01')).toBe('Jan 2025');
    expect(formatMonthYear('2025-12')).toBe('Dec 2025');
    expect(formatMonthYear('2025-13-01')).toBe('');
    expect(formatMonthYear(null)).toBe('');
  });
});
