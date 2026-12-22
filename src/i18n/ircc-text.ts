/**
 * IRCC's own phrases (its English processing-time files) shown in the app's
 * language.
 *
 * The server stores IRCC's English text as published ("About 1 month left",
 * "6 months", "About 48,200 people ahead of you", "37 days", "Not enough
 * data"). That text is never machine-translated. In English it is shown as
 * is. In French it is rebuilt from its structure: IRCC writes these values
 * with a small, fixed grammar (the same one the server's parser accepts,
 * server/src/ircc/parse.ts): an optional "about" / "less than" / "more than",
 * a number and a unit, optionally "left"; or a people count "ahead of you" /
 * "waiting"; or one of a few fixed sentences. Anything else is shown in
 * IRCC's English, as published, rather than guessed at.
 */
import { lowerFirst, tp, t, upperFirst } from './index';
import type { Language } from './core';

export type IrccQualifier = 'exact' | 'about' | 'less_than' | 'more_than';
export type IrccUnit = 'day' | 'week' | 'month' | 'year';

export interface IrccDuration {
  qualifier: IrccQualifier;
  amount: number;
  unit: IrccUnit;
  /** "... left": a time remaining */
  left: boolean;
}

export interface IrccPeople {
  qualifier: 'exact' | 'about' | 'less_than';
  count: number;
  /** "ahead of you", "waiting", or a bare count ("About 48,200 people") */
  kind: 'ahead' | 'waiting' | 'count';
}

const QUALIFIERS: Record<string, IrccQualifier> = {
  about: 'about',
  'less than': 'less_than',
  'more than': 'more_than',
};

const toNumber = (digits: string): number | null => {
  const n = Number(digits.replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
};

/** "About 1 month left", "6 months", "More than 10 years", "37 days" */
export function parseIrccDuration(text: string | null | undefined): IrccDuration | null {
  if (!text) return null;
  const m =
    /^(about|less than|more than)?\s*([\d,.]+)\s+(days?|weeks?|months?|years?)(\s+left)?\.?$/i.exec(
      text.replace(/\s+/g, ' ').trim()
    );
  if (!m) return null;
  const amount = toNumber(m[2]);
  if (amount === null) return null;
  return {
    qualifier: m[1] ? QUALIFIERS[m[1].toLowerCase()] : 'exact',
    amount,
    unit: m[3].toLowerCase().replace(/s$/, '') as IrccUnit,
    left: Boolean(m[4]),
  };
}

/** "About 48,200 people ahead of you", "Less than 100 people ahead of you", "About 48,200 people waiting" */
export function parseIrccPeople(text: string | null | undefined): IrccPeople | null {
  if (!text) return null;
  const m =
    /^(about|less than)?\s*([\d,]+)\s+(?:people|persons?)(?:\s+(ahead of you|waiting))?\.?$/i.exec(
      text.replace(/\s+/g, ' ').trim()
    );
  if (!m) return null;
  const count = toNumber(m[2]);
  if (count === null) return null;
  const kind = m[3]?.toLowerCase();
  return {
    qualifier: m[1] ? (QUALIFIERS[m[1].toLowerCase()] as IrccPeople['qualifier']) : 'exact',
    count,
    kind: kind === 'waiting' ? 'waiting' : kind ? 'ahead' : 'count',
  };
}

const UNIT_KEYS = {
  day: 'ircc.days',
  week: 'ircc.weeks',
  month: 'ircc.months',
  year: 'ircc.years',
} as const;

const LESS_THAN_ONE_KEYS = {
  day: 'ircc.lessThanOneDay',
  week: 'ircc.lessThanOneWeek',
  month: 'ircc.lessThanOneMonth',
  year: 'ircc.lessThanOneYear',
} as const;

/**
 * IRCC's estimates are approximate, and IRCC writes the same kind of figure
 * both as "6 months" and as "About 6 months": the app always says "about"
 * ("environ") for months and years. Days (the PR card's "37 days") are kept
 * as published. Never doubled: "About 6 months" stays as it is.
 */
export function approximate(duration: IrccDuration): IrccDuration {
  return duration.qualifier === 'exact' && duration.unit !== 'day'
    ? { ...duration, qualifier: 'about' }
    : duration;
}

/** A duration in words, lower case: "environ 1 mois restant", "6 mois", "plus de 10 ans" */
export function durationText(duration: IrccDuration, language: Language): string {
  const { qualifier, amount, unit, left } = duration;
  let text: string;
  if (qualifier === 'less_than' && amount === 1) {
    text = t(LESS_THAN_ONE_KEYS[unit], undefined, language);
  } else {
    const value = tp(UNIT_KEYS[unit], amount, undefined, language);
    text =
      qualifier === 'about'
        ? t('ircc.about', { value }, language)
        : qualifier === 'less_than'
          ? t('ircc.lessThan', { value }, language)
          : qualifier === 'more_than'
            ? t('ircc.moreThan', { value }, language)
            : value;
  }
  return left ? tp('ircc.left', amount, { value: text }, language) : text;
}

/** A people count in words, lower case: "environ 48 200 personnes devant vous" */
export function peopleText(people: IrccPeople, language: Language): string {
  const key =
    people.kind === 'waiting'
      ? 'ircc.peopleWaiting'
      : people.kind === 'ahead'
        ? 'ircc.peopleAhead'
        : 'ircc.people';
  const value = tp(key, people.count, undefined, language);
  if (people.qualifier === 'about') return t('ircc.about', { value }, language);
  if (people.qualifier === 'less_than') return t('ircc.lessThan', { value }, language);
  return value;
}

const FIXED_PHRASES: {
  pattern: RegExp;
  key: 'ircc.needMoreTime' | 'ircc.notEnoughData' | 'ircc.noData';
}[] = [
  {
    pattern: /^(?:we )?need more time(?: to process (?:your|these) applications?)?\.?$/i,
    key: 'ircc.needMoreTime',
  },
  { pattern: /^not enough data\.?$/i, key: 'ircc.notEnoughData' },
  { pattern: /^no data available\.?$/i, key: 'ircc.noData' },
];

/**
 * One of IRCC's values in the given language. English: IRCC's text exactly
 * as published. French: rebuilt from its structure, starting with a capital
 * like IRCC's own text ("Environ 6 mois"); IRCC's English when the text does
 * not follow a known pattern. Null for null.
 */
export function irccText(text: string | null | undefined, language: Language): string | null {
  if (text === null || text === undefined) return null;
  if (language === 'en') return text;
  const trimmed = text.replace(/\s+/g, ' ').trim();
  const duration = parseIrccDuration(trimmed);
  if (duration) return upperFirst(durationText(duration, language));
  const people = parseIrccPeople(trimmed);
  if (people) return upperFirst(peopleText(people, language));
  const fixed = FIXED_PHRASES.find((phrase) => phrase.pattern.test(trimmed));
  if (fixed) return t(fixed.key, undefined, language);
  return text;
}

/** irccText for the middle of a sentence ("about 6 months", "environ 6 mois"). */
export function irccTextInSentence(text: string, language: Language): string {
  const shown = irccText(text, language) ?? text;
  // A French fallback (IRCC's English) is left as published
  return shown === text && language === 'fr' ? text : lowerFirst(shown);
}

/**
 * A value shown after a label's colon ("Applying today: …"): as given in
 * English; in lower case in French ("… : environ 6 mois"), except IRCC's own
 * English text (`published`), kept exactly as published when it could not be
 * translated.
 */
export function valueAfterLabel(
  value: string,
  published: string | null | undefined,
  language: Language
): string {
  return language === 'en' || value === published ? value : lowerFirst(value);
}
