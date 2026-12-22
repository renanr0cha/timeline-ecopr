import { getLanguage, Language, t, TextKey } from '../i18n';
import { CommunityStat, EntryType, TimelineEntry } from '../types';
import { daysBetween, daysSince, toDateOnly } from './dates';
import { chronologicalEntries } from './timeline-order';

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

export interface CurrentStepInsight {
  transition: string;
  from: EntryType;
  to: EntryType;
  /** Days since the user recorded the `from` milestone */
  daysWaiting: number;
  /**
   * Null while too few people have reported this step. Shown next to the
   * user's own days as plain figures: the app never says whether a wait is
   * early, usual or long.
   */
  typical: TypicalDuration | null;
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
    return { ...step, daysWaiting, typical };
  }

  return null;
}

/** The current step card's heading for each milestone it can wait for */
const WAITING_FOR: Record<EntryType, TextKey> = {
  submission: 'currentStep.waitingFor.submission',
  aor: 'currentStep.waitingFor.aor',
  biometrics_request: 'currentStep.waitingFor.biometricsRequest',
  biometrics_complete: 'currentStep.waitingFor.biometricsComplete',
  medicals_request: 'currentStep.waitingFor.medicalsRequest',
  medicals_complete: 'currentStep.waitingFor.medicalsComplete',
  background_start: 'currentStep.waitingFor.backgroundStart',
  background_complete: 'currentStep.waitingFor.backgroundComplete',
  additional_docs: 'currentStep.waitingFor.additionalDocs',
  p1: 'currentStep.waitingFor.p1',
  p2: 'currentStep.waitingFor.p2',
  ecopr: 'currentStep.waitingFor.ecopr',
  pr_card: 'currentStep.waitingFor.prCard',
};

/**
 * Completion steps whose "results" / "to clear" heading assumes the step was
 * started: without the request (or start) recorded, the heading names the
 * stage instead ("Waiting for the medical exam stage").
 */
const NEEDS_START: Partial<Record<EntryType, { start: EntryType; stage: TextKey }>> = {
  biometrics_complete: {
    start: 'biometrics_request',
    stage: 'currentStep.waitingFor.biometricsStage',
  },
  medicals_complete: { start: 'medicals_request', stage: 'currentStep.waitingFor.medicalsStage' },
  background_complete: {
    start: 'background_start',
    stage: 'currentStep.waitingFor.backgroundStage',
  },
};

/**
 * "Waiting for your biometrics to be completed": a whole sentence per
 * milestone, not the milestone's label in a template ("Waiting for
 * Biometrics Complete" does not read; neither does "votre biométrie fournie").
 * `recorded`: the milestone types in the user's timeline, so a "results"
 * heading is only used once the request or start is recorded.
 */
export function waitingForHeading(
  type: EntryType,
  recorded: Iterable<EntryType>,
  language: Language = getLanguage()
): string {
  const needs = NEEDS_START[type];
  if (needs && !new Set(recorded).has(needs.start)) return t(needs.stage, undefined, language);
  return t(WAITING_FOR[type], undefined, language);
}

/**
 * What the current step card says, so it never contradicts the timeline's
 * "Next step" (`next`, see nextMilestone). The heading always names that next
 * step ("Waiting for biometrics request"). The card's figures (days waiting,
 * other users' reports) cover a tracked step, AOR to P2 for example; when that
 * step does not end at the next milestone, `span` names it for a secondary
 * line ("Figures below: from AOR to P2"). Falls back to the tracked step's end
 * when there is no next step.
 */
export function currentStepHeading(
  insight: Pick<CurrentStepInsight, 'from' | 'to'>,
  next: EntryType | null
): { waitingFor: EntryType; span: { from: EntryType; to: EntryType } | null } {
  const waitingFor = next ?? insight.to;
  return {
    waitingFor,
    span: waitingFor === insight.to ? null : { from: insight.from, to: insight.to },
  };
}

/**
 * Days each recorded milestone came after the milestone recorded just before
 * it in time (the timeline's order, see timelineDisplayOrder): additional
 * documents sent in June count from the medical exam in May, and a background
 * check cleared in July from those documents. The earliest milestone has no
 * entry. Milestones on the same day follow their usual order (0 days after).
 */
export function stepDurations(
  entries: TimelineEntry[]
): Partial<Record<EntryType, { days: number; after: EntryType }>> {
  const result: Partial<Record<EntryType, { days: number; after: EntryType }>> = {};
  let previous: { type: EntryType; day: string } | null = null;

  for (const current of chronologicalEntries(entries)) {
    if (previous) {
      const days = daysBetween(previous.day, current.day);
      if (days !== null && days >= 0) result[current.type] = { days, after: previous.type };
    }
    previous = current;
  }

  return result;
}
