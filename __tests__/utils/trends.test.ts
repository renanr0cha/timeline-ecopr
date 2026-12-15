import { CommunityQuarter, OfficialHistoryPoint, OfficialStepHistoryPoint } from '../../src/types';
import {
  cohortTrend,
  describeCommunityQuarter,
  historySourceNote,
  homeTrendLine,
  isIrccFirstFigure,
  quarterLabel,
  stepTrend,
} from '../../src/utils/trends';

/** CEC applications received in April 2026, as IRCC published them (May-Dec 2026) */
const release = (
  id: number,
  date: string,
  left: number,
  text: string,
  ahead: number,
  origin: 'live' | 'archive' = 'archive'
): OfficialHistoryPoint => ({
  snapshot_id: id,
  source_last_updated: date,
  fetched_at: `${date}T12:00:00.000Z`,
  current_months: 6,
  current_text: '6 months',
  months_left: left,
  status: 'estimate',
  people_ahead: ahead,
  raw_text: text,
  origin,
});

const cec = [
  release(1, '2026-05-12', 6, '6 months left', 60900),
  release(2, '2026-06-08', 5, '5 months left', 60900),
  release(3, '2026-07-07', 4, '4 months left', 44000),
  release(4, '2026-08-10', 3, '3 months left', 36100),
  release(5, '2026-09-03', 2, '2 months left', 27300),
  release(6, '2026-10-09', 2, '2 months left', 18800),
  release(7, '2026-11-17', 1, 'About 1 month left', 13800, 'live'),
  release(8, '2026-12-07', 1, 'About 1 month left', 11000, 'live'),
];

const WORDS_NOT_ALLOWED =
  /\b(delay\w*|late|slow\w*|fast\w*|behind|expect\w*|predict\w*|will be|should)\b/i;

describe('cohortTrend', () => {
  it('states the earliest stored and latest estimate neutrally', () => {
    const trend = cohortTrend(cec, '2026-04-01')!;
    expect(trend.firstIsIrccFirst).toBe(false);
    expect(trend.moved).toEqual([
      'In May 2026 (the earliest IRCC update stored here), IRCC estimated about 6 months left for applications received in April 2026.',
      'In December 2026 it estimates about 1 month left.',
      'People ahead: about 60,900 in May 2026, about 11,000 in December 2026.',
    ]);
    for (const line of [...trend.moved, ...trend.repeats, trend.sourceNote ?? '']) {
      expect(line).not.toMatch(WORDS_NOT_ALLOWED);
    }
  });

  it('notes a release that repeats the previous counts', () => {
    const trend = cohortTrend(cec, '2026-04-01')!;
    expect(trend.repeats).toEqual([
      "IRCC's Jun 8, 2026 update shows the same number of people ahead as its May 12, 2026 update (about 60,900).",
    ]);
    const identical = cohortTrend(
      [cec[0], { ...cec[0], snapshot_id: 9, source_last_updated: '2026-06-08' }],
      '2026-04-01'
    )!;
    expect(identical.repeats).toEqual([
      "IRCC's Jun 8, 2026 update repeats the figures of its May 12, 2026 update.",
    ]);
    expect(identical.moved[1]).toBe('In June 2026 it estimates the same: about 6 months left.');
  });

  it('charts every release oldest first and lists them newest first', () => {
    const trend = cohortTrend(cec, '2026-04-01')!;
    expect(trend.monthsChart.map((c) => c.value)).toEqual([6, 5, 4, 3, 2, 2, 1, 1]);
    expect(trend.monthsChart[0].label).toBe("May '26");
    expect(trend.peopleChart.map((c) => c.value)).toEqual([
      60900, 60900, 44000, 36100, 27300, 18800, 13800, 11000,
    ]);
    expect(trend.rows[0]).toMatchObject({
      label: 'Dec 7, 2026',
      valueText: 'about 1 month left',
      detail: 'About 11,000 people ahead',
    });
    expect(trend.rows[6].detail).toBe(
      'About 60,900 people ahead · same people-ahead count as the update before · archived copy'
    );
    expect(trend.monthsChartLabel).toBe(
      "IRCC's estimate of months left for applications received in April 2026, at each IRCC update from May 12, 2026 to Dec 7, 2026. Latest: about 1 month left."
    );
  });

  it('works with one release, and returns null without a month or a figure', () => {
    const one = cohortTrend([cec[7]], '2026-04-01')!;
    expect(one.monthsChart).toHaveLength(1);
    expect(one.repeats).toEqual([]);
    expect(one.moved).toEqual([
      "In December 2026 (the earliest IRCC update stored here), IRCC estimated about 1 month left for applications received in April 2026. Changes will show here after IRCC's next update.",
    ]);
    expect(cohortTrend(cec, null)).toBeNull();
    expect(cohortTrend([{ ...cec[0], status: null, months_left: null }], '2026-04-01')).toBeNull();
  });

  it('handles 24 releases and releases without a number', () => {
    const many = Array.from({ length: 24 }, (_, i) =>
      release(
        i + 1,
        `20${25 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-10`,
        24 - i,
        `${24 - i} months left`,
        1000 * (24 - i)
      )
    );
    many[3] = {
      ...many[3],
      status: 'need_more_time',
      months_left: null,
      raw_text: 'Need more time',
    };
    const trend = cohortTrend(many, '2024-12-01')!;
    expect(trend.monthsChart).toHaveLength(24);
    // Short under the chart; the list row keeps IRCC's reason
    expect(trend.monthsChart[3]).toMatchObject({ value: null, valueText: 'no estimate' });
    expect(trend.rows.map((r) => r.valueText)).toContain(
      'no estimate (IRCC said it needs more time)'
    );
    // the server sent its maximum: older stored updates exist
    expect(trend.moved[0]).toMatch(
      /^In January 2025 \(the earliest of the last 24 IRCC updates\), /
    );
  });

  it('writes proper sentences when IRCC gave no estimate or no figure', () => {
    const needMore = {
      ...cec[0],
      status: 'need_more_time' as const,
      months_left: null,
      raw_text: 'Need more time',
    };
    const noData = { ...cec[7], status: 'no_data' as const, months_left: null, raw_text: null };
    const trend = cohortTrend([needMore, noData], '2026-04-01')!;
    expect(trend.moved.slice(0, 2)).toEqual([
      'In May 2026 (the earliest IRCC update stored here), IRCC gave no estimate for applications received in April 2026; it said it needed more time.',
      'In December 2026 it publishes no figure for this month.',
    ]);
    const still = cohortTrend(
      [needMore, { ...needMore, snapshot_id: 8, source_last_updated: '2026-12-07' }],
      '2026-04-01'
    )!;
    expect(still.moved[1]).toBe(
      'In December 2026 it still gives no estimate; it says it needs more time.'
    );
    for (const line of [...trend.moved, ...still.moved]) {
      expect(line).not.toMatch(/estimated? no |estimates no /);
    }
  });
});

