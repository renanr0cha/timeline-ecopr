import { CohortEstimate, OfficialEstimate, OfficialHistoryPoint } from '../../src/types';
import {
  addReceivedDateHint,
  currentText,
  dataAsOfLine,
  homePeopleLine,
  inProgramWide,
  monthPeopleDetail,
  peopleIsProgramTotal,
  programScope,
  programWideFigure,
  programWideSentence,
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
        detail: 'About 34,800 people ahead · Applying today: About 7 months',
      },
      {
        key: '1',
        label: 'Nov 17, 2026',
        value: 4,
        valueText: 'about 4 months left',
        detail: 'About 48,200 people ahead · Applying today: About 6 months',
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
      detail: 'Applying today: About 7 months',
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
        ['Dec 7, 2026', 7, 'About 7 months'],
        ['Nov 17, 2026', 6, 'About 6 months'],
      ]);
      expect(summary.sentence).toBe(
        "From Nov 17, 2026 to Dec 7, 2026, IRCC's estimate for someone applying today went from about 6 months to about 7 months."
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
    // IRCC's bare "6 months" gets "About", like every other estimate
    expect(noDate.headline).toBe('About 6 months');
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

describe('currentText', () => {
  it('adds "About" to IRCC\'s bare number of months, in both languages', () => {
    // Quebec skilled workers: IRCC publishes "11 months"
    expect(currentText('11 months', 11, 'en')).toBe('About 11 months');
    expect(currentText('11 months', 11, 'fr')).toBe('Environ 11\u00a0mois');
    expect(currentText('1 year', 12, 'en')).toBe('About 1 year');
  });

  it("keeps IRCC's own qualifiers", () => {
    expect(currentText('About 6 months', 6, 'en')).toBe('About 6 months');
    expect(currentText('Less than 1 month', 0, 'en')).toBe('Less than 1 month');
  });
});

describe('programWideFigure', () => {
  const months = (from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, i) => {
      const n = from + i;
      const year = 2025 + Math.floor((n - 1) / 12);
      return `${year}-${String(((n - 1) % 12) + 1).padStart(2, '0')}-01`;
    });
  const cohort = (
    month: string,
    people: number | null,
    overrides: Partial<CohortEstimate> = {}
  ) => ({
    application_month: month,
    months_left: 41,
    status: 'estimate' as const,
    people_ahead: people,
    ...overrides,
  });
  // Caregivers, December 2026 release: all 12 months at the program's total
  const caregiver = months(12, 23).map((m) => cohort(m, 13000));
  const caregiverEstimate = (month: string | null, overrides: Partial<OfficialEstimate> = {}) =>
    estimate({
      program: 'caregiver',
      application_month: month,
      months_left: 41,
      people_ahead: 13000,
      total_waiting: 13000,
      total_waiting_text: 'About 13,000 people waiting',
      ...overrides,
    });

  it("finds months that all have the whole program's figure", () => {
    const figure = programWideFigure(caregiver, caregiverEstimate('2026-03-01'));
    expect(figure).toEqual({
      fromMonth: '2025-12-01',
      toMonth: '2026-11-01',
      months: months(12, 23),
      continuous: true,
      estimateRegion: 'all',
      status: 'estimate',
      monthsLeft: 41,
      totalWaiting: 13000,
      includesUserMonth: true,
    });
    expect(inProgramWide(figure, '2026-03-01')).toBe(true);
    expect(inProgramWide(figure, '2025-11-01')).toBe(false);
  });

  it('includes an older application month only when it has the same figure', () => {
    expect(programWideFigure(caregiver, caregiverEstimate('2025-06-01'))?.includesUserMonth).toBe(
      true
    );
    const needMoreTime = caregiverEstimate('2025-06-01', {
      status: 'need_more_time',
      months_left: null,
    });
    expect(programWideFigure(caregiver, needMoreTime)?.includesUserMonth).toBe(false);
  });

  it('ignores two months that equal the total by chance (CEC, June 2026)', () => {
    const cec = [
      ...months(6, 15).map((m, i) => cohort(m, 30000 + i * 1000, { months_left: 10 - i * 0.5 })),
      cohort('2026-04-01', 44000, { months_left: 5 }),
      cohort('2026-05-01', 44000, { months_left: 5 }),
    ];
    expect(programWideFigure(cec, estimate({ total_waiting: 44000 }))).toBeNull();
  });

  it('counts only the newest months, stopping at the first that differs', () => {
    const mixed = [
      ...months(12, 19).map((m, i) => cohort(m, 9000 + i * 100, { months_left: 30 })),
      ...months(20, 23).map((m) => cohort(m, 13000)),
    ];
    const figure = programWideFigure(mixed, caregiverEstimate('2026-02-01'));
    expect(figure?.fromMonth).toBe('2026-08-01');
    expect(figure?.includesUserMonth).toBe(false);
    expect(programWideFigure(mixed, caregiverEstimate('2026-09-01'))?.includesUserMonth).toBe(true);
  });

  it("needs IRCC's total and some months", () => {
    expect(programWideFigure([], caregiverEstimate('2026-03-01'))).toBeNull();
    expect(
      programWideFigure(caregiver, caregiverEstimate('2026-03-01', { total_waiting: null }))
    ).toBeNull();
    expect(programWideFigure(caregiver, null)).toBeNull();
  });

  it('explains the program-wide figure without a circular sentence', () => {
    const user = caregiverEstimate('2026-03-01');
    const figure = programWideFigure(caregiver, user)!;
    const summary = summariseEstimate(user, 'en', figure);
    expect(summary.headline).toBe('About 41 months left');
    expect(summary.explanation).toBe(
      'IRCC publishes the same estimate for every application month from December 2025 to November 2026, including yours. It is a figure for everyone waiting in this program, not your place in the queue.'
    );
    expect(summariseEstimate(user, 'fr', figure).explanation).toBe(
      'IRCC publie la même estimation pour les demandes reçues chaque mois de décembre 2025 à novembre 2026, y compris le vôtre. C’est un chiffre pour toutes les personnes en attente dans ce programme, et non votre place dans la file d’attente.'
    );
    expect(summariseEstimate(user, 'en').explanation).not.toMatch(/whole program/);

    expect(programWideSentence(figure, '2026-03-01', 'en')).toBe(
      'IRCC publishes the same figure for every application month from December 2025 to November 2026: about 41 months left, and about 13,000 people waiting in this program. It shows no separate place in the queue for these months. This includes March 2026, your application month.'
    );
    expect(programWideSentence(figure, '2026-03-01', 'fr')).toBe(
      'IRCC publie le même chiffre pour les demandes reçues chaque mois de décembre 2025 à novembre 2026\u00a0: environ 41\u00a0mois restants, et environ 13\u202f000\u00a0personnes en attente dans ce programme. Il n’indique pas de place distincte dans la file d’attente pour ces mois. Cela comprend mars 2026, le mois de votre demande.'
    );
    for (const language of ['en', 'fr'] as const) {
      const text = programWideSentence(figure, '2026-03-01', language);
      expect(text).not.toMatch(/people ahead|devant/);
    }
  });

  it('words an older application month with the same figure without claiming the range', () => {
    const older = caregiverEstimate('2025-06-01');
    const figure = programWideFigure(caregiver, older)!;
    expect(figure.includesUserMonth).toBe(true);
    expect(summariseEstimate(older, 'en', figure).explanation).toBe(
      'IRCC publishes the same estimate for June 2025, your application month, as for every application month it lists for this program. It is a figure for everyone waiting in this program, not your place in the queue.'
    );
    expect(programWideSentence(figure, '2025-06-01', 'en')).toMatch(
      /\. IRCC publishes the same figure for June 2025, your application month\.$/
    );
    expect(programWideSentence(figure, '2025-06-01', 'fr')).toMatch(
      /\. IRCC publie le même chiffre pour juin 2025, le mois de votre demande\.$/
    );
  });
});

