/**
 * Pure parser for IRCC's "future processing times" JSON
 * (https://www.canada.ca/content/dam/ircc/documents/json/flpt-en.json).
 *
 * No Deno or Node APIs are used here so the module can be unit tested anywhere.
 *
 * Observed structure (November 2026):
 *   {
 *     "default-update": { "flpt_lastupdated": "November 17, 2026", "flpt_interval": "monthly" },
 *     "total-people":  { "cec": "About 48,200 people waiting", "spousal-canada-roc": "...", ... },
 *     "current-flpt":  { "cec": "6 months", "fsw": "About 9 months", "self-employed": "More than 10 years", ... },
 *     "people-ahead":  { "cec-2026/10": "About 48,200 people ahead of you", "cec-2016/01": "Less than 100 people ahead of you", ... },
 *     "wait-times":    { "cec-2026/10": "4 months left", "cec-2025/05": "We need more time to process your application", ... }
 *   }
 *
 * Program keys have an optional "-roc" / "-quebec" suffix (e.g. "spousal-canada-roc",
 * "pgp-quebec"). Keys without a suffix (e.g. "cec", "qsw", "citizen-grants") are stored
 * with region "all". Cohort keys are "<program key>-YYYY/MM".
 *
 * The parser never throws: anything it cannot understand is kept as text with a
 * null number (programs) or status "no_data" (cohorts), and a warning is recorded.
 */

export type Region = 'roc' | 'quebec' | 'all';

export type CohortStatus = 'estimate' | 'over_10y' | 'need_more_time' | 'no_data';

export interface ProgramEstimateRow {
  program_key: string;
  region: Region;
  /** Current processing time in months, null when IRCC gives no number (e.g. "More than 10 years"). */
  current_months: number | null;
  current_text: string | null;
  /** Total people waiting, null when IRCC gives no exact figure (e.g. "Less than 100"). */
  total_waiting: number | null;
  total_waiting_text: string | null;
}

export interface CohortEstimateRow {
  program_key: string;
  region: Region;
  /** First day of the application month, ISO "YYYY-MM-01". */
  application_month: string;
  months_left: number | null;
  status: CohortStatus;
  people_ahead: number | null;
  people_ahead_text: string | null;
  /** The original "wait-times" string, preserved verbatim. */
  raw_text: string | null;
}

export interface ParsedFlpt {
  /** ISO date "YYYY-MM-DD" parsed from default-update.flpt_lastupdated, or null. */
  source_last_updated: string | null;
  update_interval: string | null;
  programs: ProgramEstimateRow[];
  cohorts: CohortEstimateRow[];
  warnings: string[];
}

const MONTHS: Record<string, number> = {
  january: 1,
  february: 2,
  march: 3,
  april: 4,
  may: 5,
  june: 6,
  july: 7,
  august: 8,
  september: 9,
  october: 10,
  november: 11,
  december: 12,
};

const COHORT_KEY = /^(.+)-(\d{4})\/(\d{1,2})$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asText(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.replace(/\s+/g, ' ').trim();
    return trimmed === '' ? null : trimmed;
  }
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

function toNumber(digits: string): number | null {
  const n = Number(digits.replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/** "spousal-canada-roc" -> { program_key: "spousal-canada", region: "roc" }; "cec" -> region "all". */
export function splitProgramKey(key: string): { program_key: string; region: Region } {
  const m = /^(.+)-(roc|quebec)$/.exec(key);
  if (m) return { program_key: m[1], region: m[2] as Region };
  return { program_key: key, region: 'all' };
}

/** "November 17, 2026" -> "2026-11-17"; null if not recognised or not a real date. */
export function parseLastUpdated(value: unknown): string | null {
  const text = asText(value);
  if (!text) return null;
  const m = /^([A-Za-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})$/.exec(text);
  if (m) {
    const month = MONTHS[m[1].toLowerCase()];
    const day = Number(m[2]);
    const year = Number(m[3]);
    if (month && isRealDate(year, month, day)) return `${year}-${pad2(month)}-${pad2(day)}`;
    return null;
  }
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  if (iso && isRealDate(Number(iso[1]), Number(iso[2]), Number(iso[3]))) {
    return `${iso[1]}-${iso[2]}-${iso[3]}`;
  }
  return null;
}

function isRealDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1) return false;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day <= daysInMonth;
}

