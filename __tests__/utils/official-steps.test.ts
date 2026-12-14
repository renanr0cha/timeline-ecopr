import { OfficialStepTime } from '../../src/types';
import {
  findOfficialStep,
  officialStepSentence,
  prCardOfficialLabel,
  PR_CARD_STEP,
  summariseOfficialStep,
} from '../../src/utils/estimates';

/** Local noon on a calendar day, as an ISO timestamp (safe in any test time zone) */
const localNoon = (day: string): string => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 12).toISOString();
};

const step = (overrides: Partial<OfficialStepTime> = {}): OfficialStepTime => ({
  step: 'ecopr_to_pr_card',
  days: 37,
  raw_text: '37 days',
  snapshot_id: 4,
  source_last_updated: '2026-12-09',
  fetched_at: localNoon('2026-12-10'),
  checked_at: localNoon('2026-12-13'),
  ...overrides,
});

const VERDICT_WORDS = /on track|late|early|behind|ahead|longer than|shorter than|usual|normal/i;

describe('findOfficialStep', () => {
  it('finds the PR card figure, or null', () => {
    expect(PR_CARD_STEP).toBe('ecopr_to_pr_card');
    expect(findOfficialStep([step()])).toEqual(step());
    expect(findOfficialStep([step({ step: 'something_else' })])).toBeNull();
    expect(findOfficialStep([])).toBeNull();
    expect(findOfficialStep(undefined)).toBeNull();
  });
});

describe('summariseOfficialStep', () => {
  it('labels the figure as IRCC published, with its update date and freshness', () => {
    const summary = summariseOfficialStep(step(), null, '2026-12-13');
    expect(summary).toEqual({
      label: prCardOfficialLabel('en'),
      valueText: '37 days',
      updatedLine: 'Updated by IRCC Dec 9, 2026, checked for updates today',
      stale: false,
      comparison: null,
      caveat: null,
    });
    expect(summary.label).toBe("IRCC's published processing time for new PR cards");
  });

  it('states the user days since eCOPR next to the figure, with no verdict', () => {
    for (const waited of [0, 1, 20, 37, 90]) {
      const summary = summariseOfficialStep(step(), waited, '2026-12-13');
      expect(summary.comparison).toBe(
        `It has been ${waited} ${waited === 1 ? 'day' : 'days'} since your eCOPR. IRCC currently publishes 37 days for a new PR card.`
      );
      expect(summary.comparison).not.toMatch(VERDICT_WORDS);
      // does not claim when IRCC starts counting
      expect(summary.caveat).toBe(
        'IRCC does not say which day it counts from, so the two numbers may not start on the same day.'
      );
    }
  });

  it('shows IRCC text and no comparison when there is no number', () => {
    const summary = summariseOfficialStep(
      step({ days: null, raw_text: 'Not enough data' }),
      20,
      '2026-12-13'
    );
    expect(summary.valueText).toBe('Not enough data');
    expect(summary.comparison).toBeNull();
    expect(summary.caveat).toBeNull();
  });

  it('flags stale data and copes with missing dates', () => {
    const stale = summariseOfficialStep(step(), 5, '2026-12-20');
    expect(stale.stale).toBe(true);
    expect(stale.updatedLine).toBe(
      'Updated by IRCC Dec 9, 2026, not checked for updates since Dec 13, 2026'
    );

    const noDates = summariseOfficialStep(
      step({ source_last_updated: null, checked_at: null }),
      5,
      '2026-12-13'
    );
    expect(noDates.updatedLine).toBeNull();
    expect(noDates.stale).toBe(false);

    const onlyChecked = summariseOfficialStep(step({ source_last_updated: null }), 5, '2026-12-13');
    expect(onlyChecked.updatedLine).toBe('IRCC figure checked for updates today');
  });

  it('1 day is singular', () => {
    expect(summariseOfficialStep(step({ days: 1, raw_text: '1 day' }), null).valueText).toBe(
      '1 day'
    );
  });
});

describe('officialStepSentence', () => {
  it('states the number with IRCC’s date', () => {
    expect(
      officialStepSentence({
        step: 'ecopr_to_pr_card',
        days: 37,
        raw_text: '37 days',
        source_last_updated: '2026-12-09',
      })
    ).toBe(
      "IRCC's published processing time for new PR cards is 37 days (updated by IRCC Dec 9, 2026)."
    );
  });

  it('reads correctly when IRCC gives no number', () => {
    const sentence = officialStepSentence({
      step: 'ecopr_to_pr_card',
      days: null,
      raw_text: 'Not enough data',
      source_last_updated: null,
    });
    expect(sentence).toBe(
      'IRCC does not publish a number for new PR cards at the moment; it shows "Not enough data".'
    );
    expect(sentence).not.toMatch(/is Not enough data/);
  });
});
