import AsyncStorage from '@react-native-async-storage/async-storage';

import { getLanguage, t } from '../../src/i18n';
import {
  deviceLanguage,
  LANGUAGE_STORAGE_KEY,
  languagePreference,
  parsePreference,
  resolveLanguage,
} from '../../src/i18n/language';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

// The device's preferred locales, changeable per test
let mockLocales: { languageCode: string | null; languageTag: string }[] = [
  { languageCode: 'fr', languageTag: 'fr-CA' },
];
jest.mock('expo-localization', () => ({
  getLocales: () => mockLocales,
  useLocales: () => mockLocales,
}));

const locale = (tag: string) => [{ languageCode: tag.split('-')[0], languageTag: tag }];

describe('language selection', () => {
  it.each([
    ['fr-CA', 'fr'],
    ['fr-FR', 'fr'],
    ['fr', 'fr'],
    ['en-CA', 'en'],
    ['en-US', 'en'],
    ['es-MX', 'en'],
    ['zh-Hans-CN', 'en'],
  ])('device %s -> %s', (tag, expected) => {
    expect(deviceLanguage(locale(tag))).toBe(expected);
    expect(resolveLanguage('system', locale(tag))).toBe(expected);
  });

  it('only the first preferred language counts', () => {
    expect(deviceLanguage([...locale('es-MX'), ...locale('fr-CA')])).toBe('en');
    expect(deviceLanguage([...locale('fr-CA'), ...locale('en-CA')])).toBe('fr');
  });

  it('falls back to English without locales or with a tag only', () => {
    expect(deviceLanguage([])).toBe('en');
    expect(deviceLanguage(null)).toBe('en');
    expect(deviceLanguage([{ languageCode: null, languageTag: 'fr-CA' }])).toBe('fr');
  });

  it('a stored choice overrides the device', () => {
    expect(resolveLanguage('en', locale('fr-CA'))).toBe('en');
    expect(resolveLanguage('fr', locale('es-MX'))).toBe('fr');
    expect(resolveLanguage('fr', locale('en-CA'))).toBe('fr');
  });

  it('reads stored values safely', () => {
    expect(parsePreference('fr')).toBe('fr');
    expect(parsePreference('en')).toBe('en');
    expect(parsePreference('system')).toBe('system');
    expect(parsePreference('de')).toBe('system');
    expect(parsePreference(null)).toBe('system');
  });
});

describe('languagePreference store', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    mockLocales = locale('fr-CA');
    await languagePreference.set('system');
  });

  it('starts in the device language', () => {
    expect(getLanguage()).toBe('fr');
    expect(t('nav.settings')).toBe('Paramètres');
  });

  it('applies a choice at once, notifies, and saves it', async () => {
    const listener = jest.fn();
    const unsubscribe = languagePreference.subscribe(listener);
    await languagePreference.set('en');
    unsubscribe();
    expect(getLanguage()).toBe('en');
    expect(t('nav.settings')).toBe('Settings');
    expect(listener).toHaveBeenCalled();
    expect(await AsyncStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('en');
  });

  it('loads the saved choice at start-up', async () => {
    await AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, 'en');
    await languagePreference.load();
    expect(languagePreference.get()).toBe('en');
    expect(getLanguage()).toBe('en');
  });

  it('"system" forgets the choice and follows the device again, including later changes', async () => {
    await languagePreference.set('en');
    await languagePreference.set('system');
    expect(await AsyncStorage.getItem(LANGUAGE_STORAGE_KEY)).toBeNull();
    expect(getLanguage()).toBe('fr');

    mockLocales = locale('es-MX');
    languagePreference.refreshDevice();
    expect(getLanguage()).toBe('en');
  });

  it('a stored override ignores device changes', async () => {
    await languagePreference.set('fr');
    mockLocales = locale('en-CA');
    languagePreference.refreshDevice();
    expect(getLanguage()).toBe('fr');
  });

  it('an unreadable store keeps the device language', async () => {
    const spy = jest.spyOn(AsyncStorage, 'getItem').mockRejectedValueOnce(new Error('disk'));
    await languagePreference.load();
    spy.mockRestore();
    expect(languagePreference.get()).toBe('system');
    expect(getLanguage()).toBe('fr');
  });
});