/** Convert "<n> <unit>" to months. Returns null for unknown units. */
function durationToMonths(amount: number, unit: string): number | null {
  const u = unit.toLowerCase();
  if (u.startsWith('month')) return amount;
  if (u.startsWith('year')) return amount * 12;
  if (u.startsWith('week')) return round1((amount * 12) / 52);
  if (u.startsWith('day')) return round1((amount * 12) / 365);
  return null;
}

/**
 * Program-level processing time, e.g. "About 9 months", "6 months", "About 2 years",
 * "35 days". "More than 10 years" and anything unknown -> null (text is kept by caller).
 */
export function parseCurrentMonths(text: string | null): number | null {
  if (!text) return null;
  const m = /^(?:about\s+)?([\d,.]+)\s+(months?|years?|weeks?|days?)$/i.exec(text);
  if (!m) return null;
  const amount = toNumber(m[1]);
  if (amount === null) return null;
  return durationToMonths(amount, m[2]);
}

/** "About 48,200 people waiting" / "About 2,200 people ahead of you" -> number. "Less than 100 ..." -> null. */
export function parsePeopleCount(text: string | null): number | null {
  if (!text) return null;
  const m = /^(?:about\s+)?([\d,]+)\s+(?:people|persons?|applications?|applicants?)\b/i.exec(text);
  if (!m) return null;
  return toNumber(m[1]);
}

/** Interpret a "wait-times" string. Unknown strings -> status "no_data". */
export function parseWaitTime(text: string | null): {
  status: CohortStatus;
  months_left: number | null;
} {
  if (!text) return { status: 'no_data', months_left: null };

  // "4 months left", "About 1 month left", "About 2 years left", "Less than 1 month left"
  const left = /^(?:about\s+|less than\s+)?([\d,.]+)\s+(months?|years?|weeks?|days?)\s+left$/i.exec(
    text
  );
  if (left) {
    const amount = toNumber(left[1]);
    const months = amount === null ? null : durationToMonths(amount, left[2]);
    if (months !== null) return { status: 'estimate', months_left: months };
    return { status: 'no_data', months_left: null };
  }

  // "More than 10 years"
  const over = /^more than\s+([\d,]+)\s+years?(?:\s+left)?$/i.exec(text);
  if (over) {
    const years = toNumber(over[1]);
    if (years !== null && years >= 10) return { status: 'over_10y', months_left: null };
    return { status: 'no_data', months_left: null };
  }

  if (/need more time/i.test(text)) return { status: 'need_more_time', months_left: null };

  // "No data available" and anything else we do not recognise.
  return { status: 'no_data', months_left: null };
}

