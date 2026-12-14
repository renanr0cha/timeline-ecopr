import { mockMode } from '../dev/dev-tools';
import { api } from '../lib/api';
import {
  CohortEstimate,
  OfficialEstimate,
  OfficialHistoryPoint,
  OfficialStepHistoryPoint,
  OfficialStepTime,
} from '../types';

export interface OfficialData {
  /** IRCC's estimate for the user's program, region and application month */
  estimate: OfficialEstimate | null;
  /** Estimates for recent application months of the same program, oldest first */
  cohorts: CohortEstimate[];
  /** The same program (and month) at each stored IRCC update, oldest first */
  history: OfficialHistoryPoint[];
  /** IRCC's published time for individual steps (today: the PR card for a new PR) */
  steps: OfficialStepTime[];
  /** The same step figures over time, one point per month, oldest first */
  stepHistory: OfficialStepHistoryPoint[];
}

/** Keep only well-formed step rows; anything else from the server is dropped. */
function validSteps(value: unknown): OfficialStepTime[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (row): row is OfficialStepTime =>
      typeof row === 'object' &&
      row !== null &&
      typeof row.step === 'string' &&
      typeof row.raw_text === 'string' &&
      (row.days === null || (typeof row.days === 'number' && Number.isFinite(row.days)))
  );
}

const STATUSES: readonly string[] = ['estimate', 'over_10y', 'need_more_time', 'no_data'];
const ORIGINS: readonly string[] = ['live', 'archive'];

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
/** A finite number, or null for null/missing; undefined when the value is malformed */
const numberOrNull = (value: unknown): number | null | undefined =>
  value == null ? null : typeof value === 'number' && Number.isFinite(value) ? value : undefined;
/** A string, or null for null/missing; undefined when the value is malformed */
const stringOrNull = (value: unknown): string | null | undefined =>
  value == null ? null : typeof value === 'string' ? value : undefined;

/**
 * Keep only well-formed history points, with missing optional fields as null.
 * One malformed point is dropped rather than breaking the Statistics screen.
 */
function validHistory(value: unknown): OfficialHistoryPoint[] {
  if (!Array.isArray(value)) return [];
  const points: OfficialHistoryPoint[] = [];
  for (const row of value) {
    if (!isObject(row)) continue;
    const snapshotId = numberOrNull(row.snapshot_id);
    const sourceLastUpdated = stringOrNull(row.source_last_updated);
    const fetchedAt = stringOrNull(row.fetched_at);
    const currentMonths = numberOrNull(row.current_months);
    const currentText = stringOrNull(row.current_text);
    const monthsLeft = numberOrNull(row.months_left);
    const peopleAhead = numberOrNull(row.people_ahead);
    const status = stringOrNull(row.status);
    const rawText = stringOrNull(row.raw_text);
    const origin = stringOrNull(row.origin);
    if (
      snapshotId == null ||
      sourceLastUpdated === undefined ||
      fetchedAt === undefined ||
      currentMonths === undefined ||
      currentText === undefined ||
      monthsLeft === undefined ||
      peopleAhead === undefined ||
      status === undefined ||
      (status !== null && !STATUSES.includes(status)) ||
      rawText === undefined ||
      origin === undefined
    ) {
      continue;
    }
    points.push({
      snapshot_id: snapshotId,
      source_last_updated: sourceLastUpdated,
      fetched_at: fetchedAt ?? '',
      current_months: currentMonths,
      current_text: currentText,
      months_left: monthsLeft,
      status: status as OfficialHistoryPoint['status'],
      people_ahead: peopleAhead,
      raw_text: rawText,
      // An unknown origin is shown as unknown, not as either kind
      origin: origin !== null && ORIGINS.includes(origin) ? (origin as 'live' | 'archive') : null,
    });
  }
  return points;
}

/** Keep only well-formed step history points (sorted oldest first). */
function validStepHistory(value: unknown): OfficialStepHistoryPoint[] {
  if (!Array.isArray(value)) return [];
  const points: OfficialStepHistoryPoint[] = [];
  for (const row of value) {
    if (!isObject(row)) continue;
    const days = numberOrNull(row.days);
    const origin = stringOrNull(row.origin);
    if (
      typeof row.step !== 'string' ||
      typeof row.raw_text !== 'string' ||
      typeof row.source_last_updated !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(row.source_last_updated) ||
      days === undefined ||
      origin === undefined
    ) {
      continue;
    }
    points.push({
      step: row.step,
      source_last_updated: row.source_last_updated,
      days,
      raw_text: row.raw_text,
      origin: origin !== null && ORIGINS.includes(origin) ? (origin as 'live' | 'archive') : null,
    });
  }
  return points.sort((a, b) => a.source_last_updated.localeCompare(b.source_last_updated));
}

/**
 * Official IRCC processing-time data. The server checks IRCC's published file
 * once a day and keeps each version it sees; the app only reads it.
 */
export const officialDataService = {
  /**
   * `estimate` is null when the user has no application profile or no IRCC
   * data has been loaded yet.
   */
  async getMyOfficialData(): Promise<OfficialData> {
    if (__DEV__ && mockMode.enabled) {
      const {
        getMockOfficialEstimate,
        getMockCohortSeries,
        getMockOfficialHistory,
        getMockOfficialSteps,
        getMockOfficialStepHistory,
      } = require('../dev/mock-data') as typeof import('../dev/mock-data');
      return {
        estimate: getMockOfficialEstimate(),
        cohorts: getMockCohortSeries(),
        history: getMockOfficialHistory(),
        steps: getMockOfficialSteps(),
        stepHistory: getMockOfficialStepHistory(),
      };
    }

    const data = await api<Partial<OfficialData>>('/v1/official/estimate');
    return {
      estimate: data.estimate ?? null,
      cohorts: data.cohorts ?? [],
      // Older servers do not send history; malformed points are dropped
      history: validHistory(data.history),
      // Older servers do not send steps
      steps: validSteps(data.steps),
      // Nor step_history (added December 2026)
      stepHistory: validStepHistory((data as { step_history?: unknown }).step_history),
    };
  },
};
