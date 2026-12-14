import { mockMode } from '../dev/dev-tools';
import { api } from '../lib/api';
import { CommunityFigures, CommunityQuarter, CommunityStat, Program } from '../types';

/**
 * Community statistics: how long each step took for other users of the app.
 *
 * The server publishes figures for one program at a time (never "all
 * programs", which could be subtracted from a per-program figure to single
 * people out), only for groups of at least 5 people, and the middle-half
 * range only from 10 people. Without a program there is nothing to show, so
 * no request is made. An empty result is normal while the community is small.
 */
export const statisticsService = {
  /**
   * Monthly rows and at most one pooled calendar quarter per step, for one
   * program, from one request (so both come from the same data).
   * @throws ApiError so the screen can tell "failed" apart from "no data yet"
   */
  async getCommunityFigures(program: Program | null | undefined): Promise<CommunityFigures> {
    if (!program) return { stats: [], quarters: [] };

    // Development only: mock test data, switched on from the dev toggle.
    // The require sits inside `__DEV__` so release bundles drop it entirely.
    if (__DEV__ && mockMode.enabled) {
      const { getMockCommunityStats, getMockCommunityQuarters } =
        require('../dev/mock-data') as typeof import('../dev/mock-data');
      return { stats: getMockCommunityStats(), quarters: getMockCommunityQuarters() };
    }

    const body = await api<{ stats?: unknown; quarters?: unknown }>('/v1/stats/community', {
      query: { program },
    });
    // Malformed rows are dropped; servers from before quarters send none
    return {
      stats: parseList(body?.stats, toStat),
      quarters: parseList(body?.quarters, toQuarter),
    };
  },

  /**
   * Monthly rows for one program, ordered by start month, oldest first; []
   * without a program.
   */
  async getCommunityStats(program: Program | null | undefined): Promise<CommunityStat[]> {
    return (await statisticsService.getCommunityFigures(program)).stats;
  },
};

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);
/** A quartile: a number, or null/missing (fewer than 10 people); anything else is malformed */
const quartile = (value: unknown): number | null | undefined =>
  value === null || value === undefined ? null : isNumber(value) ? value : undefined;

function toStat(value: unknown): CommunityStat | null {
  if (typeof value !== 'object' || value === null) return null;
  const w = value as Record<string, unknown>;
  const p25 = quartile(w.p25_days);
  const p75 = quartile(w.p75_days);
  if (
    typeof w.transition_type !== 'string' ||
    typeof w.start_month !== 'string' ||
    !isNumber(w.count) ||
    !isNumber(w.median_days) ||
    !isNumber(w.waiting_count) ||
    p25 === undefined ||
    p75 === undefined
  ) {
    return null;
  }
  return {
    transition_type: w.transition_type,
    start_month: w.start_month,
    count: w.count,
    median_days: w.median_days,
    p25_days: p25,
    p75_days: p75,
    waiting_count: w.waiting_count,
  };
}

function toQuarter(value: unknown): CommunityQuarter | null {
  if (typeof value !== 'object' || value === null) return null;
  const w = value as Record<string, unknown>;
  const p25 = quartile(w.p25_days);
  const p75 = quartile(w.p75_days);
  if (
    typeof w.transition_type !== 'string' ||
    typeof w.quarter !== 'string' ||
    typeof w.from_month !== 'string' ||
    typeof w.to_month !== 'string' ||
    !isNumber(w.count) ||
    !isNumber(w.median_days) ||
    p25 === undefined ||
    p75 === undefined
  ) {
    return null;
  }
  return {
    transition_type: w.transition_type,
    quarter: w.quarter,
    from_month: w.from_month,
    to_month: w.to_month,
    count: w.count,
    median_days: w.median_days,
    p25_days: p25,
    p75_days: p75,
  };
}

const parseList = <T>(value: unknown, parse: (row: unknown) => T | null): T[] =>
  Array.isArray(value) ? value.map(parse).filter((row): row is T => row !== null) : [];
