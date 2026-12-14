import Constants from 'expo-constants';

/**
 * "Version 1.0.0 (12)": the app version and, when a trustworthy build number
 * is known, the build number. Null when not even the version is known.
 */
export function formatAppVersion(
  version: string | null | undefined,
  buildNumber: string | number | null | undefined
): string | null {
  if (!version) return null;
  const build = buildNumber == null ? '' : String(buildNumber).trim();
  return build ? `Version ${version} (${build})` : `Version ${version}`;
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

/** The running app's version line, from expo-constants (no extra dependency). */
export function appVersionLine(): string | null {
  return formatAppVersion(Constants.expoConfig?.version, nativeBuildNumber(Constants.platform));
}
