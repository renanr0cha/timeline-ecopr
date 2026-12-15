/**
 * The sentence builders in French: whole sentences, agreement, French
 * typography, and the same neutrality rules as in English (no verdicts, no
 * predictions).
 */
import { getProgramLabel, programOptions } from '../../src/constants/programs';
import { getMilestoneNameInSentence } from '../../src/constants/milestone-utils';
import {
  CommunityQuarter,
  OfficialEstimate,
  OfficialHistoryPoint,
  OfficialStepHistoryPoint,
  OfficialStepTime,
} from '../../src/types';
import { validateApplicationForm } from '../../src/utils/application-form';
import {
  dataAsOfLine,
  describeFreshness,
  officialStepSentence,
  statusValueText,
  summariseEstimate,
  summariseHistory,
  summariseOfficialStep,
} from '../../src/utils/estimates';
import { finalisedApplicationText } from '../../src/utils/home-data';
import {
  cohortTrend,
  describeCommunityQuarter,
  homeTrendLine,
  stepTrend,
} from '../../src/utils/trends';

const NBSP = ' ';
const NNBSP = ' ';

/** French words the app never uses about a wait: verdicts and predictions */
const FRENCH_NOT_ALLOWED =
  /(^|[^\p{L}])(retard\p{L}*|en retard|lente?s?|rapides?|rapidement|prévoi\p{L}*|prédi\p{L}*|devrai\p{L}*|sera|seront|derrière|en avance|normal\p{L}*)(?![\p{L}])/iu;
/** English left in a French sentence (IRCC's text is only kept when it is unrecognised) */
const ENGLISH_LEFT = /\b(the|months?|days?|left|about|ahead|people|update|estimate)\b/i;

const localNoon = (day: string): string => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 12).toISOString();
};

function checkFrench(lines: (string | null | undefined)[]) {
  for (const line of lines) {
    if (!line) continue;
    expect(line).not.toMatch(FRENCH_NOT_ALLOWED);
    expect(line).not.toMatch(ENGLISH_LEFT);
    expect(line).not.toMatch(/ [:;?!»]/);
    expect(line).not.toMatch(/\d,\d{3}/);
    // "de" before a vowel or mute h is elided: "d’avr. 2026", "d’août", "d’environ"
    expect(line).not.toMatch(/(^|[^\p{L}])de[ \u00a0][aeiouyàâäéèêëîïôöùûüh]/iu);
    // Mid-sentence after a colon, French continues in lower case
    expect(line).not.toMatch(/\u00a0: (Environ|Moins|Plus) /);
  }
}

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
  release(7, '2026-11-17', 1, 'About 1 month left', 13800, 'live'),
  release(8, '2026-12-07', 1, 'About 1 month left', 11000, 'live'),
];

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