describe('programWideFigure with months IRCC left out', () => {
  const row = (application_month: string): CohortEstimate => ({
    application_month,
    months_left: 41,
    status: 'estimate',
    people_ahead: 13000,
  });
  // Aug, Sep, Nov, Dec 2026 listed with the program's total; Oct 2026 missing
  const gappy = ['2026-08-01', '2026-09-01', '2026-11-01', '2026-12-01'].map(row);
  const user = (overrides: Partial<OfficialEstimate> = {}) =>
    estimate({
      program: 'caregiver',
      application_month: '2026-10-01',
      status: null,
      months_left: null,
      people_ahead: null,
      total_waiting: 13000,
      ...overrides,
    });

  it('does not claim a month IRCC did not list, even inside the stretch', () => {
    const figure = programWideFigure(gappy, user());
    expect(figure?.continuous).toBe(false);
    expect(figure?.includesUserMonth).toBe(false);
    expect(inProgramWide(figure, '2026-10-01')).toBe(false);
    expect(programWideSentence(figure!, '2026-10-01', 'en')).not.toMatch(
      /October 2026|from .* to /
    );
  });

  it("requires the user's own figure to be the program-wide one", () => {
    const listed = programWideFigure(gappy, user({ application_month: '2026-09-01' }));
    expect(listed?.includesUserMonth).toBe(false);
    const same = programWideFigure(
      gappy,
      user({
        application_month: '2026-09-01',
        status: 'estimate',
        months_left: 41,
        people_ahead: 13000,
      })
    );
    expect(same?.includesUserMonth).toBe(true);
  });

  it('lists the months instead of a range when one is missing, in both languages', () => {
    const userEstimate = user({
      application_month: '2026-09-01',
      status: 'estimate',
      months_left: 41,
      people_ahead: 13000,
    });
    const figure = programWideFigure(gappy, userEstimate)!;
    expect(programWideSentence(figure, '2026-09-01', 'en')).toBe(
      'IRCC publishes the same figure for applications received in August 2026, September 2026, November 2026 and December 2026: about 41 months left, and about 13,000 people waiting in this program. It shows no separate place in the queue for these months. This includes September 2026, your application month.'
    );
    expect(programWideSentence(figure, '2026-09-01', 'fr')).toMatch(
      /^IRCC publie le même chiffre pour les demandes reçues en août 2026, en septembre 2026, en novembre 2026 et en décembre 2026\u00a0: /
    );
    expect(summariseEstimate(userEstimate, 'en', figure).explanation).toBe(
      'IRCC publishes the same estimate for applications received in August 2026, September 2026, November 2026 and December 2026, including your application month. It is a figure for everyone waiting in this program, not your place in the queue.'
    );
  });

  it('elides French "de" before a month starting with a vowel', () => {
    const fromAugust = ['2026-08-01', '2026-09-01', '2026-10-01'].map(row);
    const userEstimate = user({
      application_month: '2026-09-01',
      status: 'estimate',
      months_left: 41,
      people_ahead: 13000,
    });
    const figure = programWideFigure(fromAugust, userEstimate)!;
    expect(programWideSentence(figure, null, 'fr')).toMatch(
      /reçues chaque mois d’août 2026 à octobre 2026\u00a0:/
    );
    expect(summariseEstimate(userEstimate, 'fr', figure).explanation).toMatch(
      /reçues chaque mois d’août 2026 à octobre 2026, y compris le vôtre\./
    );
    expect(programWideSentence(figure, null, 'en')).toMatch(/from August 2026 to October 2026: /);
  });
});