/** Parse the whole flpt-en.json document. Never throws. */
export function parseFlpt(input: unknown): ParsedFlpt {
  const result: ParsedFlpt = {
    source_last_updated: null,
    update_interval: null,
    programs: [],
    cohorts: [],
    warnings: [],
  };

  try {
    if (!isRecord(input)) {
      result.warnings.push('Document is not a JSON object');
      return result;
    }

    const meta = isRecord(input['default-update']) ? input['default-update'] : {};
    result.source_last_updated = parseLastUpdated(meta['flpt_lastupdated']);
    result.update_interval = asText(meta['flpt_interval']);
    if (result.source_last_updated === null) {
      result.warnings.push(
        `Could not parse default-update.flpt_lastupdated: ${JSON.stringify(meta['flpt_lastupdated'] ?? null)}`
      );
    }

    const sectionOf = (name: string): Record<string, unknown> => {
      const section = input[name];
      if (isRecord(section)) return section;
      result.warnings.push(`Missing or non-object section "${name}"`);
      return {};
    };

    const totalPeople = sectionOf('total-people');
    const currentFlpt = sectionOf('current-flpt');
    const peopleAhead = sectionOf('people-ahead');
    const waitTimes = sectionOf('wait-times');

    // Program-level rows: union of keys in total-people and current-flpt, in document order.
    const programKeys = new Set<string>([...Object.keys(currentFlpt), ...Object.keys(totalPeople)]);
    for (const key of programKeys) {
      const { program_key, region } = splitProgramKey(key);
      const current_text = asText(currentFlpt[key]);
      const total_waiting_text = asText(totalPeople[key]);
      const current_months = parseCurrentMonths(current_text);
      const total_waiting = parsePeopleCount(total_waiting_text);
      if (
        current_text &&
        current_months === null &&
        !/^more than\s+10\s+years?$/i.test(current_text)
      ) {
        result.warnings.push(`Unrecognised current-flpt value for "${key}": ${current_text}`);
      }
      result.programs.push({
        program_key,
        region,
        current_months,
        current_text,
        total_waiting,
        total_waiting_text,
      });
    }

    // Cohort rows: union of keys in wait-times and people-ahead.
    const cohortKeys = new Set<string>([...Object.keys(waitTimes), ...Object.keys(peopleAhead)]);
    const seen = new Set<string>();
    for (const key of cohortKeys) {
      const m = COHORT_KEY.exec(key);
      if (!m) {
        result.warnings.push(`Skipped cohort key with unexpected format: "${key}"`);
        continue;
      }
      const year = Number(m[2]);
      const month = Number(m[3]);
      if (month < 1 || month > 12 || year < 1900) {
        result.warnings.push(`Skipped cohort key with invalid month: "${key}"`);
        continue;
      }
      const { program_key, region } = splitProgramKey(m[1]);
      const application_month = `${year}-${pad2(month)}-01`;
      const dedupeKey = `${program_key}|${region}|${application_month}`;
      if (seen.has(dedupeKey)) {
        result.warnings.push(`Duplicate cohort key ignored: "${key}"`);
        continue;
      }
      seen.add(dedupeKey);

      const raw_text = asText(waitTimes[key]);
      const people_ahead_text = asText(peopleAhead[key]);
      const { status, months_left } = parseWaitTime(raw_text);
      // "No data available" and "Not enough data" (IRCC's wording in 2025) are known no-data texts
      if (raw_text && status === 'no_data' && !/^(no data|not enough data)/i.test(raw_text)) {
        result.warnings.push(`Unrecognised wait-times value for "${key}": ${raw_text}`);
      }
      result.cohorts.push({
        program_key,
        region,
        application_month,
        months_left,
        status,
        people_ahead: parsePeopleCount(people_ahead_text),
        people_ahead_text,
        raw_text,
      });
    }
  } catch (error) {
    result.warnings.push(`Parser error: ${error instanceof Error ? error.message : String(error)}`);
  }

  return result;
}

// -----------------------------------------------------------------------------
// "Processing times, not by country" file
// (https://www.canada.ca/content/dam/ircc/documents/json/data-ptime-non-country-en.json)
//
// Observed structure (December 2026), 894 bytes:
//   {
//     "default-update": { "lastupdated": "December 9, 2026" },
//     "pr_card": { "new_pr": "37 days", "existing_pr": "51 days" },
//     "citizenship": { "cit_search": "18 months", "cit_resumption": "Not enough data", ... },
//     "iec": { "iec": "4 weeks", ... }, "eta": { "eta": "5 minutes" }, ...
//   }
// Only the figures the app uses are extracted; the whole document is kept raw
// in official_snapshots.
// -----------------------------------------------------------------------------

/** Steps of the user's timeline that IRCC publishes a figure for. */
export type OfficialStep = 'ecopr_to_pr_card';

/** Where each step's figure lives in the document: [section, key]. */
export const PTIME_STEP_PATHS: Record<OfficialStep, readonly [string, string]> = {
  // "I'm waiting for my first card": a PR card for a new permanent resident
  ecopr_to_pr_card: ['pr_card', 'new_pr'],
};

