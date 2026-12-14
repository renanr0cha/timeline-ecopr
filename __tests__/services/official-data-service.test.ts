import { officialDataService } from '../../src/services/official-data-service';

const mockApi = jest.fn();

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

jest.mock('../../src/lib/api', () => {
  const actual = jest.requireActual('../../src/lib/api');
  return { ...actual, api: (...args: unknown[]) => mockApi(...args) };
});

beforeEach(() => {
  jest.clearAllMocks();
});

describe('getMyOfficialData', () => {
  it('passes estimate, cohorts, history and steps through', async () => {
    const body = {
      estimate: { program: 'cec', checked_at: '2026-12-13T06:30:00.000Z' },
      cohorts: [{ application_month: '2026-10-01', months_left: 3, status: 'estimate' }],
      history: [
        {
          snapshot_id: 2,
          source_last_updated: '2026-12-07',
          fetched_at: '2026-12-08T06:30:10.000Z',
          current_months: 6,
          current_text: '6 months',
          months_left: 1,
          status: 'estimate',
          people_ahead: 11000,
          raw_text: 'About 1 month left',
          origin: 'live',
        },
      ],
      steps: [
        {
          step: 'ecopr_to_pr_card',
          days: 37,
          raw_text: '37 days',
          snapshot_id: 4,
          source_last_updated: '2026-12-09',
          fetched_at: '2026-12-10T06:30:14.000Z',
          checked_at: '2026-12-13T06:30:10.000Z',
        },
      ],
    };
    mockApi.mockResolvedValue(body);

    await expect(officialDataService.getMyOfficialData()).resolves.toEqual({
      ...body,
      stepHistory: [],
    });
    expect(mockApi).toHaveBeenCalledWith('/v1/official/estimate');
  });

  it('tolerates servers that do not send history yet', async () => {
    mockApi.mockResolvedValue({ estimate: null, cohorts: [] });
    await expect(officialDataService.getMyOfficialData()).resolves.toEqual({
      estimate: null,
      cohorts: [],
      history: [],
      steps: [],
      stepHistory: [],
    });

    mockApi.mockResolvedValue({ estimate: null, cohorts: null, history: null });
    await expect(officialDataService.getMyOfficialData()).resolves.toEqual({
      estimate: null,
      cohorts: [],
      history: [],
      steps: [],
      stepHistory: [],
    });
  });

  it('keeps only well-formed steps rows', async () => {
    const good = {
      step: 'ecopr_to_pr_card',
      days: null,
      raw_text: 'Not enough data',
      source_last_updated: null,
    };
    mockApi.mockResolvedValue({
      estimate: null,
      cohorts: [],
      history: [],
      steps: [
        good,
        null,
        'x',
        { step: 'ecopr_to_pr_card', days: '37', raw_text: '37 days' },
        { step: 'ecopr_to_pr_card', days: 37 },
        { days: 37, raw_text: '37 days' },
      ],
    });
    await expect(officialDataService.getMyOfficialData()).resolves.toEqual({
      estimate: null,
      cohorts: [],
      history: [],
      steps: [good],
      stepHistory: [],
    });
  });

  it('drops malformed history points instead of failing, and fills missing fields with null', async () => {
    const good = {
      snapshot_id: 3,
      source_last_updated: '2026-11-17',
      fetched_at: '2026-11-28T06:30:12.000Z',
      current_months: 6,
      current_text: '6 months',
      months_left: 1,
      status: 'estimate',
      people_ahead: 13800,
    };
    mockApi.mockResolvedValue({
      estimate: null,
      cohorts: [],
      steps: [],
      history: [
        null,
        'x',
        [],
        { ...good, snapshot_id: '3' },
        { ...good, people_ahead: { n: 1 } },
        { ...good, months_left: 'soon' },
        { ...good, status: 'delayed' },
        { ...good, source_last_updated: 20261117 },
        { ...good, current_text: 6 },
        { ...good, raw_text: 6 },
        { ...good, origin: false },
        good,
        { ...good, snapshot_id: 5, raw_text: '1 month left', origin: 'archive' },
        { ...good, snapshot_id: 6, origin: 'mirror' },
        { snapshot_id: 4, source_last_updated: '2026-12-07' },
      ],
    });
    const { history } = await officialDataService.getMyOfficialData();
    expect(history).toEqual([
      { ...good, raw_text: null, origin: null },
      { ...good, snapshot_id: 5, raw_text: '1 month left', origin: 'archive' },
      // an unknown origin is kept as unknown
      { ...good, snapshot_id: 6, raw_text: null, origin: null },
      {
        snapshot_id: 4,
        source_last_updated: '2026-12-07',
        fetched_at: '',
        current_months: null,
        current_text: null,
        months_left: null,
        status: null,
        people_ahead: null,
        raw_text: null,
        origin: null,
      },
    ]);
  });

  it('keeps well-formed step history points, oldest first, and tolerates older servers', async () => {
    const point = {
      step: 'ecopr_to_pr_card',
      source_last_updated: '2026-11-25',
      days: 33,
      raw_text: '33 days',
      origin: 'archive',
    };
    mockApi.mockResolvedValue({
      estimate: null,
      cohorts: [],
      history: [],
      steps: [],
      step_history: [
        {
          ...point,
          source_last_updated: '2026-12-09',
          days: 37,
          raw_text: '37 days',
          origin: 'live',
        },
        point,
        { ...point, source_last_updated: '2018-08-26', days: null, raw_text: 'Not enough data' },
        null,
        { ...point, days: '33' },
        { ...point, raw_text: undefined },
        { ...point, source_last_updated: 'Nov 25' },
        { ...point, step: 1 },
      ],
    });
    const { stepHistory } = await officialDataService.getMyOfficialData();
    expect(stepHistory.map((p) => [p.source_last_updated, p.days, p.origin])).toEqual([
      ['2018-08-26', null, 'archive'],
      ['2026-11-25', 33, 'archive'],
      ['2026-12-09', 37, 'live'],
    ]);

    mockApi.mockResolvedValue({ estimate: null, cohorts: [], history: [], steps: [] });
    expect((await officialDataService.getMyOfficialData()).stepHistory).toEqual([]);
  });
});