describe('isIrccFirstFigure', () => {
  const without = (date: string): OfficialHistoryPoint => ({
    ...cec[0],
    snapshot_id: 99,
    source_last_updated: date,
    status: null,
    months_left: null,
    people_ahead: null,
    raw_text: null,
  });

  it('is true when a stored update before it had no figure for the month', () => {
    const history = [without('2026-04-07'), ...cec];
    expect(isIrccFirstFigure(history, '2026-04-01', 'cec')).toBe(true);
    const trend = cohortTrend(history, '2026-04-01', 'cec')!;
    expect(trend.moved[0]).toBe(
      "In May 2026 (IRCC's first update to include April 2026), IRCC estimated about 6 months left for applications received in April 2026."
    );
    expect(homeTrendLine(history, '2026-04-01', 'cec')).toBe(
      "For applications received in April 2026, IRCC's first estimate (published in May 2026) said: about 6 months left."
    );
  });

  it('for the first stored release, only for months IRCC could not have published before it', () => {
    const r0 = { ...cec[0], source_last_updated: '2025-10-09' };
    expect(isIrccFirstFigure([r0], '2025-09-01')).toBe(true);
    expect(isIrccFirstFigure([r0], '2025-08-01')).toBe(false);
    expect(isIrccFirstFigure([{ ...r0, source_last_updated: '2025-11-06' }], '2025-10-01')).toBe(
      false
    );
  });

  it('never for a program whose IRCC key was renamed', () => {
    expect(isIrccFirstFigure([without('2026-04-07'), ...cec], '2026-04-01', 'caregiver')).toBe(
      false
    );
    expect(isIrccFirstFigure(cec, null)).toBe(false);
  });
});