describe('Home estimate card (French)', () => {
  it('headline, explanation and data line', () => {
    const summary = summariseEstimate(estimate(), 'fr');
    expect(summary.headline).toBe('Environ 3\u00a0mois restants');
    expect(summary.explanation).toBe(
      'Estimation d’IRCC du temps restant avant une décision finale pour les demandes reçues en octobre 2026.'
    );
    expect(dataAsOfLine(estimate(), '2026-12-13', 'fr')).toBe(
      `Données d’IRCC mises à jour le 7\u00a0déc.\u00a02026${NBSP}; dernière vérification aujourd’hui`
    );
    expect(summariseEstimate(estimate({ months_left: 1 }), 'fr').headline).toBe(
      'Environ 1\u00a0mois restant'
    );
    expect(summariseEstimate(estimate({ months_left: 0.4 }), 'fr').headline).toBe(
      'Moins d’un mois restant'
    );
    checkFrench([summary.headline, summary.explanation, summary.asOf]);
  });

  it('every IRCC status reads as French without a verdict', () => {
    const lines = [
      summariseEstimate(estimate({ status: 'need_more_time', months_left: null }), 'fr'),
      summariseEstimate(estimate({ status: 'over_10y', months_left: null }), 'fr'),
      summariseEstimate(
        estimate({ status: null, months_left: null, application_month: null, snapshot_id: null }),
        'fr'
      ),
      summariseEstimate(estimate({ status: null, months_left: null, current_text: null }), 'fr'),
    ].flatMap((s) => [s.headline, s.explanation]);
    expect(lines[0]).toBe('IRCC indique avoir besoin de plus de temps');
    expect(lines[4]).toBe('Environ 6\u00a0mois'); // IRCC's bare "6 months", with "about"
    checkFrench(lines);
    for (const status of ['estimate', 'need_more_time', 'over_10y', 'no_data', null] as const) {
      checkFrench([statusValueText(status, 2, 'fr')]);
    }
  });

  it('freshness phrases', () => {
    const at = (day: string) => describeFreshness(localNoon(day), '2026-12-13', 'live', 'fr')?.text;
    expect(at('2026-12-13')).toBe('dernière vérification aujourd’hui');
    expect(at('2026-12-12')).toBe('dernière vérification hier');
    expect(at('2026-12-10')).toBe('dernière vérification il y a 3\u00a0jours');
    expect(at('2026-11-01')).toBe('aucune vérification depuis le 1er\u00a0nov.\u00a02026');
    expect(describeFreshness(null, '2026-12-13', 'archive', 'fr')?.text).toBe(
      'copie archivée, pas encore comparée au fichier actuel d’IRCC'
    );
  });

  it('finalised application', () => {
    checkFrench([
      finalisedApplicationText('ecopr', 'fr'),
      finalisedApplicationText('pr_card', 'fr'),
      finalisedApplicationText('pr_card', 'fr', 'statistics'),
    ]);
    expect(finalisedApplicationText('pr_card', 'fr')).toMatch(
      /^Votre chronologie contient votre carte RP/
    );
  });
});

