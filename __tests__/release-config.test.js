/* global __dirname, describe, expect, it */
/**
 * Release settings that are easy to break without noticing: the iOS privacy
 * manifest, monetisation SDKs, and wording that could look official.
 */
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';

import appJson from '../app.json';
import packageJson from '../package.json';
import { nonAffiliation, officialDataAttribution, officialSources } from '../src/constants/legal';
import { en } from '../src/i18n/messages/en';
import { fr } from '../src/i18n/messages/fr';

const root = join(__dirname, '..');
const manifest = appJson.expo.ios.privacyManifests;

/** Every PrivacyInfo.xcprivacy shipped by a package's iOS code. */
function sdkManifests(dir, depth = 0) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return depth < 7 ? sdkManifests(path, depth + 1) : [];
    return entry.name === 'PrivacyInfo.xcprivacy' ? [path] : [];
  });
}

describe('iOS privacy manifest', () => {
  it('declares what the app collects, and no tracking', () => {
    expect(manifest.NSPrivacyTracking).toBe(false);
    expect(manifest.NSPrivacyTrackingDomains).toEqual([]);
    const linked = Object.fromEntries(
      manifest.NSPrivacyCollectedDataTypes.map((type) => [
        type.NSPrivacyCollectedDataType.replace('NSPrivacyCollectedDataType', ''),
        type.NSPrivacyCollectedDataTypeLinked,
      ])
    );
    expect(linked).toEqual({
      EmailAddress: true,
      UserID: true,
      OtherUserContent: true,
      DeviceID: false,
      CrashData: false,
      OtherDiagnosticData: false,
    });
    for (const type of manifest.NSPrivacyCollectedDataTypes) {
      expect(type.NSPrivacyCollectedDataTypeTracking).toBe(false);
    }
  });

  it('covers every required-reason API the installed SDKs declare', () => {
    const declared = new Set(
      manifest.NSPrivacyAccessedAPITypes.flatMap((api) => api.NSPrivacyAccessedAPITypeReasons)
    );
    const packages = [
      ...Object.keys(packageJson.dependencies),
      'expo-eas-client',
      'expo/node_modules/expo-file-system',
    ];
    const files = packages.flatMap((name) => {
      try {
        return sdkManifests(join(root, 'node_modules', name));
      } catch {
        return []; // hoisted elsewhere
      }
    });
    expect(files.length).toBeGreaterThan(5);
    const missing = files.flatMap((file) =>
      (readFileSync(file, 'utf8').match(/<string>[0-9A-Z]{4}\.\d<\/string>/g) ?? [])
        .map((match) => match.replace(/<\/?string>/g, ''))
        .filter((reason) => !declared.has(reason))
        .map((reason) => `${file}: ${reason}`)
    );
    expect(missing).toEqual([]);
  });
});

describe('independence from IRCC', () => {
  const texts = (dictionary) =>
    Object.values(dictionary).flatMap((value) =>
      typeof value === 'string' ? [value] : Object.values(value)
    );

  it('uses "official" only to say that something is not official', () => {
    const allowed =
      /\b(?:not an official|no official)\b|\bpas une? (?:\S+ )?officiel|aucune estimation officielle/i;
    const claims = [...texts(en), ...texts(fr)].filter(
      (text) => /officia|officiel/i.test(text) && !allowed.test(text)
    );
    expect(claims).toEqual([]);
  });

  it.each(['en', 'fr'])('names the source and its URL (%s)', (language) => {
    const { url } = officialSources(language)[0];
    expect(url).toMatch(/^https:\/\/www\.canada\.ca\//);
    expect(officialDataAttribution(language)).toContain(url);
    expect(nonAffiliation(language)).toContain('IRCC');
  });
});

it('has no advertising, purchase or analytics SDK (IRCC data is for non-commercial use)', () => {
  const blocked =
    /ads?\b|admob|purchases|revenuecat|-iap|in-app-purchase|stripe|appsflyer|adjust|amplitude|mixpanel|segment|posthog|firebase|facebook|fbsdk|tracking-transparency/i;
  expect(Object.keys(packageJson.dependencies).filter((name) => blocked.test(name))).toEqual([]);
});

it('shows dark navigation buttons on Android, where the app is always light', () => {
  expect(appJson.expo.userInterfaceStyle).toBe('light');
  expect(appJson.expo.plugins).toContain('./plugins/with-dark-navigation-buttons');
});

it('lets expo-dev-launcher compile with Xcode 27.0', () => {
  expect(appJson.expo.plugins).toContain('./plugins/with-dev-launcher-sdk-check');
});
