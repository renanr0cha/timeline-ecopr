import { tp } from '../../src/i18n';
import { CommunityStat, TimelineEntry } from '../../src/types';
import { formatDateOnly } from '../../src/utils/dates';
import {
  currentStepHeading,
  currentStepInsight,
  stepDurations,
  typicalDuration,
} from '../../src/utils/insights';
import { nextMilestone } from '../../src/utils/timeline-order';

const daysAgo = (n: number): string => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return formatDateOnly(d);
};

const stat = (transition: string, month: string, count: number, median: number): CommunityStat => ({
  transition_type: transition,
  start_month: month,
  count,
  median_days: median,
  p25_days: median - 5,
  p75_days: median + 5,
  waiting_count: 0,
});

const entry = (entry_type: TimelineEntry['entry_type'], entry_date: string): TimelineEntry => ({
  entry_type,
  entry_date,
});

describe('typicalDuration', () => {
  it('weights months by their number of reports', () => {
    const stats = [stat('p2-ecopr', '2026-08-01', 30, 20), stat('p2-ecopr', '2026-09-01', 10, 40)];
    // (30*20 + 10*40) / 40 = 25
    expect(typicalDuration(stats, 'p2-ecopr')).toEqual({
      medianDays: 25,
      p25Days: 20,
      p75Days: 30,
      reports: 40,
    });
  });

  it('uses only the six most recent months and ignores other steps', () => {
    const old = stat('p2-ecopr', '2025-01-01', 100, 300);
    const recent = ['03', '04', '05', '06', '07', '08'].map((m) =>
      stat('p2-ecopr', `2026-${m}-01`, 10, 20)
    );
    const other = stat('aor-p2', '2026-08-01', 50, 150);
    expect(typicalDuration([old, ...recent, other], 'p2-ecopr')?.medianDays).toBe(20);
  });

  it('returns null when nobody has reported the step', () => {
    expect(typicalDuration([], 'p2-ecopr')).toBeNull();
  });
});

describe('currentStepInsight', () => {
  const stats = [stat('p2-ecopr', '2026-09-01', 20, 20)]; // middle half 15–25 days

  it('finds the step the user is waiting on, with the figures to show side by side', () => {
    const entries = [entry('aor', daysAgo(200)), entry('p2', daysAgo(18))];
    expect(currentStepInsight(entries, stats)).toMatchObject({
      transition: 'p2-ecopr',
      from: 'p2',
      to: 'ecopr',
      daysWaiting: 18,
      typical: { medianDays: 20, p25Days: 15, p75Days: 25, reports: 20 },
    });
  });

  it('never classifies the wait (no verdict, whatever the number of days)', () => {
    for (const days of [3, 18, 60]) {
      const insight = currentStepInsight([entry('p2', daysAgo(days))], stats);
      expect(insight?.daysWaiting).toBe(days);
      expect(insight).not.toHaveProperty('verdict');
    }
  });

  it('states the user days and the middle half as plain figures, in both languages', () => {
    const forbidden = {
      en: /\b(early|late|usual|normal|longer|shorter|most|behind|ahead|fast\w*|slow\w*|delay\w*)\b/i,
      fr: /(plus longtemps|moins longtemps|la plupart|habituel\p{L}*|normal\p{L}*|retard|avance|rapide\p{L}*|lent\p{L}*)/iu,
    };
    expect(tp('currentStep.figures', 18, { p25: 15, p75: 25 }, 'en')).toBe(
      'You: 18 days. Middle half of recent reports from app users who shared their dates: 15–25 days.'
    );
    expect(tp('currentStep.figures', 1, { p25: 15, p75: 25 }, 'en')).toMatch(/^You: 1 day\./);
    expect(tp('currentStep.figures', 18, { p25: 15, p75: 25 }, 'fr')).toBe(
      'Vous\u00a0: 18\u00a0jours. Moitié centrale des déclarations récentes d’utilisateurs de l’application qui ont partagé leurs dates\u00a0: de 15 à 25\u00a0jours.'
    );
    for (const language of ['en', 'fr'] as const) {
      for (const days of [1, 18]) {
        expect(tp('currentStep.figures', days, { p25: 15, p75: 25 }, language)).not.toMatch(
          forbidden[language]
        );
      }
    }
  });

  it('gives what is typical but no range when months have fewer than 10 reports', () => {
    const small = { ...stat('p2-ecopr', '2026-09-01', 6, 20), p25_days: null, p75_days: null };
    const insight = currentStepInsight([entry('p2', daysAgo(18))], [small]);
    expect(insight?.typical).toEqual({ medianDays: 20, p25Days: null, p75Days: null, reports: 6 });
    // one month without a range: no pooled range either
    expect(typicalDuration([stats[0], small], 'p2-ecopr')).toMatchObject({
      p25Days: null,
      p75Days: null,
    });
  });

  it('gives the wait alone when there are no reports', () => {
    const insight = currentStepInsight([entry('aor', daysAgo(40))], stats);
    expect(insight).toMatchObject({ transition: 'aor-p2', daysWaiting: 40, typical: null });
  });

  it('is null before AOR and after the PR card', () => {
    expect(currentStepInsight([entry('submission', daysAgo(5))], stats)).toBeNull();
    expect(
      currentStepInsight(
        [
          entry('aor', daysAgo(300)),
          entry('p2', daysAgo(100)),
          entry('ecopr', daysAgo(80)),
          entry('pr_card', daysAgo(30)),
        ],
        stats
      )
    ).toBeNull();
  });
});

