import { EntryType, TimelineEntry } from '../types';
import { toDateOnly } from './dates';

/**
 * The milestones every timeline lists, in their usual order. "Step N of 10",
 * the status line and the "Next step" marker follow this list.
 */
export const CORE_MILESTONES: readonly EntryType[] = [
  'submission',
  'aor',
  'biometrics_request',
  'biometrics_complete',
  'medicals_complete',
  'background_complete',
  'p1',
  'p2',
  'ecopr',
  'pr_card',
];

/** Listed only once the user has recorded them */
export const OPTIONAL_MILESTONES: readonly EntryType[] = [
  'medicals_request',
  'background_start',
  'additional_docs',
];

/**
 * Every milestone type in its usual order: the order of milestones without a
 * date, and the tie-breaker for milestones recorded on the same day.
 */
export const CANONICAL_ORDER: readonly EntryType[] = [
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
];

const canonicalIndex = (type: EntryType) => CANONICAL_ORDER.indexOf(type);

/** Recorded milestones with a readable date, oldest first; same day: usual order */
export function chronologicalEntries(entries: TimelineEntry[]): { type: EntryType; day: string }[] {
  const seen = new Set<EntryType>();
  const dated: { type: EntryType; day: string }[] = [];
  for (const entry of entries) {
    const day = toDateOnly(entry.entry_date);
    if (!day || seen.has(entry.entry_type)) continue;
    seen.add(entry.entry_type);
    dated.push({ type: entry.entry_type, day });
  }
  return dated.sort(
    (a, b) => a.day.localeCompare(b.day) || canonicalIndex(a.type) - canonicalIndex(b.type)
  );
}

/**
 * The milestones the timeline shows, top to bottom.
 *
 * Recorded milestones are in date order (same day: usual order). Medicals,
 * biometrics, background checks and extra document requests happen in
 * different orders on real files (see MAIN_SEQUENCE in add-entry-screen.tsx),
 * so a fixed position would show, say, additional documents sent in June
 * after a background check cleared in July. Milestones not recorded yet keep
 * their usual place: each goes after every recorded milestone that usually
 * comes before it (at the top when there is none). Optional
 * milestones are only listed once recorded.
 */
export function timelineDisplayOrder(entries: TimelineEntry[]): EntryType[] {
  const recorded = chronologicalEntries(entries).map((e) => e.type);
  const recordedSet = new Set(recorded);
  const result = [...recorded];
  const missing = CORE_MILESTONES.filter((type) => !recordedSet.has(type));
  for (const type of missing) {
    const index = canonicalIndex(type);
    // After every recorded milestone that usually comes before this one
    let at = 0;
    result.forEach((placed, position) => {
      if (recordedSet.has(placed) && canonicalIndex(placed) < index) at = position + 1;
    });
    // After milestones already placed in this gap that usually come earlier
    while (
      at < result.length &&
      !recordedSet.has(result[at]) &&
      canonicalIndex(result[at]) < index
    ) {
      at++;
    }
    result.splice(at, 0, type);
  }
  return result;
}

/**
 * Index in CORE_MILESTONES of the furthest core milestone recorded (by usual
 * order, whatever its date), or -1 when none is.
 */
export function furthestCoreIndex(entries: TimelineEntry[]): number {
  let furthest = -1;
  for (const entry of entries) {
    furthest = Math.max(furthest, CORE_MILESTONES.indexOf(entry.entry_type));
  }
  return furthest;
}

/**
 * The milestone the timeline marks "Next step": the core milestone after the
 * furthest one recorded (the submission when none is). Null once the PR card
 * is recorded.
 */
export function nextMilestone(entries: TimelineEntry[]): EntryType | null {
  return CORE_MILESTONES[furthestCoreIndex(entries) + 1] ?? null;
}
