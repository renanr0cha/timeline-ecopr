import { DICTIONARIES, Plural, t, tp } from '../../src/i18n';
import { en } from '../../src/i18n/messages/en';
import { fr, frenchSpacing } from '../../src/i18n/messages/fr';

const NBSP = ' ';

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const forms = (value: string | Plural) =>
  typeof value === 'string' ? [value] : [value.one, value.other];
const entries = (dictionary: Record<string, string | Plural>) =>
  Object.entries(dictionary).flatMap(([key, value]) =>
    forms(value).map((text) => [key, text] as const)
  );

describe('dictionaries', () => {
  it('French has exactly the English keys', () => {
    expect(Object.keys(fr).sort()).toEqual(Object.keys(en).sort());
  });

  it('every message has the same shape (text or one/other) in both languages', () => {
    for (const key of Object.keys(en) as (keyof typeof en)[]) {
      expect([key, typeof fr[key]]).toEqual([key, typeof en[key]]);
      if (typeof en[key] !== 'string') {
        expect(Object.keys(fr[key] as Plural).sort()).toEqual(['one', 'other']);
      }
    }
  });

  it('every message uses the same placeholders in both languages', () => {
    for (const key of Object.keys(en) as (keyof typeof en)[]) {
      const english = forms(en[key]).map(placeholders);
      const french = forms(fr[key]).map(placeholders);
      // Each form may drop {count} (e.g. "mois" vs "1\u00a0mois"), but not other names
      const names = (lists: string[][]) => [...new Set(lists.flat())].sort();
      expect([key, names(french)]).toEqual([key, names(english)]);
    }
  });

  it('no message is empty', () => {
    for (const [key, text] of [...entries(en), ...entries(fr)]) {
      expect([key, text.trim().length > 0]).toEqual([key, true]);
    }
  });

  it('French punctuation: a no-break space before : ; ? ! » and after «, never a plain one', () => {
    for (const [key, text] of entries(fr)) {
      expect([key, / [:;?!»]/.test(text)]).toEqual([key, false]);
      expect([key, /[^\u00a0\s{][;?!»]/.test(text)]).toEqual([key, false]);
      expect([key, /«[^\u00a0]/.test(text)]).toEqual([key, false]);
      // Typographic apostrophe
      expect([key, /[A-Za-zÀ-ÿ]'[A-Za-zÀ-ÿ]/.test(text)]).toEqual([key, false]);
    }
  });

  it('frenchSpacing adds the no-break spaces and leaves "0:45" alone', () => {
    expect(frenchSpacing('Mois : 6; oui? « texte »')).toBe(
      `Mois${NBSP}: 6${NBSP}; oui${NBSP}? «${NBSP}texte${NBSP}»`
    );
    expect(frenchSpacing('dans 0:45.')).toBe('dans 0:45.');
  });

  it('frenchSpacing keeps a number with the word it counts, and "la RP", on one line', () => {
    expect(frenchSpacing('({count} personnes), de {p25} à {p75} jours')).toBe(
      `({count}${NBSP}personnes), de {p25} à {p75}${NBSP}jours`
    );
    expect(frenchSpacing('vers la RP est')).toBe(`vers la${NBSP}RP est`);
    // Other placeholders are left alone
    expect(frenchSpacing('{month} et {value} restants')).toBe('{month} et {value} restants');
    expect(tp('community.quarter.headline', 12, { median: '37 jours' }, 'fr')).toMatch(
      new RegExp(`\\(12${NBSP}personnes\\)$`)
    );
    expect(tp('units.days', 37, undefined, 'fr')).toBe(`37${NBSP}jours`);
  });

  it('keeps IRCC and the app names out of translation, uses the glossary terms', () => {
    const all = entries(fr)
      .map(([, text]) => text.replace(/\{\w+\}/g, ''))
      .join('\n');
    expect(all).not.toMatch(/\b(e-?mail|eCOPR|PR card|Settings|Timeline)\b/);
    expect(all).toMatch(/courriel/);
    expect(all).toMatch(/CRP électronique/);
    expect(all).toMatch(/carte RP/);
    expect(t('nav.home', undefined, 'fr')).toBe('Accueil');
    expect(t('nav.statistics', undefined, 'fr')).toBe('Statistiques');
    expect(t('nav.settings', undefined, 'fr')).toBe('Paramètres');
  });

  it('the dictionaries table holds both languages', () => {
    expect(DICTIONARIES.en).toBe(en);
    expect(DICTIONARIES.fr).toBe(fr);
  });

  it('fills placeholders, formats numbers, leaves unknown ones', () => {
    expect(t('settings.version', { version: '1.2.0' }, 'fr')).toBe('Version 1.2.0');
    expect(tp('common.peopleAhead', 60900, undefined, 'en')).toBe('About 60,900 people ahead');
    expect(tp('common.peopleAhead', 60900, undefined, 'fr')).toBe(
      'Environ 60 900\u00a0personnes devant vous'
    );
    expect(t('confirm.intro', { minutes: 15 }, 'en')).toContain('{email}');
  });
});

describe('neutral wording about the user’s wait (both languages)', () => {
  /** Verdicts, comparisons with others, reassurance and predictions */
  const NOT_ALLOWED_EN =
    /\b(late|early|delay\w*|behind|overdue|slow\w*|fast\w*|longer than|shorter than|most (people|users)|usual\w*|normal\w*|past the|common|problem|worr\w*|should|will be|expect\w*|predict\w*)\b/i;
  const NOT_ALLOWED_FR =
    /(^|[^\p{L}])(retard\p{L}*|en avance|lente?s?|rapides?|plus longtemps que|moins longtemps que|la plupart|(?:fourchette|délai|durée|attente)s? habituel\p{L}*|normal\p{L}*|dépass\p{L}*|fréquent\p{L}*|problème|inquiét\p{L}*|devrai\p{L}*|sera|seront|prévoi\p{L}*|prédi\p{L}*)(?![\p{L}])/iu;
  const covered = (key: string) =>
    key.startsWith('currentStep.') ||
    key.startsWith('estimate.headline.') ||
    key.startsWith('estimate.explanation.');

  it('covers the current step card and IRCC’s “needs more time” headline and explanations', () => {
    const keys = Object.keys(en).filter(covered);
    expect(keys).toEqual(
      expect.arrayContaining([
        'currentStep.figures',
        'estimate.headline.needMoreTime',
        'estimate.explanation.needMoreTime.month',
        'estimate.explanation.needMoreTime.noMonth',
      ])
    );
    expect(keys.filter((key) => key.startsWith('currentStep.verdict'))).toEqual([]);
  });

  it('has no verdict, comparison or reassurance in English', () => {
    for (const [key, text] of entries(en).filter(([key]) => covered(key))) {
      expect([key, text]).not.toEqual([key, expect.stringMatching(NOT_ALLOWED_EN)]);
    }
  });

  it('has no verdict, comparison or reassurance in French', () => {
    for (const [key, text] of entries(fr).filter(([key]) => covered(key))) {
      expect([key, text]).not.toEqual([key, expect.stringMatching(NOT_ALLOWED_FR)]);
    }
  });

  it('uses IRCC’s own framing when it gives no estimate', () => {
    expect(en['estimate.headline.needMoreTime']).toBe('IRCC says it needs more time');
    expect(fr['estimate.headline.needMoreTime']).toBe('IRCC indique avoir besoin de plus de temps');
  });
});
