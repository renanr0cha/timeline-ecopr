import { CommunityStat, EntryType, TimelineEntry } from '../types';
import { daysBetween, daysSince, toDateOnly } from './dates';

/** Steps the community statistics cover, in the order they happen */
const TRACKED_STEPS: { transition: string; from: EntryType; to: EntryType }[] = [
  { transition: 'aor-p2', from: 'aor', to: 'p2' },
  { transition: 'p2-ecopr', from: 'p2', to: 'ecopr' },
  { transition: 'ecopr-pr_card', from: 'ecopr', to: 'pr_card' },
];

/** A month is usable once at most this share of its reports is still waiting */
const MAX_WAITING_SHARE = 0.25;

/** How many recent start months to pool when describing what is typical */
const RECENT_MONTHS = 6;

export interface TypicalDuration {
  /** Typical (median) days for the step */
  medianDays: number;
  /**
   * The middle half of reports took between these many days. null unless
   * every pooled month has them (the server sends them only for months with
   * at least 10 people)
   */
  p25Days: number | null;
  p75Days: number | null;
  /** Number of reports the figures are based on */
  reports: number;
}

export type WaitVerdict = 'early' | 'usual' | 'long';

export interface CurrentStepInsight {
  transition: string;
  from: EntryType;
  to: EntryType;
  /** Days since the user recorded the `from` milestone */
  daysWaiting: number;
  /** Null while too few people have reported this step */
  typical: TypicalDuration | null;
  /** Where the user's wait sits against the middle half of reports (null without that range) */
  verdict: WaitVerdict | null;
}

/**
 * Summarise recent community reports for one step.
 *
 * Pools the most recent months, weighting each month by its number of
 * reports. This is an approximation of the pooled median (the server only
 * sends per-month figures), which is why the UI says "typically about".
 */
export function typicalDuration(
  stats: CommunityStat[],
  transition: string
): TypicalDuration | null {
  const rows = stats
    .filter((stat) => stat.transition_type === transition && stat.count > 0)
    // Skip months where many people are still waiting. Those months only count
    // the fastest finishers so far and would make everyone else look late.
    .filter((stat) => stat.waiting_count <= stat.count * MAX_WAITING_SHARE)
    .sort((a, b) => a.start_month.localeCompare(b.start_month))
    .slice(-RECENT_MONTHS);

  const reports = rows.reduce((sum, row) => sum + row.count, 0);
  if (reports === 0) return null;

  const weighted = (pick: (row: CommunityStat) => number) =>
    Math.round(rows.reduce((sum, row) => sum + pick(row) * row.count, 0) / reports);
  // Only when every month has them: mixing months with and without a range
  // would describe only the larger months
  const hasRange = rows.every((row) => row.p25_days !== null && row.p75_days !== null);

  return {
    medianDays: weighted((row) => row.median_days),
    p25Days: hasRange ? weighted((row) => row.p25_days ?? 0) : null,
    p75Days: hasRange ? weighted((row) => row.p75_days ?? 0) : null,
    reports,
  };
}

/**
 * The step the user is waiting on right now, with how long they have waited
 * and what is typical. Null when they are not in a tracked step.
 */
export function currentStepInsight(
  entries: TimelineEntry[],
  stats: CommunityStat[]
): CurrentStepInsight | null {
  const dayOf = (type: EntryType): string | null => {
    const entry = entries.find((e) => e.entry_type === type);
    return entry ? toDateOnly(entry.entry_date) : null;
  };

  // The latest step that has started and not finished
  for (const step of [...TRACKED_STEPS].reverse()) {
    // A later milestone is recorded: the user is past this and earlier steps
    if (dayOf(step.to)) return null;

    const started = dayOf(step.from);
    if (!started) continue;

    const daysWaiting = daysSince(started);
    if (daysWaiting === null || daysWaiting < 0) return null;

    const typical = typicalDuration(stats, step.transition);
    let verdict: WaitVerdict | null = null;
    // A verdict needs the middle-half range
    if (typical && typical.p25Days !== null && typical.p75Days !== null) {
      verdict =
        daysWaiting < typical.p25Days ? 'early' : daysWaiting <= typical.p75Days ? 'usual' : 'long';
    }

    return { ...step, daysWaiting, typical, verdict };
  }

  return null;
}

/**
 * Days each recorded milestone came after the previous recorded one,
 * following the given display order. The first milestone has no entry.
 */
export function stepDurations(
  entries: TimelineEntry[],
  order: EntryType[]
): Partial<Record<EntryType, { days: number; after: EntryType }>> {
  const result: Partial<Record<EntryType, { days: number; after: EntryType }>> = {};
  let previous: { type: EntryType; day: string } | null = null;

  for (const type of order) {
    const entry = entries.find((e) => e.entry_type === type);
    const day = entry ? toDateOnly(entry.entry_date) : null;
    if (!day) continue;

    if (previous) {
      const days = daysBetween(previous.day, day);
      // Out-of-order dates (e.g. medicals done before AOR) are not a duration
      if (days !== null && days >= 0) result[type] = { days, after: previous.type };
    }
    previous = { type, day };
  }

  return result;
}