describe('summariseEstimate hasFigure', () => {
  it('is false only when IRCC publishes nothing for the program', () => {
    expect(summariseEstimate(estimate()).hasFigure).toBe(true);
    const none = summariseEstimate(
      estimate({ application_month: null, status: null, months_left: null, current_text: null })
    );
    expect(none.hasFigure).toBe(false);
  });
});

describe('people ahead that is the program total', () => {
  // Caregivers received 2025-06-15: "needs more time", not in the listed months
  const caregiver = estimate({
    program: 'caregiver',
    application_month: '2025-06-01',
    status: 'need_more_time',
    months_left: null,
    people_ahead: 34100,
    people_ahead_text: 'About 34,100 people ahead of you',
    total_waiting: 34100,
    total_waiting_text: 'About 34,100 people waiting',
  });

  it('is worded as people waiting in this program on Home, whatever the status', () => {
    expect(peopleIsProgramTotal(caregiver)).toBe(true);
    expect(homePeopleLine(caregiver, 'en')).toEqual({
      text: 'About 34,100 people waiting',
      caption: 'in this program',
    });
    expect(homePeopleLine(caregiver, 'fr')?.caption).toBe('dans ce programme');
    expect(homePeopleLine(caregiver, 'fr')?.text).not.toMatch(/devant/);
  });

  it('names the region when the figure is for one', () => {
    const quebec = { ...caregiver, program: 'pgp' as const, estimate_region: 'quebec' };
    expect(homePeopleLine(quebec, 'en')?.caption).toBe('in this program for Quebec');
    expect(homePeopleLine(quebec, 'fr')?.caption).toBe('dans ce programme pour le Québec');
    expect(programScope('roc', 'en')).toBe('in this program outside Quebec');
    expect(programScope('roc', 'fr')).toBe('dans ce programme hors du Québec');
  });

  it('keeps "people ahead of you" when the count is a place in the queue', () => {
    expect(peopleIsProgramTotal(estimate())).toBe(false);
    expect(homePeopleLine(estimate(), 'en')).toEqual({
      text: 'About 34,800 people ahead of you',
      caption: 'in the same program',
    });
  });
});

