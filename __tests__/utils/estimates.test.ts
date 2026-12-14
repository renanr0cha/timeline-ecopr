import { OfficialEstimate, OfficialHistoryPoint } from '../../src/types';
import {
  addReceivedDateHint,
  dataAsOfLine,
  describeFreshness,
  statusValueText,
  STALE_AFTER_DAYS,
  summariseEstimate,
  summariseHistory,
} from '../../src/utils/estimates';

/** Local noon on a calendar day, as an ISO timestamp (safe in any test time zone) */
const localNoon = (day: string): string => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 12).toISOString();
};

const point = (overrides: Partial<OfficialHistoryPoint> = {}): OfficialHistoryPoint => ({
  snapshot_id: 1,
  source_last_updated: '2026-11-17',
  fetched_at: localNoon('2026-11-28'),
  current_months: 6,
  current_text: '6 months',
  months_left: 4,
  status: 'estimate',
  people_ahead: 48200,
  ...overrides,
});

const estimate = (overrides: Partial<OfficialEstimate> = {}): OfficialEstimate => ({
  program: 'cec',
  region: 'roc',
  application_month: '2026-10-01',
  snapshot_id: 2,
  source_last_updated: '2026-12-07',
  fetched_at: localNoon('2026-12-08'),
  checked_at: localNoon('2026-12-13'),
  estimate_region: 'all',
  months_left: 3,
  status: 'estimate',
  people_ahead: 34800,
  people_ahead_text: 'About 34,800 people ahead of you',
  raw_text: '3 months left',
  current_months: 6,
  current_text: '6 months',
  total_waiting: 44000,
  total_waiting_text: 'About 44,000 people waiting',
  ...overrides,
});

describe('statusValueText', () => {
  it('describes every IRCC status in words', () => {
    expect(statusValueText('estimate', 4)).toBe('about 4 months left');
    expect(statusValueText('estimate', 0.5)).toBe('less than a month left');
    expect(statusValueText('need_more_time', null)).toBe('no estimate');
    expect(statusValueText('over_10y', null)).toBe('over 10 years');
    expect(statusValueText('no_data', null)).toBe('no data');
    expect(statusValueText(null, null)).toBe('not published');
    // an estimate without a number is not shown as one
    expect(statusValueText('estimate', null)).toBe('not published');
  });
});

describe('describeFreshness', () => {
  const today = '2026-12-13';

  it('says when the server last checked IRCC, using the local calendar day', () => {
    expect(describeFreshness(localNoon('2026-12-13'), today)).toEqual({
      text: 'checked for updates today',
      stale: false,
    });
    expect(describeFreshness(localNoon('2026-12-12'), today)?.text).toBe(
      'checked for updates yesterday'
    );
    expect(describeFreshness(localNoon('2026-12-10'), today)).toEqual({
      text: `checked for updates ${STALE_AFTER_DAYS} days ago`,
      stale: false,
    });
  });

  it('flags data the server has not managed to check for more than a few days', () => {
    expect(describeFreshness(localNoon('2026-12-08'), today)).toEqual({
      text: 'not checked for updates since Dec 8, 2026',
      stale: true,
    });
  });

  it('returns null when the server does not report a check time', () => {
    expect(describeFreshness(undefined, today)).toBeNull();
    expect(describeFreshness(null, today)).toBeNull();
    expect(describeFreshness('not a timestamp', today)).toBeNull();
    expect(describeFreshness(null, today, 'live')).toBeNull();
  });

  it('flags an archived copy that no live check has confirmed as not verified', () => {
    expect(describeFreshness(null, today, 'archive')).toEqual({
      text: "from an archived copy, not yet checked against IRCC's current file",
      stale: true,
    });
    // once a daily check has confirmed it, the usual wording applies
    expect(describeFreshness(localNoon('2026-12-13'), today, 'archive')).toEqual({
      text: 'checked for updates today',
      stale: false,
    });
  });
});

describe('dataAsOfLine', () => {
  it('combines IRCC’s update date with the last check', () => {
    expect(dataAsOfLine(estimate(), '2026-12-13')).toBe(
      'IRCC data updated Dec 7, 2026, checked for updates today'
    );
  });

  it('falls back to the update date alone on servers without checked_at', () => {
    expect(dataAsOfLine(estimate({ checked_at: undefined }), '2026-12-13')).toBe(
      'IRCC data updated Dec 7, 2026'
    );
  });

  it('says when the current figure is an archived copy no check has confirmed', () => {
    expect(dataAsOfLine(estimate({ checked_at: null, origin: 'archive' }), '2026-12-13')).toBe(
      "IRCC data updated Dec 7, 2026, from an archived copy, not yet checked against IRCC's current file"
    );
  });

  it('still reports the check when IRCC’s date is missing', () => {
    expect(dataAsOfLine(estimate({ source_last_updated: null }), '2026-12-13')).toBe(
      'IRCC data checked for updates today'
    );
    expect(
      dataAsOfLine(estimate({ source_last_updated: null, checked_at: null }), '2026-12-13')
    ).toBeNull();
  });
});

