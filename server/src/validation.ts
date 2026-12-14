import type { Context } from 'hono';
import { z } from 'zod';

import { ApiError, validationError } from './errors.ts';

export const ENTRY_TYPES = [
  'submission',
  'aor',
  'biometrics_request',
  'biometrics_complete',
  'medicals_request',
  'medicals_complete',
  'background_start',
  'background_complete',
  'additional_docs',
  'p1',
  'p2',
  'ecopr',
  'pr_card',
] as const;

export const PROGRAMS = [
  'cec',
  'fsw',
  'fst',
  'pnp-ee',
  'pnp-base',
  'qsw',
  'aip',
  'caregiver',
  'spousal-canada',
  'spousal-abroad',
  'pgp',
  'other',
] as const;

export const REGIONS = ['roc', 'quebec'] as const;

export const TRANSITIONS = ['aor-p2', 'p2-ecopr', 'ecopr-pr_card'] as const;

export const MIN_ENTRY_DATE = '2015-01-01';
export const MAX_NOTES_LENGTH = 500;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 200;

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function toIsoDate(d: Date): string {
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

/** Tomorrow's date in UTC: the latest local "today" anywhere on Earth is at most this. */
export function tomorrowUtc(now = new Date()): string {
  return toIsoDate(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)));
}

/** Strict YYYY-MM-DD that is a real calendar date. */
export function isRealIsoDate(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || d < 1) return false;
  return d <= new Date(Date.UTC(y, mo, 0)).getUTCDate();
}

/** Characters as Postgres char_length() counts them (code points, not UTF-16 units). */
export function charLength(value: string): number {
  let n = 0;
  for (const _ of value) n++;
  return n;
}

/** A calendar date between 2015-01-01 and tomorrow (UTC), inclusive. */
export const milestoneDate = z
  .string({ error: 'must be a date string (YYYY-MM-DD)' })
  .refine(isRealIsoDate, 'must be a real date in YYYY-MM-DD format')
  .refine((v) => v >= MIN_ENTRY_DATE, `must be on or after ${MIN_ENTRY_DATE}`)
  .refine((v) => v <= tomorrowUtc(), 'must not be in the future');

export const notesSchema = z
  .string({ error: 'must be a string or null' })
  .refine((v) => charLength(v) <= MAX_NOTES_LENGTH, `must be at most ${MAX_NOTES_LENGTH} characters`)
  .nullable();

/** Parse the JSON request body; malformed JSON -> 400 validation_error. */
export async function readJson(c: Context): Promise<unknown> {
  let text: string;
  try {
    text = await c.req.text();
  } catch {
    throw validationError('Could not read request body');
  }
  if (text.trim() === '') throw validationError('Request body must be a JSON object');
  try {
    return JSON.parse(text);
  } catch {
    throw validationError('Request body is not valid JSON');
  }
}

/**
 * Like readJson, for routes whose body is optional: no body (or only
 * whitespace) gives undefined. A body that is there must still be valid JSON.
 */
export async function readOptionalJson(c: Context): Promise<unknown> {
  let text: string;
  try {
    text = await c.req.text();
  } catch {
    throw validationError('Could not read request body');
  }
  if (text.trim() === '') return undefined;
  try {
    return JSON.parse(text);
  } catch {
    throw validationError('Request body is not valid JSON');
  }
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Validate with zod; failures -> 400 with `code` (default validation_error). */
export function parseWith<S extends z.ZodType>(
  schema: S,
  data: unknown,
  code = 'validation_error'
): z.infer<S> {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const where = issue.path.length > 0 ? `${issue.path.join('.')}: ` : '';
  throw new ApiError(400, code, `${where}${issue.message}`);
}
