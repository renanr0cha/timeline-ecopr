/**
 * Public runtime configuration.
 *
 * Expo inlines `process.env.EXPO_PUBLIC_*` at bundle time, from a local `.env`
 * file in development and from EAS environment variables in cloud builds.
 * The references must be written out in full (no destructuring or dynamic
 * keys) for the inlining to work.
 *
 * Only values that are safe to ship inside the app belong here.
 */
export const env = {
  /** Base URL of the API server, without a trailing slash */
  apiUrl: (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/+$/, ''),
  /** Public page where the privacy policy is hosted */
  privacyPolicyUrl: process.env.EXPO_PUBLIC_PRIVACY_POLICY_URL ?? '',
  /** Public help and support page; the Settings row is hidden when empty */
  supportUrl: process.env.EXPO_PUBLIC_SUPPORT_URL ?? '',
};

/** False when the build was made without an API URL. */
export const isApiConfigured = Boolean(env.apiUrl);
