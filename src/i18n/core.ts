/**
 * The language the app is shown in, as plain module state (no React, no
 * native modules), so pure helpers such as src/utils/trends.ts can read it and
 * tests can set it. src/i18n/language.ts decides which language that is (the
 * device language or the override chosen in Settings) and keeps it up to date.
 */

export type Language = 'en' | 'fr';

export const LANGUAGES: readonly Language[] = ['en', 'fr'];

let current: Language = 'en';
const listeners = new Set<() => void>();

/** The language the app is shown in right now. */
export function getLanguage(): Language {
  return current;
}

/** Switch the app's language. Subscribers (screens) re-render. */
export function setLanguage(language: Language): void {
  if (language === current) return;
  current = language;
  listeners.forEach((listener) => listener());
}

export function subscribeLanguage(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** BCP 47 tag for a language: Canadian English or Canadian French. */
export function localeTag(language: Language): 'en-CA' | 'fr-CA' {
  return language === 'fr' ? 'fr-CA' : 'en-CA';
}
