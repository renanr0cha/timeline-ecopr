import {
  getProgramGroup,
  getProgramLabel,
  PROGRAM_VALUES,
  regionFigureNote,
} from '../../src/constants/programs';
import { lowerFirstInSentence, t } from '../../src/i18n';
import { describeCommunityQuarter } from '../../src/utils/trends';
import { CommunityQuarter } from '../../src/types';

describe('lowerFirstInSentence', () => {
  it('lowers an ordinary first word', () => {
    expect(lowerFirstInSentence('Through Express Entry', 'en')).toBe('through Express Entry');
    expect(lowerFirstInSentence('Living inside Canada', 'en')).toBe('living inside Canada');
    expect(lowerFirstInSentence('Par Entrée express', 'fr')).toBe('par Entrée express');
  });

  it('keeps proper nouns and acronyms', () => {
    expect(lowerFirstInSentence('Express Entry', 'en')).toBe('Express Entry');
    expect(lowerFirstInSentence('Quebec-selected', 'en')).toBe('Quebec-selected');
    expect(lowerFirstInSentence('Canada', 'en')).toBe('Canada');
    expect(lowerFirstInSentence('Atlantic Immigration Program', 'en')).toBe(
      'Atlantic Immigration Program'
    );
    expect(lowerFirstInSentence('Entrée express', 'fr')).toBe('Entrée express');
    expect(lowerFirstInSentence('Québec', 'fr')).toBe('Québec');
    expect(lowerFirstInSentence('AOR received', 'en')).toBe('AOR received');
  });
});

describe('program names', () => {
  it('tells the two spouse or partner programs apart, in both languages', () => {
    expect(getProgramLabel('spousal-canada', 'en')).toBe(
      'Spouse or partner (living inside Canada)'
    );
    expect(getProgramLabel('spousal-abroad', 'en')).toBe(
      'Spouse or partner (living outside Canada)'
    );
    expect(getProgramLabel('spousal-canada', 'fr')).toBe('Époux ou conjoint (vivant au Canada)');
    expect(getProgramLabel('spousal-abroad', 'fr')).toBe(
      'Époux ou conjoint (vivant à l’extérieur du Canada)'
    );
  });

  it('keeps proper nouns in the provincial nominee names', () => {
    expect(getProgramLabel('pnp-ee', 'en')).toBe('Provincial Nominee (through Express Entry)');
    expect(getProgramLabel('pnp-base', 'en')).toBe(
      'Provincial Nominee (not through Express Entry)'
    );
    expect(getProgramLabel('pnp-ee', 'fr')).toBe('Candidat d’une province (par Entrée express)');
  });

  it('leaves programs with their own name unqualified', () => {
    expect(getProgramLabel('cec', 'en')).toBe('Canadian Experience Class');
  });
});

describe('getProgramGroup', () => {
  const quarter = {
    transition_type: 'ecopr-pr_card',
    quarter: '2026-Q3',
    from_month: '2026-07-01',
    to_month: '2026-09-01',
    count: 12,
    median_days: 41,
    p25_days: 33,
    p75_days: 52,
  } as CommunityQuarter;

  it('names the people in every program, never the name before "users"', () => {
    // The app lists 12 programs (two provincial nominee, two spouse or partner)
    expect(PROGRAM_VALUES).toHaveLength(12);
    const en = PROGRAM_VALUES.map((p) => getProgramGroup(p, 'en'));
    const fr = PROGRAM_VALUES.map((p) => getProgramGroup(p, 'fr'));
    expect(en).toEqual([
      'in the Canadian Experience Class program',
      'in the Federal Skilled Worker program',
      'in the Federal Skilled Trades program',
      'in the Provincial Nominee (through Express Entry) program',
      'in the Provincial Nominee (not through Express Entry) program',
      'in the Quebec Skilled Worker program',
      'in the Atlantic Immigration Program',
      'in the Caregivers program',
      'in the Spouse or partner (living inside Canada) program',
      'in the Spouse or partner (living outside Canada) program',
      'in the Parents or grandparents program',
      'in the "Other program" group',
    ]);
    expect(fr[0]).toBe('du programme « Catégorie de l’expérience canadienne »');
    expect(fr[6]).toBe('du Programme d’immigration au Canada atlantique');
    expect(fr[8]).toBe('du programme «\u00a0Époux ou conjoint (vivant au Canada)\u00a0»');
    expect(fr[11]).toBe('du groupe «\u00a0Autre programme\u00a0»');
    for (const program of PROGRAM_VALUES) {
      for (const language of ['en', 'fr'] as const) {
        const headline = describeCommunityQuarter(quarter, program, language).headline;
        expect(headline).not.toMatch(/\busers\b|utilisateurs/);
        expect(headline).not.toMatch(/program program|programme programme/i);
        const body = t(
          'community.notEnough.body',
          { step: 'P2', min: 5, group: getProgramGroup(program, language) },
          language
        );
        expect(body).not.toMatch(/\busers who started\b|utilisateurs de/);
      }
    }
    expect(
      t(
        'community.notEnough.body',
        { step: 'P2', min: 5, group: getProgramGroup('other', 'en') },
        'en'
      )
    ).toMatch(
      /^P2 times appear once at least 5 people in the "Other program" group who started this step/
    );
  });
});

describe('regionFigureNote', () => {
  it("says which region IRCC's figure is for, only when IRCC splits the program", () => {
    expect(regionFigureNote('roc', 'en')).toBe(
      'IRCC figure for applicants who plan to live outside Quebec'
    );
    expect(regionFigureNote('quebec', 'en')).toBe(
      'IRCC figure for applicants who plan to live in Quebec'
    );
    expect(regionFigureNote('quebec', 'fr')).toBe(
      'Chiffre d’IRCC pour les personnes qui comptent s’établir au Québec'
    );
    expect(regionFigureNote('all', 'en')).toBeNull();
    expect(regionFigureNote(null, 'en')).toBeNull();
    // The program's title no longer carries the region
    expect(getProgramLabel('spousal-abroad', 'en')).not.toMatch(/Quebec/);
  });
});