describe('homeTrendLine', () => {
  it('shows the earliest stored estimate once IRCC has updated it, without calling it the first', () => {
    expect(homeTrendLine(cec, '2026-04-01')).toBe(
      'For applications received in April 2026, the earliest IRCC update stored here (published in May 2026) said: about 6 months left.'
    );
    expect(homeTrendLine([cec[7]], '2026-04-01')).toBeNull();
    expect(homeTrendLine(cec, null)).toBeNull();
  });

  it('names the application month and the month IRCC published the figure; "first" only when it is', () => {
    const blank = { ...cec[0], snapshot_id: 99, source_last_updated: '2026-04-07' };
    const history = [
      { ...blank, status: null, months_left: null, people_ahead: null, raw_text: null },
      ...cec,
    ];
    // A renamed IRCC key: never called the first, even with an empty update before it
    expect(homeTrendLine(history, '2026-04-01', 'caregiver')).toBe(
      'For applications received in April 2026, the earliest IRCC update stored here (published in May 2026) said: about 6 months left.'
    );
    expect(homeTrendLine(history, '2026-04-01', 'cec', 'fr')).toBe(
      'Pour les demandes reçues en avril 2026, la première estimation d’IRCC (publiée en mai 2026) indiquait\u00a0: environ 6\u00a0mois restants.'
    );
  });
});

describe('historySourceNote', () => {
  it('says which updates come from archived copies', () => {
    expect(historySourceNote(cec)).toBe(
      "Updates before Nov 17, 2026 come from copies of IRCC's file saved by the Internet Archive; later ones were downloaded by this app's daily check."
    );
    expect(historySourceNote([cec[7]])).toBe(
      "Every update shown was downloaded from IRCC's file by this app's daily check."
    );
    expect(historySourceNote([cec[0]])).toBe(
      "Every update shown comes from copies of IRCC's file saved by the Internet Archive."
    );
    expect(historySourceNote([{ ...cec[0], origin: undefined }])).toBeNull();
    // an archived copy after a downloaded one
    expect(historySourceNote([cec[6], { ...cec[7], origin: 'archive' }])).toBe(
      'Updates marked "archived copy" come from copies of IRCC\'s file saved by the Internet Archive; the others were downloaded by this app\'s daily check.'
    );
  });

  it('never says an archived update is from before the daily checks (a check may have confirmed it)', () => {
    for (const points of [cec, [cec[0]], [cec[6], { ...cec[7], origin: 'archive' as const }]]) {
      expect(historySourceNote(points)).not.toMatch(/before this app/);
    }
  });
});

describe('stepTrend', () => {
  const point = (date: string, days: number | null, origin: 'live' | 'archive' = 'archive') => ({
    step: 'ecopr_to_pr_card',
    source_last_updated: date,
    days,
    raw_text: days === null ? 'Not enough data' : `${days} days`,
    origin,
  });

  it('charts up to 24 monthly points as they are', () => {
    const points: OfficialStepHistoryPoint[] = [
      point('2025-11-26', 61),
      point('2025-12-30', 52),
      point('2026-12-09', 37, 'live'),
    ];
    const trend = stepTrend(points)!;
    expect(trend.resolution).toBe('month');
    expect(trend.chart.map((c) => [c.label, c.value])).toEqual([
      ["Nov '25", 61],
      ["Dec '25", 52],
      ["Dec '26", 37],
    ]);
    expect(trend.chartLabel).toMatch(/new PR cards, one point per month, /);
    expect(trend.sentence).toBe(
      'IRCC published 61 days in November 2025, 52 days in December 2025 and 37 days in its Dec 9, 2026 update.'
    );
    expect(trend.rows[0]).toEqual({
      key: '2026-12-09',
      label: 'Dec 9, 2026',
      value: 37,
      valueText: '37 days',
      detail: undefined,
    });
  });

  it('charts a longer series as the latest figure of each year', () => {
    const points: OfficialStepHistoryPoint[] = [];
    for (let year = 2018; year <= 2026; year++) {
      for (let month = 1; month <= 12; month += 3) {
        points.push(point(`${year}-${String(month).padStart(2, '0')}-05`, year - 2000 + month));
      }
    }
    points.push(point('2026-12-09', null, 'live'));
    const trend = stepTrend(points)!;
    expect(trend.resolution).toBe('year');
    expect(trend.chart).toHaveLength(9);
    expect(trend.chart[0]).toMatchObject({
      label: '2018',
      value: 28,
      valueText: '28 days (Oct 2018)',
    });
    expect(trend.chart[8]).toMatchObject({
      label: '2026',
      value: null,
      valueText: '"Not enough data" (Dec 2026)',
    });
    expect(trend.rows).toHaveLength(24);
    expect(trend.rows[0].valueText).toBe('Not enough data');
    expect(trend.chartLabel).toMatch(/the last figure stored here for each year, 2018 to 2026/);
    // The sentence starts where the chart does: the 2018 column (October's figure)
    expect(trend.sentence).toBe(
      'The last figure stored here for 2018 is 28 days, from October 2018. IRCC published 35 days in October 2025 and "Not enough data" in its Dec 9, 2026 update.'
    );
  });

  it('leaves out a year-before point that is not after the first column', () => {
    // Two points a month through 2025, then Jun 2026: the point a year before
    // the latest (Jun 2025) comes before the 2025 column (Dec 2025)
    const points: OfficialStepHistoryPoint[] = [];
    for (let month = 1; month <= 12; month++) {
      const mm = String(month).padStart(2, '0');
      points.push(point(`2025-${mm}-05`, 40 + month), point(`2025-${mm}-20`, 60 + month));
    }
    points.push(point('2026-06-09', 37, 'live'));
    const trend = stepTrend(points)!;
    expect(trend.resolution).toBe('year');
    expect(trend.chart.map((c) => c.valueText)).toEqual([
      '72 days (Dec 2025)',
      '37 days (Jun 2026)',
    ]);
    expect(trend.sentence).toBe(
      'The last figure stored here for 2025 is 72 days, from December 2025. IRCC published 37 days in its Jun 9, 2026 update.'
    );
  });

  it('works with a single point and with nothing', () => {
    expect(stepTrend([point('2026-12-09', 37, 'live')])!.sentence).toBe(
      'IRCC published 37 days in its Dec 9, 2026 update.'
    );
    expect(stepTrend([])).toBeNull();
    expect(stepTrend([{ ...point('2026-12-09', 37), step: 'other' }])).toBeNull();
  });
});

