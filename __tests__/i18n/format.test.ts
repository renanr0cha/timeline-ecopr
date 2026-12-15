import { tp } from '../../src/i18n';
import {
  fallbackPluralCategory,
  formatDay,
  formatNumber,
  monthList,
  pluralCategory,
  resetPluralRulesCache,
  withFrenchDe,
} from '../../src/i18n/format';
import {
  formatDisplayDate,
  formatMonthRange,
  formatMonthYear,
  formatMonthYearCompact,
  formatMonthYearLong,
} from '../../src/utils/dates';

const NNBSP = ' ';

describe('numbers', () => {
  it('groups thousands with "," in English and a narrow no-break space in French', () => {
    expect(formatNumber(60900, 'en')).toBe('60,900');
    expect(formatNumber(60900, 'fr')).toBe(`60${NNBSP}900`);
    expect(formatNumber(1234567, 'fr')).toBe(`1${NNBSP}234${NNBSP}567`);
    expect(formatNumber(999, 'fr')).toBe('999');
    expect(formatNumber(1000, 'fr')).toBe(`1${NNBSP}000`);
  });

  it('writes decimals with "." in English and "," in French', () => {
    expect(formatNumber(1.5, 'en')).toBe('1.5');
    expect(formatNumber(1.5, 'fr')).toBe('1,5');
    expect(formatNumber(-2.25, 'fr', 2)).toBe('-2,25');
  });
});

describe('plurals', () => {
  const cases: [number, 'en' | 'fr', string][] = [
    [0, 'en', '0 days'],
    [1, 'en', '1 day'],
    [2, 'en', '2 days'],
    // French: 0 and 1 are singular
    [0, 'fr', '0\u00a0jour'],
    [1, 'fr', '1\u00a0jour'],
    [2, 'fr', '2\u00a0jours'],
    [1000, 'fr', `1${NNBSP}000\u00a0jours`],
  ];

  it.each(cases)('%i in %s', (count, language, expected) => {
    expect(tp('units.days', count, undefined, language)).toBe(expected);
  });

  it('French agrees "restant(s)" while "mois" stays the same', () => {
    expect(tp('estimate.headline.about', 1, undefined, 'fr')).toBe('Environ 1\u00a0mois restant');
    expect(tp('estimate.headline.about', 2, undefined, 'fr')).toBe('Environ 2\u00a0mois restants');
    expect(tp('estimate.headline.about', 0, undefined, 'fr')).toBe('Environ 0\u00a0mois restant');
    expect(tp('estimate.headline.about', 1, undefined, 'en')).toBe('About 1 month left');
    expect(tp('estimate.headline.about', 2, undefined, 'en')).toBe('About 2 months left');
  });

  it('the built-in rules match CLDR for English and French', () => {
    expect([0, 1, 1.5, 2].map((n) => fallbackPluralCategory(n, 'en'))).toEqual([
      'other',
      'one',
      'other',
      'other',
    ]);
    expect([0, 1, 1.5, 2].map((n) => fallbackPluralCategory(n, 'fr'))).toEqual([
      'one',
      'one',
      'one',
      'other',
    ]);
  });

  it('works the same without Intl.PluralRules (Hermes builds without it)', () => {
    const original = Intl.PluralRules;
    try {
      // @ts-expect-error simulate an engine without Intl.PluralRules
      delete Intl.PluralRules;
      resetPluralRulesCache();
      for (const [count, language, expected] of cases) {
        expect(tp('units.days', count, undefined, language)).toBe(expected);
      }
      expect(pluralCategory(0, 'fr')).toBe('one');
      expect(pluralCategory(0, 'en')).toBe('other');
    } finally {
      Object.defineProperty(Intl, 'PluralRules', {
        value: original,
        writable: true,
        configurable: true,
      });
      resetPluralRulesCache();
    }
  });
});

describe('dates', () => {
  it('formats days in each language, never through new Date("YYYY-MM-DD")', () => {
    expect(formatDisplayDate('2026-05-12', 'en')).toBe('May 12, 2026');
    expect(formatDisplayDate('2026-05-12', 'fr')).toBe('12\u00a0mai\u00a02026');
    expect(formatDisplayDate('2026-05-01', 'fr')).toBe('1er\u00a0mai\u00a02026');
    expect(formatDisplayDate('2026-12-07', 'fr')).toBe('7\u00a0déc.\u00a02026');
    expect(formatDisplayDate('2026-07-31T23:30:00.000Z', 'fr')).toBe('31\u00a0juill.\u00a02026');
    expect(formatDay(2026, 2, 1, 'fr', 'long')).toBe('1er février 2026');
  });

  it('formats months in each language', () => {
    expect(formatMonthYear('2026-04-01', 'en')).toBe('Apr 2026');
    expect(formatMonthYear('2026-04-01', 'fr')).toBe('avr.\u00a02026');
    expect(formatMonthYearLong('2026-04-01', 'en')).toBe('April 2026');
    expect(formatMonthYearLong('2026-04-01', 'fr')).toBe('avril 2026');
    expect(formatMonthYearLong('2026-08-01', 'fr')).toBe('août 2026');
    expect(formatMonthYearCompact('2026-12-01', 'en')).toBe("Dec '26");
    // As short as the English "Dec '26"
    expect(formatMonthYearCompact('2026-12-01', 'fr')).toBe('déc.\u00a0’26');
    expect(formatMonthYearCompact('2026-05-01', 'fr')).toBe('mai\u00a0’26');
    expect(formatMonthYearCompact('2027-07-01', 'fr')).toBe('juill.\u00a0’27');
  });

  it('formats quarters', () => {
    expect(formatMonthRange('2026-07-01', '2026-09-01', 'en')).toBe('Jul–Sep 2026');
    expect(formatMonthRange('2026-07-01', '2026-09-01', 'fr')).toBe('juill.–sept.\u00a02026');
    expect(formatMonthRange('2026-11-01', '2027-01-01', 'fr')).toBe(
      'nov.\u00a02026–janv.\u00a02027'
    );
  });

  it('is independent of the time zone', () => {
    // Dates are parsed from their digits; no UTC/local shift can move the day
    expect(formatDisplayDate('2026-01-01', 'fr')).toBe('1er\u00a0janv.\u00a02026');
    expect(formatDisplayDate('2026-12-31', 'en')).toBe('Dec 31, 2026');
  });
});

describe('withFrenchDe and monthList', () => {
  it('elides French "de" before a vowel or mute h, and leaves English alone', () => {
    expect(withFrenchDe('avr. 2026', 'fr')).toBe('d’avr. 2026');
    expect(withFrenchDe('août 2026', 'fr')).toBe('d’août 2026');
    expect(withFrenchDe('octobre 2026', 'fr')).toBe('d’octobre 2026');
    expect(withFrenchDe('déc. 2025', 'fr')).toBe('de déc. 2025');
    expect(withFrenchDe('2026', 'fr')).toBe('de 2026');
    expect(withFrenchDe('Apr 2026', 'en')).toBe('Apr 2026');
  });

  it('lists months with "and" / "et en"', () => {
    expect(monthList(['Aug 2026'], 'en')).toBe('Aug 2026');
    expect(monthList(['Aug 2026', 'Sep 2026', 'Dec 2026'], 'en')).toBe(
      'Aug 2026, Sep 2026 and Dec 2026'
    );
    expect(monthList(['août 2026', 'déc. 2026'], 'fr')).toBe('août 2026 et en déc. 2026');
  });
});