describe('stepDurations', () => {
  it('measures each recorded milestone from the previous recorded one', () => {
    const entries = [
      entry('submission', '2026-01-10'),
      entry('aor', '2026-01-15'),
      entry('p1', '2026-06-01'),
    ];
    expect(stepDurations(entries)).toEqual({
      aor: { days: 5, after: 'submission' },
      p1: { days: 137, after: 'aor' },
    });
  });

  it('counts from the milestone just before in time, not in the usual order', () => {
    // The tester's timeline: documents sent in June, background check cleared in July
    const entries = [
      entry('submission', '2026-01-10'),
      entry('aor', '2026-02-01'),
      entry('medicals_complete', '2026-05-12'),
      entry('additional_docs', '2026-06-10'),
      entry('background_complete', '2026-07-01'),
      entry('p1', '2026-09-15'),
    ];
    expect(stepDurations(entries)).toEqual({
      aor: { days: 22, after: 'submission' },
      medicals_complete: { days: 100, after: 'aor' },
      additional_docs: { days: 29, after: 'medicals_complete' },
      background_complete: { days: 21, after: 'additional_docs' },
      p1: { days: 76, after: 'background_complete' },
    });
  });

  it('measures upfront medicals from the milestone before them, never a negative count', () => {
    const entries = [entry('aor', '2026-02-01'), entry('medicals_complete', '2026-01-20')];
    expect(stepDurations(entries)).toEqual({ aor: { days: 12, after: 'medicals_complete' } });
  });

  it('orders milestones on the same day by their usual order', () => {
    const entries = [entry('p2', '2026-03-01'), entry('p1', '2026-03-01')];
    expect(stepDurations(entries)).toEqual({ p2: { days: 0, after: 'p1' } });
  });
});

describe('currentStepHeading', () => {
  // What the card says for a timeline, next to the timeline's own "Next step"
  const card = (...recorded: TimelineEntry['entry_type'][]) => {
    const entries = recorded.map((type) => entry(type, daysAgo(10)));
    const insight = currentStepInsight(entries, []);
    const next = nextMilestone(entries);
    return { next, heading: insight ? currentStepHeading(insight, next) : null };
  };

  it('shows no card before AOR and after the PR card', () => {
    expect(card().heading).toBeNull();
    expect(card('submission').heading).toBeNull();
    expect(card('aor', 'p2', 'ecopr', 'pr_card').heading).toBeNull();
  });

  it("names the timeline's next step, with the figures' span on a second line", () => {
    expect(card('submission', 'aor')).toEqual({
      next: 'biometrics_request',
      heading: { waitingFor: 'biometrics_request', span: { from: 'aor', to: 'p2' } },
    });
    // An optional milestone recorded: the next step is still the next core one
    expect(card('aor', 'medicals_request').heading).toEqual({
      waitingFor: 'biometrics_request',
      span: { from: 'aor', to: 'p2' },
    });
    expect(card('aor', 'biometrics_complete', 'background_complete').heading).toEqual({
      waitingFor: 'p1',
      span: { from: 'aor', to: 'p2' },
    });
  });

  it('needs no span when the next step ends the tracked step', () => {
    expect(card('aor', 'p1').heading).toEqual({ waitingFor: 'p2', span: null });
    expect(card('aor', 'p2').heading).toEqual({ waitingFor: 'ecopr', span: null });
    expect(card('aor', 'p2', 'ecopr').heading).toEqual({ waitingFor: 'pr_card', span: null });
    for (const { next, heading } of [card('aor'), card('aor', 'p1'), card('aor', 'p2', 'ecopr')]) {
      expect(heading?.waitingFor).toBe(next);
    }
  });

  it("falls back to the tracked step's end without a next step", () => {
    expect(currentStepHeading({ from: 'aor', to: 'p2' }, null)).toEqual({
      waitingFor: 'p2',
      span: null,
    });
  });
});

describe('audit regressions', () => {
  it('ignores months where many people are still waiting', () => {
    // Recent month: only the fast finishers so far (8 done, 30 still waiting)
    const biased: CommunityStat = { ...stat('aor-p2', '2026-09-01', 8, 40), waiting_count: 30 };
    const settled = stat('aor-p2', '2026-05-01', 20, 120);
    expect(typicalDuration([settled, biased], 'aor-p2')?.medianDays).toBe(120);
    expect(typicalDuration([biased], 'aor-p2')).toBeNull();
  });

  it('does not say "waiting for P2" once a later milestone is recorded', () => {
    const entries = [
      entry('aor', daysAgo(300)),
      entry('ecopr', daysAgo(80)),
      entry('pr_card', daysAgo(30)),
    ];
    expect(currentStepInsight(entries, [])).toBeNull();

    // eCOPR recorded without P2: the current step is eCOPR → PR card
    expect(
      currentStepInsight([entry('aor', daysAgo(300)), entry('ecopr', daysAgo(20))], [])
    ).toMatchObject({ transition: 'ecopr-pr_card', daysWaiting: 20 });
  });
});
