import { TimelineEntry } from '../../src/types';
import {
  chronologicalEntries,
  furthestCoreIndex,
  nextMilestone,
  timelineDisplayOrder,
} from '../../src/utils/timeline-order';

const entry = (entry_type: TimelineEntry['entry_type'], entry_date: string): TimelineEntry => ({
  entry_type,
  entry_date,
});

describe('timelineDisplayOrder', () => {
  it('lists every core milestone in the usual order when nothing is recorded', () => {
    expect(timelineDisplayOrder([])).toEqual([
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
    ]);
  });

  it("shows recorded milestones in date order (the tester's timeline)", () => {
    const entries = [
      entry('submission', '2026-01-10'),
      entry('aor', '2026-02-01'),
      entry('biometrics_request', '2026-02-03'),
      entry('biometrics_complete', '2026-02-20'),
      entry('medicals_complete', '2026-05-12'),
      entry('additional_docs', '2026-06-10'),
      entry('background_complete', '2026-07-01'),
      entry('p1', '2026-09-15'),
    ];
    expect(timelineDisplayOrder(entries)).toEqual([
      'submission',
      'aor',
      'biometrics_request',
      'biometrics_complete',
      'medicals_complete',
      'additional_docs',
      'background_complete',
      'p1',
      'p2',
      'ecopr',
      'pr_card',
    ]);
  });

  it('keeps milestones not recorded yet in their usual place', () => {
    // Upfront medicals before AOR; biometrics not recorded yet
    const entries = [
      entry('submission', '2026-01-10'),
      entry('medicals_complete', '2026-01-05'),
      entry('aor', '2026-02-01'),
    ];
    expect(timelineDisplayOrder(entries)).toEqual([
      'medicals_complete',
      'submission',
      'aor',
      'biometrics_request',
      'biometrics_complete',
      'background_complete',
      'p1',
      'p2',
      'ecopr',
      'pr_card',
    ]);
  });

  it('puts milestones recorded on the same day in their usual order', () => {
    const entries = [entry('p2', '2026-03-01'), entry('p1', '2026-03-01')];
    expect(chronologicalEntries(entries).map((e) => e.type)).toEqual(['p1', 'p2']);
  });

  it('lists optional milestones only once recorded', () => {
    const order = timelineDisplayOrder([entry('background_start', '2026-03-01')]);
    expect(order).toContain('background_start');
    expect(order).not.toContain('medicals_request');
    expect(order).not.toContain('additional_docs');
  });
});

describe('nextMilestone', () => {
  it('is the core milestone after the furthest one recorded', () => {
    const entries = [entry('submission', '2026-01-10'), entry('aor', '2026-02-01')];
    expect(furthestCoreIndex(entries)).toBe(1);
    expect(nextMilestone(entries)).toBe('biometrics_request');
  });

  it('follows the usual order, not the dates', () => {
    const entries = [entry('p1', '2026-03-01'), entry('background_complete', '2026-04-01')];
    expect(nextMilestone(entries)).toBe('p2');
  });

  it('is the submission when nothing is recorded, and none after the PR card', () => {
    expect(nextMilestone([])).toBe('submission');
    expect(nextMilestone([entry('pr_card', '2026-03-01')])).toBeNull();
  });
});