describe('describeCommunityQuarter', () => {
  const quarter: CommunityQuarter = {
    transition_type: 'ecopr-pr_card',
    quarter: '2026-Q3',
    from_month: '2026-07-01',
    to_month: '2026-09-01',
    count: 12,
    median_days: 41,
    p25_days: 33,
    p75_days: 52,
  };

  it('names the calendar quarter and always says the figure leans short', () => {
    expect(describeCommunityQuarter(quarter, 'cec')).toEqual({
      headline:
        'Jul–Sep 2026, everyone in the Canadian Experience Class program who shared their dates: median 41 days (12 people)',
      detail:
        'Counts only people who started this step in Jul–Sep 2026 and have already finished it, so it leans towards shorter times than the step may take. Half took 33–52 days.',
    });
  });

  it('leaves the range out when the server sends none (fewer than 10 people)', () => {
    const small = { ...quarter, count: 7, p25_days: null, p75_days: null };
    const summary = describeCommunityQuarter(small, 'cec');
    expect(summary.headline).toMatch(/median 41 days \(7 people\)$/);
    expect(summary.detail).not.toMatch(/Half took/);
    expect(summary.detail).toMatch(/already finished/);
  });

  it('names the people in the program instead of using the name before "users"', () => {
    expect(describeCommunityQuarter(quarter, 'spousal-canada').headline).toMatch(
      /^Jul–Sep 2026, everyone in the Spouse or partner \(living inside Canada\) program who shared their dates: /
    );
    expect(describeCommunityQuarter(quarter, 'other').headline).toMatch(
      /, everyone in the "Other program" group who shared their dates: /
    );
    expect(describeCommunityQuarter(quarter, 'aip').headline).toMatch(
      /, everyone in the Atlantic Immigration Program who shared their dates: /
    );
  });

  it('labels quarters', () => {
    expect(quarterLabel('2026-10-01', '2026-12-01')).toBe('Oct–Dec 2026');
    expect(quarterLabel('2026-12-01', '2027-02-01')).toBe('Dec 2026–Feb 2027');
  });
});