export interface StepTimeRow {
  step: OfficialStep;
  /** Whole days, null when IRCC gives no number (e.g. "Not enough data"). */
  days: number | null;
  /** IRCC's text, verbatim (whitespace collapsed). */
  raw_text: string;
}

export interface ParsedPtime {
  /**
   * ISO date "YYYY-MM-DD" from default-update.lastupdated, or null. Files from
   * 2018 to about 2021 have no "default-update" section and date the PR card
   * figures in pr_card.lastupdated instead; that is used only when
   * default-update has no readable date.
   */
  source_last_updated: string | null;
  /** Which field source_last_updated came from (null when it is null) */
  source_last_updated_field: 'default-update.lastupdated' | 'pr_card.lastupdated' | null;
  /** One row per step whose key is present with text; missing keys are left out (with a warning). */
  steps: StepTimeRow[];
  warnings: string[];
}

/** Days per month used to convert "N months" (365.25 / 12). */
const DAYS_PER_MONTH = 365.25 / 12;

/**
 * A processing time as whole days: "37 days" -> 37, "5 weeks" -> 35,
 * "2 months" -> 61 (months are 365.25 / 12 days), "1 year" -> 365, "About 3 weeks" -> 21. A leading "About"
 * is accepted. Anything else ("Not enough data", "5 minutes", ranges) -> null.
 */
export function parseDurationDays(text: string | null): number | null {
  if (!text) return null;
  const m = /^(?:about\s+)?([\d,.]+)\s+(days?|weeks?|months?|years?)$/i.exec(text.trim());
  if (!m) return null;
  const amount = toNumber(m[1]);
  if (amount === null || amount < 0) return null;
  const unit = m[2].toLowerCase();
  if (unit.startsWith('day')) return Math.round(amount);
  if (unit.startsWith('week')) return Math.round(amount * 7);
  if (unit.startsWith('month')) return Math.round(amount * DAYS_PER_MONTH);
  return Math.round(amount * 365);
}

/** Parse data-ptime-non-country-en.json. Never throws. */
export function parsePtimeNonCountry(input: unknown): ParsedPtime {
  const result: ParsedPtime = {
    source_last_updated: null,
    source_last_updated_field: null,
    steps: [],
    warnings: [],
  };
  try {
    if (!isRecord(input)) {
      result.warnings.push('Document is not a JSON object');
      return result;
    }
    const meta = isRecord(input['default-update']) ? input['default-update'] : {};
    const prCard = isRecord(input['pr_card']) ? input['pr_card'] : {};
    result.source_last_updated = parseLastUpdated(meta['lastupdated']);
    if (result.source_last_updated !== null) {
      result.source_last_updated_field = 'default-update.lastupdated';
    } else {
      result.source_last_updated = parseLastUpdated(prCard['lastupdated']);
      if (result.source_last_updated !== null) {
        result.source_last_updated_field = 'pr_card.lastupdated';
      }
    }
    if (result.source_last_updated === null) {
      result.warnings.push(
        `Could not parse default-update.lastupdated: ${JSON.stringify(meta['lastupdated'] ?? null)}`
      );
    }

    for (const [step, [sectionName, key]] of Object.entries(PTIME_STEP_PATHS) as Array<
      [OfficialStep, readonly [string, string]]
    >) {
      const section = input[sectionName];
      if (!isRecord(section)) {
        result.warnings.push(`Missing or non-object section "${sectionName}"`);
        continue;
      }
      const raw_text = asText(section[key]);
      if (raw_text === null) {
        result.warnings.push(`Missing or empty value "${sectionName}.${key}"`);
        continue;
      }
      const days = parseDurationDays(raw_text);
      if (days === null && !/^not enough data/i.test(raw_text)) {
        result.warnings.push(`Unrecognised value for "${sectionName}.${key}": ${raw_text}`);
      }
      result.steps.push({ step, days, raw_text: raw_text.slice(0, 200) });
    }
  } catch (error) {
    result.warnings.push(`Parser error: ${error instanceof Error ? error.message : String(error)}`);
  }
  return result;
}
