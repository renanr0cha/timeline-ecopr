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
  /**
   * Sentry DSN for crash reports (public: it only allows sending events).
   * Empty turns crash reporting off entirely.
   */
  sentryDsn: (process.env.EXPO_PUBLIC_SENTRY_DSN ?? '').trim(),
};

/** False when the build was made without an API URL. */
export const isApiConfigured = Boolean(env.apiUrl);

/**
 * The French version of one of the website's pages: "/fr" inserted after the
 * origin ("https://example.app/privacy" -> "https://example.app/fr/privacy",
 * "https://example.app" -> "https://example.app/fr"). English, an empty URL,
 * or one that is not http(s) is returned unchanged, and so is a URL that is
 * already under /fr.
 */
export function localizedSiteUrl(url: string, language: 'en' | 'fr'): string {
  if (language !== 'fr' || !url) return url;
  const match = /^(https?:\/\/[^/?#]+)(\/[^?#]*)?([?#].*)?$/i.exec(url.trim());
  if (!match) return url;
  const [, origin, path = '', rest = ''] = match;
  if (path === '/fr' || path.startsWith('/fr/')) return url;
  const page = path === '/' ? '' : path;
  return `${origin}/fr${page}${rest}`;
}
