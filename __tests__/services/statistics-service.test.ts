import { statisticsService } from '../../src/services/statistics-service';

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

describe('getCommunityFigures', () => {
  it('asks nothing without a program (the server publishes per program only)', async () => {
    await expect(statisticsService.getCommunityFigures(null)).resolves.toEqual({
      stats: [],
      quarters: [],
    });
    await expect(statisticsService.getCommunityStats(undefined)).resolves.toEqual([]);
    expect(mockApi).not.toHaveBeenCalled();
  });

  it("always sends the user's program, and reads absent quartiles as null", async () => {
    const month = {
      transition_type: 'aor-p2',
      start_month: '2026-08-01',
      count: 6,
      median_days: 21,
      p25_days: null,
      p75_days: null,
      waiting_count: 0,
    };
    const quarter = {
      transition_type: 'ecopr-pr_card',
      quarter: '2026-Q3',
      from_month: '2026-07-01',
      to_month: '2026-09-01',
      count: 12,
      median_days: 41,
      p25_days: 33,
      p75_days: 52,
    };
    mockApi.mockResolvedValueOnce({
      stats: [
        month,
        { ...month, start_month: '2026-09-01', p25_days: undefined, p75_days: undefined },
      ],
      quarters: [quarter],
    });
    const figures = await statisticsService.getCommunityFigures('cec');
    expect(mockApi).toHaveBeenCalledWith('/v1/stats/community', { query: { program: 'cec' } });
    expect(figures.stats).toEqual([month, { ...month, start_month: '2026-09-01' }]);
    expect(figures.quarters).toEqual([quarter]);
  });

  it('drops malformed rows and tolerates servers without quarters', async () => {
    mockApi.mockResolvedValueOnce({
      stats: [{ transition_type: 'aor-p2', start_month: '2026-08-01', count: '6' }, null],
      windows: [{ months: 3 }],
    });
    await expect(statisticsService.getCommunityFigures('fsw')).resolves.toEqual({
      stats: [],
      quarters: [],
    });
  });
});
