/**
 * Which language the app is shown in: the device language (French for any
 * fr-* locale, English for everything else), unless the user picked English
 * or French in Settings. The choice is saved in AsyncStorage and applied at
 * once: every screen that calls useLanguage() re-renders.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Localization from 'expo-localization';
import { useEffect, useSyncExternalStore } from 'react';

import { logger } from '../lib/logger';
import { getLanguage, Language, setLanguage, subscribeLanguage } from './core';

/** 'system' follows the device; 'en' / 'fr' is the user's override */
export type LanguagePreference = 'system' | Language;

export const LANGUAGE_PREFERENCES: readonly LanguagePreference[] = ['system', 'en', 'fr'];

export const LANGUAGE_STORAGE_KEY = 'app.language';

/** The language for the device's preferred locales: French for fr, fr-CA, fr-FR... */
export function deviceLanguage(
  locales:
    readonly { languageCode?: string | null; languageTag?: string | null }[] | null | undefined
): Language {
  const first = locales?.[0];
  const code = (first?.languageCode ?? first?.languageTag ?? '').toLowerCase();
  return code === 'fr' || code.startsWith('fr-') || code.startsWith('fr_') ? 'fr' : 'en';
}

/** The language to show for a saved preference and the device's locales. */
export function resolveLanguage(
  preference: LanguagePreference,
  locales: Parameters<typeof deviceLanguage>[0]
): Language {
  return preference === 'system' ? deviceLanguage(locales) : preference;
}

/** A stored value as a preference; anything unknown means 'system'. */
export function parsePreference(value: string | null | undefined): LanguagePreference {
  return value === 'en' || value === 'fr' ? value : 'system';
}

function readDeviceLocales() {
  try {
    return Localization.getLocales();
  } catch {
    return [];
  }
}

let preference: LanguagePreference = 'system';
const preferenceListeners = new Set<() => void>();

function apply() {
  setLanguage(resolveLanguage(preference, readDeviceLocales()));
}

// Start in the device language, before anything renders
apply();

export const languagePreference = {
  get(): LanguagePreference {
    return preference;
  },

  subscribe(listener: () => void): () => void {
    preferenceListeners.add(listener);
    return () => {
      preferenceListeners.delete(listener);
    };
  },

  /** Load the saved choice at start-up. A storage failure keeps the device language. */
  async load(): Promise<void> {
    try {
      const stored = await AsyncStorage.getItem(LANGUAGE_STORAGE_KEY);
      preference = parsePreference(stored);
    } catch (error) {
      logger.warn('Could not read the language setting', { error });
    }
    apply();
    preferenceListeners.forEach((listener) => listener());
  },

  /** Change the language now and save the choice (best effort). */
  async set(next: LanguagePreference): Promise<void> {
    preference = next;
    apply();
    preferenceListeners.forEach((listener) => listener());
    try {
      if (next === 'system') await AsyncStorage.removeItem(LANGUAGE_STORAGE_KEY);
      else await AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, next);
    } catch (error) {
      logger.warn('Could not save the language setting', { error });
    }
  },

  /** Re-read the device language (it can change while the app runs). */
  refreshDevice(): void {
    apply();
  },
};

/** The language the app is shown in; the component re-renders when it changes. */
export function useLanguage(): Language {
  return useSyncExternalStore(subscribeLanguage, getLanguage, getLanguage);
}

/** The saved preference (Settings). */
export function useLanguagePreference(): LanguagePreference {
  return useSyncExternalStore(
    languagePreference.subscribe,
    languagePreference.get,
    languagePreference.get
  );
}

/** The device's language, for "System (Français)" in Settings. */
export function useDeviceLanguage(): Language {
  return deviceLanguage(Localization.useLocales());
}

/**
 * Keeps the app's language in step with the device's while the preference is
 * 'system'. Mount once, near the root.
 */
export function useFollowDeviceLanguage(): void {
  const locales = Localization.useLocales();
  const tag = locales[0]?.languageTag;
  useEffect(() => {
    languagePreference.refreshDevice();
  }, [tag]);
}
