import type { OfficialData } from '../../src/services/official-data-service';
import { Application, CommunityStat, OfficialStepTime, TimelineEntry } from '../../src/types';
import {
  finalisedApplicationText,
  finalisedMilestone,
  homeEstimateState,
  keepShownDataOnFailure,
  prCardFigureForStep,
} from '../../src/utils/home-data';

const prCard: OfficialStepTime = {
  step: 'ecopr_to_pr_card',
  days: 37,
  raw_text: '37 days',
  source_last_updated: '2026-12-09',
};
const official: OfficialData = {
  estimate: { program: 'cec' } as OfficialData['estimate'],
  cohorts: [],
  history: [],
  steps: [prCard],
  stepHistory: [],
};
const application = { program: 'cec', region: 'roc' } as Application;
const stats = [{ transition_type: 'ecopr-pr_card' }] as CommunityStat[];

const ok = <T>(value: T): PromiseSettledResult<T> => ({ status: 'fulfilled', value });
const failed = <T>(): PromiseSettledResult<T> => ({ status: 'rejected', reason: new Error('x') });

describe('homeEstimateState', () => {
  it('uses everything when every request succeeds', () => {
    expect(homeEstimateState(ok(official), ok(application), ok(stats))).toEqual({
      application,
      estimate: official.estimate,
      history: [],
      cohorts: [],
      steps: [prCard],
      communityStats: stats,
      estimatesFailed: false,
    });
  });

  it('keeps the PR card figure when community statistics fail', () => {
    const state = homeEstimateState(ok(official), ok(application), failed());
    expect(state.steps).toEqual([prCard]);
    expect(state.communityStats).toEqual([]);
    expect(state.estimatesFailed).toBe(false);
  });

  it('keeps the PR card figure when the application profile fails', () => {
    const state = homeEstimateState(ok(official), failed(), ok(stats));
    expect(state.steps).toEqual([prCard]);
    expect(state.communityStats).toEqual(stats);
    expect(state.estimatesFailed).toBe(true);
    expect(state.estimate).toBeNull();
    expect(state.application).toBeNull();
  });

  it('shows no official figures when the official data fails', () => {
    const state = homeEstimateState(failed(), ok(application), ok(stats));
    expect(state).toMatchObject({ steps: [], estimate: null, estimatesFailed: true });
    expect(state.communityStats).toEqual(stats);
  });
});

describe('keepShownDataOnFailure', () => {
  it('keeps data loaded earlier in this session when a refresh fails', () => {
    expect(keepShownDataOnFailure('live', 'live')).toBe(true);
    expect(keepShownDataOnFailure('mock', 'mock')).toBe(true);
  });

  it('shows the full error card when nothing was loaded yet', () => {
    expect(keepShownDataOnFailure(null, 'live')).toBe(false);
  });

  it('never keeps mock data on screen as if it were the real timeline (or the reverse)', () => {
    expect(keepShownDataOnFailure('mock', 'live')).toBe(false);
    expect(keepShownDataOnFailure('live', 'mock')).toBe(false);
  });
});

describe('prCardFigureForStep', () => {
  it('shows IRCC’s PR card figure only while waiting for the PR card', () => {
    expect(prCardFigureForStep('ecopr-pr_card', [prCard])).toBe(prCard);
    expect(prCardFigureForStep('p2-ecopr', [prCard])).toBeNull();
    expect(prCardFigureForStep(null, [prCard])).toBeNull();
    expect(prCardFigureForStep('ecopr-pr_card', [])).toBeNull();
  });
});

describe('finalisedMilestone', () => {
  const entry = (entry_type: TimelineEntry['entry_type']) =>
    ({ id: entry_type, entry_type, entry_date: '2026-12-10' }) as TimelineEntry;

  it('is null while the application is still in IRCC’s queue', () => {
    expect(finalisedMilestone([])).toBeNull();
    expect(finalisedMilestone([entry('aor'), entry('p1'), entry('p2')])).toBeNull();
  });

  it('is the eCOPR once recorded, or a PR card recorded without one', () => {
    expect(finalisedMilestone([entry('p2'), entry('ecopr')])).toBe('ecopr');
    expect(finalisedMilestone([entry('pr_card'), entry('ecopr')])).toBe('ecopr');
    expect(finalisedMilestone([entry('aor'), entry('pr_card')])).toBe('pr_card');
  });

  it('says the queue estimate no longer applies and where the history still is', () => {
    expect(finalisedApplicationText('ecopr')).toBe(
      "Your timeline has your eCOPR, so IRCC's queue estimate (time left and people ahead) no longer applies to you. The Statistics tab still shows IRCC's estimates for your program over time."
    );
    expect(finalisedApplicationText('pr_card')).toMatch(/^Your timeline has your PR card, /);
    // On the Statistics tab itself, it points to the figures below instead
    expect(finalisedApplicationText('ecopr', 'en', 'statistics')).toBe(
      "Your timeline has your eCOPR, so IRCC's queue estimate (time left and people ahead) no longer applies to you. The figures below still show IRCC's estimates for your program over time."
    );
    expect(finalisedApplicationText('pr_card', 'fr', 'statistics')).toMatch(
      /ne s’applique donc plus à vous\. Les chiffres ci-dessous présentent toujours l’évolution des estimations d’IRCC pour votre programme\.$/
    );
    expect(finalisedApplicationText('ecopr', 'en', 'statistics')).not.toMatch(/Statistics tab/);
  });
});
