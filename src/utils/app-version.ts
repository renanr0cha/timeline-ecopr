import Constants from 'expo-constants';
import * as Updates from 'expo-updates';

import { getLanguage, Language, t } from '../i18n';

/**
 * "Version 1.0.0 (12)": the app version and, when a trustworthy build number
 * is known, the build number. Null when not even the version is known.
 */
export function formatAppVersion(
  version: string | null | undefined,
  buildNumber: string | number | null | undefined,
  language: Language = getLanguage()
): string | null {
  if (!version) return null;
  const build = buildNumber == null ? '' : String(buildNumber).trim();
  return build
    ? t('settings.versionBuild', { version, build }, language)
    : t('settings.version', { version }, language);
}

/**
 * The build number of the installed binary, or null when none can be trusted.
 *
 * - iOS: `platform.ios.buildNumber` is read from the binary's Info.plist
 *   (CFBundleVersion), so it is the real build number (null in Expo Go).
 * - Android: expo-constants only offers `platform.android.versionCode`, which
 *   is deprecated and is the `android.versionCode` value from app.json, not
 *   the binary's. This project uses EAS's remote app version source
 *   (eas.json `appVersionSource: "remote"`, `autoIncrement`), so app.json has
 *   no versionCode and the real one is set at build time: that field is
 *   missing or wrong. It is never used; Android shows the version only.
 */
export function nativeBuildNumber(
  platform: { ios?: { buildNumber?: string | null } | null; android?: unknown } | null | undefined
): string | null {
  return platform?.ios?.buildNumber ?? null;
}

/** What expo-updates reports about the JavaScript bundle that is running. */
export interface RunningUpdate {
  isEnabled?: boolean;
  isEmbeddedLaunch?: boolean;
  updateId?: string | null;
}

/**
 * The first 8 characters of the running update's ID when the app is running
 * an update downloaded with EAS Update, so support can tell which code is
 * running. Null when it runs the bundle embedded in the binary (including
 * development builds and any build where expo-updates is off).
 */
export function downloadedUpdateId(updates: RunningUpdate | null | undefined): string | null {
  if (!updates?.isEnabled || updates.isEmbeddedLaunch !== false) return null;
  const id = (updates.updateId ?? '').trim().toLowerCase();
  return id ? id.slice(0, 8) : null;
}

/** The version line with the downloaded update's short ID appended, if there is one. */
export function withUpdateId(
  line: string | null,
  updateId: string | null,
  language: Language = getLanguage()
): string | null {
  if (!line || !updateId) return line;
  return t('settings.versionUpdate', { version: line, update: updateId }, language);
}

/**
 * The running app's version line: version and build number from
 * expo-constants, plus the update ID from expo-updates when a downloaded
 * update is running ("Version 1.0.0 (12) · update 0f3c1a2b").
 */
export function appVersionLine(language: Language = getLanguage()): string | null {
  return withUpdateId(
    formatAppVersion(
      Constants.expoConfig?.version,
      nativeBuildNumber(Constants.platform),
      language
    ),
    downloadedUpdateId(Updates),
    language
  );
}