describe('monthPeopleDetail', () => {
  const context = {
    userMonth: '2026-10-01',
    finalized: false,
    estimate: { total_waiting: 44000, estimate_region: 'all' },
  };
  const row = (application_month: string, people_ahead: number | null) => ({
    application_month,
    people_ahead,
  });

  it('says "devant vous" only for the user\'s own month while still waiting', () => {
    expect(monthPeopleDetail(row('2026-10-01', 34800), context, 'fr')).toMatch(/devant vous$/);
    expect(monthPeopleDetail(row('2026-09-01', 30000), context, 'fr')).toMatch(
      /^Environ 30.000.personnes devant ces demandes$/
    );
    expect(
      monthPeopleDetail(row('2026-10-01', 34800), { ...context, finalized: true }, 'fr')
    ).toMatch(/devant ces demandes$/);
    expect(monthPeopleDetail(row('2026-09-01', 30000), context, 'en')).toBe(
      'About 30,000 people ahead'
    );
    expect(monthPeopleDetail(row('2026-09-01', null), context, 'en')).toBeUndefined();
  });

  it("words the user's month as people waiting when its count is the program total", () => {
    const quebec = { ...context, estimate: { total_waiting: 10000, estimate_region: 'quebec' } };
    expect(monthPeopleDetail(row('2026-10-01', 10000), quebec, 'en')).toBe(
      'About 10,000 people waiting in this program for Quebec'
    );
  });
});

describe('program-wide statement for a region', () => {
  it('says the people waiting are for Quebec, on Statistics and in the Home explanation', () => {
    const rows = ['2026-06-01', '2026-07-01', '2026-08-01'].map((application_month) => ({
      application_month,
      months_left: 70,
      status: 'estimate' as const,
      people_ahead: 10000,
    }));
    const user = estimate({
      program: 'pgp',
      application_month: '2026-07-01',
      estimate_region: 'quebec',
      months_left: 70,
      people_ahead: 10000,
      total_waiting: 10000,
    });
    const figure = programWideFigure(rows, user)!;
    expect(programWideSentence(figure, '2026-07-01', 'en')).toMatch(
      /about 10,000 people waiting in this program for Quebec\./
    );
    expect(programWideSentence(figure, '2026-07-01', 'fr')).toMatch(
      /personnes en attente dans ce programme pour le Québec\./
    );
    expect(summariseEstimate(user, 'en', figure).explanation).toMatch(
      /It is a figure for everyone waiting in this program for Quebec, not your place in the queue\.$/
    );
  });
});
