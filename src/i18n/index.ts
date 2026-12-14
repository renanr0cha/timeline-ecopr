/**
 * The app's translations: `t(key, params)` for a message, `tp(key, count,
 * params)` for a message that depends on a count. Dictionaries are typed
 * TypeScript objects (messages/en.ts, messages/fr.ts); the French one must
 * have exactly the English keys.
 *
 * Placeholders are `{name}`. Numbers passed as parameters are formatted for
 * the language ("60,900" / "60 900"); pass a string to print it as is (years).
 *
 * Sentences are whole templates per language. Never build a sentence by
 * gluing translated fragments together: word order and agreement differ.
 */
import { getLanguage, Language } from './core';
import { formatNumber, pluralCategory } from './format';
import { en } from './messages/en';
import { fr } from './messages/fr';
import type { Dictionary, Params, PluralKey, TextKey } from './types';

export { getLanguage, localeTag, setLanguage, subscribeLanguage } from './core';
export type { Language } from './core';
export type { Dictionary, MessageKey, Params, Plural, PluralKey, TextKey } from './types';

export const DICTIONARIES: Readonly<Record<Language, Dictionary>> = { en, fr };

/** Replace `{name}` placeholders; unknown names are left as they are. */
export function interpolate(template: string, params: Params | undefined, language: Language) {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    if (value === null || value === undefined) return match;
    return typeof value === 'number' ? formatNumber(value, language) : value;
  });
}

/** A message in the current language (or `language`). */
export function t(key: TextKey, params?: Params, language: Language = getLanguage()): string {
  return interpolate(DICTIONARIES[language][key] as string, params, language);
}

/** A count-dependent message; `{count}` is the formatted count. */
export function tp(
  key: PluralKey,
  count: number,
  params?: Params,
  language: Language = getLanguage()
): string {
  const forms = DICTIONARIES[language][key] as { one: string; other: string };
  return interpolate(forms[pluralCategory(count, language)], { count, ...params }, language);
}

/** Upper-case the first letter (sentence start). */
export const upperFirst = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
/** Lower-case the first letter (mid-sentence). */
export const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/**
 * A message split around one placeholder, for styling that value on its own
 * (a bold email address): `[before, after]`. The other placeholders are
 * filled in.
 */
export function tSplit(
  key: TextKey,
  placeholder: string,
  params?: Params,
  language: Language = getLanguage()
): [string, string] {
  const { [placeholder]: _skip, ...rest } = params ?? {};
  const text = t(key, rest, language);
  const marker = `{${placeholder}}`;
  const index = text.indexOf(marker);
  if (index < 0) return [text, ''];
  return [text.slice(0, index), text.slice(index + marker.length)];
}