describe('summariseHistory', () => {
  const nov = point();
  const dec = point({
    snapshot_id: 2,
    source_last_updated: '2026-12-07',
    fetched_at: localNoon('2026-12-08'),
    months_left: 3,
    people_ahead: 34800,
    current_months: 7,
    current_text: '7 months',
  });

  it('returns null with no history, or nothing published for the program', () => {
    expect(summariseHistory([], '2026-10-01')).toBeNull();
    expect(
      summariseHistory(
        [point({ status: null, months_left: null, current_months: null, current_text: null })],
        '2026-10-01'
      )
    ).toBeNull();
  });

  it('follows the user’s application month, newest update first, every value as text', () => {
    const summary = summariseHistory([nov, dec], '2026-10-01')!;
    expect(summary.mode).toBe('your_month');
    expect(summary.items).toEqual([
      {
        key: '2',
        label: 'Dec 7, 2026',
        value: 3,
        valueText: 'about 3 months left',
        detail: 'About 34,800 people ahead · Applying today: 7 months',
      },
      {
        key: '1',
        label: 'Nov 17, 2026',
        value: 4,
        valueText: 'about 4 months left',
        detail: 'About 48,200 people ahead · Applying today: 6 months',
      },
    ]);
    expect(summary.sentence).toBe(
      "From Nov 17, 2026 to Dec 7, 2026, IRCC's estimate for applications received in Oct 2026 went from about 4 months left to about 3 months left."
    );
    expect(summary.description).toContain('Oct 2026');
    expect(summary.accessibilityLabel).toContain('Oct 2026');
    expect(summary.accessibilityLabel).toContain('newest first');
  });

  it('says when the estimate did not change', () => {
    const same = summariseHistory([nov, { ...dec, months_left: 4 }], '2026-10-01')!;
    expect(same.sentence).toBe(
      "From Nov 17, 2026 to Dec 7, 2026, IRCC's estimate for applications received in Oct 2026 stayed at about 4 months left."
    );
  });

  it('shows statuses without a number as text with no bar', () => {
    const summary = summariseHistory(
      [nov, { ...dec, status: 'need_more_time', months_left: null, people_ahead: null }],
      '2026-10-01'
    )!;
    expect(summary.items[0]).toMatchObject({
      value: null,
      valueText: 'no estimate',
      detail: 'Applying today: 7 months',
    });
    expect(summary.sentence).toContain('went from about 4 months left to no estimate');
  });

  it('explains a single update instead of drawing a trend', () => {
    const summary = summariseHistory([dec], '2026-10-01')!;
    expect(summary.items).toHaveLength(1);
    expect(summary.sentence).toBe(
      'Only one IRCC update (Dec 7, 2026) has been recorded so far. IRCC updates these estimates about once a month; changes will show here after the next update.'
    );
  });

  it('uses the "applying today" figure without an application month', () => {
    const noMonth = [
      { ...nov, status: null, months_left: null, people_ahead: null },
      { ...dec, status: null, months_left: null, people_ahead: null },
    ];
    for (const month of [null, '2026-10-01']) {
      const summary = summariseHistory(noMonth, month)!;
      expect(summary.mode).toBe('applying_today');
      expect(summary.items.map((i) => [i.label, i.value, i.valueText])).toEqual([
        ['Dec 7, 2026', 7, '7 months'],
        ['Nov 17, 2026', 6, '6 months'],
      ]);
      expect(summary.sentence).toBe(
        "From Nov 17, 2026 to Dec 7, 2026, IRCC's estimate for someone applying today went from 6 months to 7 months."
      );
    }
  });

  it('reads IRCC’s varying wording of the same "applying today" figure as unchanged', () => {
    const summary = summariseHistory(
      [
        { ...nov, status: null, months_left: null, people_ahead: null },
        {
          ...dec,
          status: null,
          months_left: null,
          people_ahead: null,
          current_months: 6,
          current_text: 'About 6 months',
        },
      ],
      null
    )!;
    expect(summary.sentence).toBe(
      "From Nov 17, 2026 to Dec 7, 2026, IRCC's estimate for someone applying today stayed at about 6 months."
    );
  });

  it('labels a point by its download day when IRCC’s date is missing', () => {
    const summary = summariseHistory([{ ...dec, source_last_updated: null }], '2026-10-01')!;
    expect(summary.items[0].label).toBe('Dec 8, 2026');
  });
});

describe('summariseEstimate', () => {
  it('asks for the received date in its explanation, and says so, only when the date is missing', () => {
    // No received date: IRCC sends no cohort fields, only the program figure
    const noDate = summariseEstimate(
      estimate({ application_month: null, status: null, months_left: null, raw_text: null })
    );
    expect(noDate.headline).toBe('6 months');
    expect(noDate.asksForReceivedDate).toBe(true);
    expect(noDate.explanation.split(addReceivedDateHint('en'))).toHaveLength(2);

    expect(summariseEstimate(estimate()).asksForReceivedDate).toBe(false);
    const noRow = summariseEstimate(estimate({ status: null, months_left: null }));
    expect(noRow.asksForReceivedDate).toBe(false);
    expect(noRow.explanation).not.toContain(addReceivedDateHint('en'));
  });

  it('does not claim to ask for the date when IRCC publishes nothing for the program', () => {
    const none = summariseEstimate(
      estimate({ application_month: null, status: null, months_left: null, current_text: null })
    );
    expect(none.headline).toBe('No official estimate');
    expect(none.asksForReceivedDate).toBe(false);
  });
});
