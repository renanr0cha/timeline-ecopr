/**
 * Number, plural and calendar formatting for the two languages.
 *
 * Nothing here depends on the JavaScript engine's Intl data. Hermes (the
 * engine in release builds) implements Intl through the platform (Foundation
 * on iOS, ICU via Java on Android), so month names and grouping characters can
 * differ between platforms and OS versions, and Intl.PluralRules is not
 * available in every Hermes build. Month names and the grouping rules are
 * small, so they are written out here: the same output on iOS, Android and in
 * Jest. Intl.PluralRules is used when present and replaced by the CLDR rules
 * for English and French otherwise.
 */
import type { Language } from './core';

/** U+00A0 NO-BREAK SPACE: before French : ; ? ! » and after « */
export const NBSP = '\u00a0';
/** U+202F NARROW NO-BREAK SPACE: French thousands separator */
export const NNBSP = '\u202f';

/**
 * A number for display: "60,900" in English, "60 900" in French (narrow
 * no-break space), decimals with "." or ",". Whole numbers stay whole; other
 * numbers keep at most `maxDecimals` decimals.
 */
export function formatNumber(value: number, language: Language, maxDecimals = 1): string {
  if (!Number.isFinite(value)) return String(value);
  const factor = 10 ** maxDecimals;
  const rounded = Math.round(Math.abs(value) * factor) / factor;
  const [whole, fraction] = String(rounded).split('.');
  const separator = language === 'fr' ? NNBSP : ',';
  // Grouped from 4 digits in both languages, as IRCC writes them ("1 000 personnes")
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, separator);
  const sign = value < 0 && rounded !== 0 ? '-' : '';
  const decimal = language === 'fr' ? ',' : '.';
  return fraction ? `${sign}${grouped}${decimal}${fraction}` : `${sign}${grouped}`;
}

export type PluralCategory = 'one' | 'other';

/**
 * CLDR cardinal rules reduced to the two forms the dictionaries use.
 * English: 1 is singular. French: 0 and 1 (and anything below 2) are
 * singular ("0 jour", "1,5 mois"); CLDR's French "many" (1 000 000 and other
 * exact millions, "de personnes") is not needed here and counts as plural.
 */
export function fallbackPluralCategory(count: number, language: Language): PluralCategory {
  const n = Math.abs(count);
  if (language === 'fr') return Math.floor(n) === 0 || Math.floor(n) === 1 ? 'one' : 'other';
  return n === 1 ? 'one' : 'other';
}

const pluralRulesCache = new Map<Language, Intl.PluralRules | null>();

function pluralRules(language: Language): Intl.PluralRules | null {
  if (!pluralRulesCache.has(language)) {
    let rules: Intl.PluralRules | null = null;
    try {
      if (typeof Intl !== 'undefined' && typeof Intl.PluralRules === 'function') {
        rules = new Intl.PluralRules(language === 'fr' ? 'fr-CA' : 'en-CA');
      }
    } catch {
      rules = null;
    }
    pluralRulesCache.set(language, rules);
  }
  return pluralRulesCache.get(language) ?? null;
}

/** Forget cached Intl.PluralRules objects (tests that remove Intl.PluralRules). */
export function resetPluralRulesCache(): void {
  pluralRulesCache.clear();
}

/** 'one' or 'other' for a count, with Intl.PluralRules when the engine has it. */
export function pluralCategory(count: number, language: Language): PluralCategory {
  const rules = pluralRules(language);
  if (rules) {
    try {
      return rules.select(count) === 'one' ? 'one' : 'other';
    } catch {
      // Fall through to the built-in rules
    }
  }
  return fallbackPluralCategory(count, language);
}

const MONTHS: Record<Language, { long: string[]; short: string[] }> = {
  en: {
    long: [
      'January',
      'February',
      'March',
      'April',
      'May',
      'June',
      'July',
      'August',
      'September',
      'October',
      'November',
      'December',
    ],
    short: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  },
  // Office québécois de la langue française abbreviations; months are lower case
  fr: {
    long: [
      'janvier',
      'février',
      'mars',
      'avril',
      'mai',
      'juin',
      'juillet',
      'août',
      'septembre',
      'octobre',
      'novembre',
      'décembre',
    ],
    short: [
      'janv.',
      'févr.',
      'mars',
      'avr.',
      'mai',
      'juin',
      'juill.',
      'août',
      'sept.',
      'oct.',
      'nov.',
      'déc.',
    ],
  },
};

/**
 * French "de" before a word, elided before a vowel or a mute h: "d’avr.
 * 2026", "d’août 2026", "d’environ 6 mois", but "de déc. 2025". English is
 * returned unchanged: templates whose French reads "{from} à {to}" read
 * "from {from} to {to}" in English, so the "de" comes with the value.
 */
export function withFrenchDe(text: string, language: Language): string {
  if (language !== 'fr') return text;
  return /^[aeiouyàâäéèêëîïôöùûüh]/i.test(text) ? `d’${text}` : `de ${text}`;
}

/**
 * Months as a list after "in" / "en": "Aug 2026, Sep 2026 and Dec 2026",
 * "août 2026, en sept. 2026 et en déc. 2026" (French repeats "en"; the
 * sentence supplies the first one). Takes formatted months.
 */
export function monthList(months: string[], language: Language): string {
  const [comma, and] = language === 'fr' ? [', en ', ' et en '] : [', ', ' and '];
  if (months.length <= 1) return months[0] ?? '';
  return `${months.slice(0, -1).join(comma)}${and}${months[months.length - 1]}`;
}

/** Month name, `month` 1 to 12. */
export function monthName(month: number, language: Language, style: 'long' | 'short'): string {
  return MONTHS[language][style][month - 1] ?? '';
}

/**
 * A calendar day: "Nov 7, 2024" / "7 nov. 2024", "1er mai 2026" (French
 * writes the first of the month as an ordinal). `month` 1 to 12. The short
 * French form is held together with no-break spaces, so "nov." never ends a
 * line.
 */
export function formatDay(
  year: number,
  month: number,
  day: number,
  language: Language,
  style: 'long' | 'short' = 'short'
): string {
  const name = monthName(month, language, style);
  if (language === 'fr') {
    const space = style === 'short' ? NBSP : ' ';
    return `${day === 1 ? '1er' : day}${space}${name}${space}${year}`;
  }
  return `${name} ${day}, ${year}`;
}

/**
 * A month: "Nov 2024" / "nov. 2024", or "November 2024" / "novembre 2024".
 * The short French form has a no-break space, so "avr." and "2026" stay on
 * one line.
 */
export function formatMonth(
  year: number | string,
  month: number,
  language: Language,
  style: 'long' | 'short'
): string {
  const space = language === 'fr' && style === 'short' ? NBSP : ' ';
  return `${monthName(month, language, style)}${space}${year}`;
}