describe('how IRCC’s estimate has moved (French)', () => {
  it('first and latest estimate, and the people ahead', () => {
    const trend = cohortTrend(cec, '2026-04-01', 'cec', 'fr')!;
    expect(trend.moved).toEqual([
      'En mai 2026 (la plus ancienne mise à jour d’IRCC conservée ici), IRCC estimait le temps restant à environ 6\u00a0mois pour les demandes reçues en avril 2026.',
      `En décembre 2026, IRCC estime le temps restant à environ 1\u00a0mois.`,
      `Personnes devant les demandes de ce mois${NBSP}: environ 60${NNBSP}900 en mai 2026, environ 11${NNBSP}000 en décembre 2026.`,
    ]);
    expect(trend.monthLabel).toBe('avril 2026');
    expect(trend.monthsChart[0].label).toBe('mai\u00a0’26');
    expect(trend.monthsChart[0].valueText).toBe('environ 6\u00a0mois restants');
    expect(trend.rows[0].valueText).toBe('environ 1\u00a0mois restant');
    checkFrench([
      ...trend.moved,
      ...trend.repeats,
      trend.sourceNote,
      trend.monthsChartLabel,
      trend.peopleChartLabel,
      ...trend.rows.map((r) => `${r.label} ${r.valueText} ${r.detail ?? ''}`),
    ]);
  });

  it('repeats, the same estimate, and the Home line', () => {
    const identical = cohortTrend(
      [cec[0], { ...cec[0], snapshot_id: 9, source_last_updated: '2026-06-08' }],
      '2026-04-01',
      'cec',
      'fr'
    )!;
    expect(identical.repeats).toEqual([
      'La mise à jour d’IRCC du 8\u00a0juin\u00a02026 reprend les chiffres de celle du 12\u00a0mai\u00a02026.',
    ]);
    expect(identical.moved[1]).toBe(
      `En juin 2026, IRCC donne la même estimation${NBSP}: environ 6\u00a0mois.`
    );

    const home = homeTrendLine(cec, '2026-04-01', 'cec', 'fr');
    expect(home).toBe(
      `Pour les demandes reçues en avril 2026, la plus ancienne mise à jour d’IRCC conservée ici (publiée en mai 2026) indiquait${NBSP}: environ 6${NBSP}mois restants.`
    );
    checkFrench([...identical.moved, ...identical.repeats, home]);
  });

  it('a month with no estimate and an unrecognised IRCC text', () => {
    const pts = [
      {
        ...cec[0],
        status: 'need_more_time' as const,
        months_left: null,
        raw_text: 'Need more time',
      },
      { ...cec[1], raw_text: 'Odd wording', months_left: 5 },
    ];
    const trend = cohortTrend(pts, '2026-04-01', 'cec', 'fr')!;
    expect(trend.moved[0]).toMatch(/IRCC ne donnait aucune estimation/);
    // Unrecognised wording: rebuilt from the number, never left in English
    expect(trend.moved[1]).toBe(
      'En juin 2026, IRCC estime le temps restant à environ 5\u00a0mois.'
    );
    checkFrench(trend.moved);
  });

  it('applying-today history', () => {
    const history = [
      { ...cec[0], status: null, months_left: null, current_text: '6 months', current_months: 6 },
      {
        ...cec[4],
        status: null,
        months_left: null,
        current_text: 'About 7 months',
        current_months: 7,
      },
    ];
    const summary = summariseHistory(history, null, 'fr')!;
    expect(summary.sentence).toBe(
      `Estimation d’IRCC pour une demande présentée aujourd’hui${NBSP}: environ 6\u00a0mois le 12\u00a0mai\u00a02026, environ 7\u00a0mois le 7\u00a0déc.\u00a02026.`
    );
    checkFrench([summary.sentence, summary.description, summary.accessibilityLabel]);
  });

  it('history rows for an application month continue in lower case after the colon', () => {
    const summary = summariseHistory(
      [{ ...cec[0], current_text: '6 months', current_months: 6 }],
      '2026-04-01',
      'fr'
    )!;
    expect(summary.items[0].detail).toMatch(new RegExp(`aujourd’hui${NBSP}: environ 6\u00a0mois$`));
    checkFrench(summary.items.map((i) => i.detail));
  });
});

describe('community statistics (French)', () => {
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

  it('the pooled figure', () => {
    const summary = describeCommunityQuarter(quarter, 'cec', 'fr');
    expect(summary.headline).toBe(
      `juill.–sept.\u00a02026, personnes du programme «${NBSP}Catégorie de l’expérience canadienne${NBSP}» ayant partagé leurs dates${NBSP}: médiane de 41\u00a0jours (12\u00a0personnes)`
    );
    expect(summary.detail).toBe(
      `Ne compte que les personnes qui ont commencé cette étape en juill.–sept.\u00a02026 et l’ont déjà terminée${NBSP}: le chiffre penche donc vers des durées plus courtes que celles que l’étape peut prendre. La moitié a pris de 33 à 52\u00a0jours.`
    );
    const one = describeCommunityQuarter(
      { ...quarter, count: 1, median_days: 1 },
      'spousal-canada',
      'fr'
    );
    expect(one.headline).toMatch(
      /personnes du programme «\u00a0Époux ou conjoint \(vivant au Canada\)\u00a0» ayant partagé.*médiane de 1\u00a0jour \(1\u00a0personne\)$/
    );
    checkFrench([summary.headline, summary.detail, one.headline]);
  });

  it('program names', () => {
    expect(getProgramLabel('pnp-ee', 'fr')).toBe('Candidat d’une province (par Entrée express)');
    expect(getProgramLabel('pnp-ee', 'en')).toBe('Provincial Nominee (through Express Entry)');
    expect(programOptions('fr').map((p) => p.label)).toContain(
      'Catégorie de l’expérience canadienne'
    );
  });

  it('milestones inside a sentence', () => {
    expect(getMilestoneNameInSentence('pr_card', 'fr')).toBe('carte RP');
    expect(getMilestoneNameInSentence('ecopr', 'fr')).toBe('CRP électronique');
    expect(getMilestoneNameInSentence('aor', 'fr')).toBe('AR');
    expect(getMilestoneNameInSentence('pr_card', 'en')).toBe('PR card');
  });
});