describe('cohortTrend when the latest count is the program total', () => {
  // Caregivers received 2025-06: "needs more time", 41,000 in January, then the
  // program's total (34,100) in December. Totals at past updates are not stored.
  const caregiver: OfficialHistoryPoint[] = [
    {
      ...release(1, '2026-01-12', 0, '', 41000),
      status: 'need_more_time',
      months_left: null,
      raw_text: null,
    },
    {
      ...release(2, '2026-12-07', 0, '', 34100, 'live'),
      status: 'need_more_time',
      months_left: null,
      raw_text: null,
    },
  ];

  it('gives the counts neutrally, never as people ahead, and says only the latest is the total', () => {
    const en = cohortTrend(caregiver, '2025-06-01', 'caregiver', 'en', 'in this program')!;
    expect(en.peopleTitle).toBe("IRCC's count for your application month");
    expect(en.peopleNote).toBe(
      'The latest count equals everyone waiting in this program. IRCC does not say whether earlier counts did.'
    );
    expect(en.peopleChart.map((c) => c.valueText)).toEqual(['about 41,000', 'about 34,100']);
    expect(en.rows[1].detail).toBe('IRCC count: about 41,000 · archived copy');
    expect(en.moved[2]).toBe(
      "IRCC's count for this month: about 41,000 in January 2026, about 34,100 in December 2026."
    );
    expect(en.peopleChartLabel).toMatch(
      /Latest: about 34,100, which equals everyone waiting in this program\.$/
    );

    const fr = cohortTrend(
      caregiver,
      '2025-06-01',
      'caregiver',
      'fr',
      'dans ce programme pour le Québec'
    )!;
    expect(fr.peopleTitle).toBe('Chiffre d’IRCC pour votre mois de demande');
    // Under the chart (half its width): the short value; the list keeps IRCC's reason
    expect(en.monthsChart.map((c) => c.valueText)).toEqual(['no estimate', 'no estimate']);
    expect(fr.monthsChart.map((c) => c.valueText)).toEqual([
      'aucune estimation',
      'aucune estimation',
    ]);
    expect(fr.rows[0].valueText).toMatch(
      /^aucune estimation \(IRCC a indiqué avoir besoin de plus de temps\)$/
    );
    expect(fr.peopleNote).toMatch(
      /^Le dernier chiffre correspond à toutes les personnes en attente dans ce programme pour le Québec\./
    );
    for (const trend of [en, fr]) {
      const text = [
        trend.peopleTitle,
        trend.peopleNote,
        trend.peopleChartLabel,
        ...trend.peopleChart.map((c) => c.valueText),
        ...trend.rows.map((r) => r.detail ?? ''),
        ...trend.moved,
        ...trend.repeats,
      ].join(' ');
      expect(text).not.toMatch(/\bahead\b|devant/);
    }
  });

  it('keeps "people ahead" when the count is a place in the queue, never "of you" in French', () => {
    const trend = cohortTrend(cec, '2026-04-01', 'cec', 'en')!;
    expect(trend.peopleTitle).toBe('People ahead');
    expect(trend.peopleNote).toBeNull();
    expect(trend.peopleChart[0].valueText).toBe('about 60,900 ahead');
    const fr = cohortTrend(cec, '2026-04-01', 'cec', 'fr')!;
    expect(fr.peopleTitle).toBe('Personnes devant les demandes de ce mois');
    expect(fr.rows[0].detail).toMatch(/^Environ 11.000.personnes devant ces demandes/);
    expect(
      [fr.peopleTitle, ...fr.moved, ...fr.repeats, ...fr.rows.map((r) => r.detail)].join(' ')
    ).not.toMatch(/devant vous/);
  });
});

describe('"about" on IRCC month figures', () => {
  it('says "about" once in rows, charts and sentences, in both languages', () => {
    const points = [
      release(1, '2026-11-17', 3, '3 months left', 9000),
      release(2, '2026-12-07', 3, 'About 3 months left', 8000, 'live'),
    ];
    const en = cohortTrend(points, '2026-10-01', 'cec', 'en')!;
    expect(en.rows.map((r) => r.valueText)).toEqual(['about 3 months left', 'about 3 months left']);
    expect(en.monthsChart.map((c) => c.valueText)).toEqual([
      'about 3 months left',
      'about 3 months left',
    ]);
    expect(en.moved[1]).toBe('In December 2026 it estimates the same: about 3 months left.');
    const fr = cohortTrend(points, '2026-10-01', 'cec', 'fr')!;
    expect(fr.rows[0].valueText).toBe('environ 3 mois restants');
    for (const text of [...en.moved, ...fr.moved, ...en.rows.map((r) => r.valueText)]) {
      expect(text).not.toMatch(/about about|environ environ/i);
    }
  });
});