describe('PR card figure (French)', () => {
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

  it('gives the figure once, with the caveat about the two numbers', () => {
    const summary = summariseOfficialStep(step(), 20, '2026-12-13', 'fr');
    expect(summary.valueText).toBe('37\u00a0jours');
    // The card shows both numbers; no sentence repeats them
    expect(summary).not.toHaveProperty('comparison');
    expect(summary.caveat).toMatch(/^IRCC ne précise pas/);
    expect(
      summariseOfficialStep(
        step({ days: null, raw_text: 'Not enough data' }),
        20,
        '2026-12-13',
        'fr'
      ).valueText
    ).toBe('Données insuffisantes');
    expect(officialStepSentence(step({ days: null, raw_text: 'Not enough data' }), 'fr')).toBe(
      `IRCC ne publie pas de chiffre pour une première carte RP en ce moment${NBSP}; il indique «${NBSP}Données insuffisantes${NBSP}» (mis à jour par IRCC le 9\u00a0déc.\u00a02026).`
    );
    checkFrench([summary.label, summary.caveat, summary.updatedLine]);
  });

  it('over time', () => {
    const points: OfficialStepHistoryPoint[] = [
      {
        step: 'ecopr_to_pr_card',
        days: 72,
        raw_text: '72 days',
        source_last_updated: '2025-12-01',
        origin: 'archive',
      },
      {
        step: 'ecopr_to_pr_card',
        days: 37,
        raw_text: '37 days',
        source_last_updated: '2026-12-09',
        origin: 'live',
      },
    ] as OfficialStepHistoryPoint[];
    const trend = stepTrend(points, 'ecopr_to_pr_card', 'fr')!;
    expect(trend.sentence).toBe(
      'IRCC indiquait 72\u00a0jours en décembre 2025 et 37\u00a0jours lors de sa mise à jour du 9\u00a0déc.\u00a02026.'
    );
    checkFrench([trend.sentence, trend.chartLabel, trend.sourceNote]);
  });

  it('elides "de" before a month starting with a vowel in the chart label', () => {
    const points = [
      {
        step: 'ecopr_to_pr_card',
        days: 72,
        raw_text: '72 days',
        source_last_updated: '2026-04-01',
      },
      {
        step: 'ecopr_to_pr_card',
        days: 37,
        raw_text: '37 days',
        source_last_updated: '2026-12-09',
      },
    ] as OfficialStepHistoryPoint[];
    const trend = stepTrend(points, 'ecopr_to_pr_card', 'fr')!;
    expect(trend.chartLabel).toMatch(/un point par mois, d’avr\.\u00a02026 à déc\.\u00a02026\./);
    expect(stepTrend(points, 'ecopr_to_pr_card', 'en')!.chartLabel).toMatch(
      /one point per month, Apr 2026 to Dec 2026\./
    );
    checkFrench([trend.sentence, trend.chartLabel]);
  });
});

describe('forms (French)', () => {
  it('validation messages', () => {
    const result = validateApplicationForm(
      { program: 'cec', region: 'roc', receivedDate: '2026-10-15', statsOptIn: null },
      '2026-12-13',
      'fr'
    );
    expect(result).toEqual({
      ok: false,
      title: 'Indiquez si vous partagez vos dates',
      message: `Sous «${NBSP}Statistiques de la communauté${NBSP}», choisissez «${NBSP}Oui, inclure mes dates${NBSP}» ou «${NBSP}Non, les exclure${NBSP}». Vous pourrez changer ce choix plus tard.`,
    });
  });
});
