/**
 * Crash and error reporting (Sentry), limited to what is needed to fix bugs.
 *
 * - Off unless the build has `EXPO_PUBLIC_SENTRY_DSN`. Without it nothing here
 *   calls Sentry: no init, no native SDK, no network, no warnings.
 * - Never on in development (`__DEV__`), so never with development mock data.
 * - Errors and crashes only: no tracing, session replay, profiling, logs,
 *   screenshots, view hierarchy, release-health sessions or feedback widget.
 * - No personal data: no user is ever set, and every event and breadcrumb goes
 *   through the scrubbers below (emails, tokens, dates, codes, request bodies,
 *   headers and query strings are removed; HTTP breadcrumbs keep only the
 *   method, a path template and the status; touch breadcrumbs are not
 *   recorded, and any interaction breadcrumb keeps no label or on-screen text).
 *
 * - Over-the-air updates (expo-updates): the SDK's ExpoContext integration adds
 *   the running update's ID, channel and runtime version as tags and as an
 *   `ota_updates` context. Those technical fields are kept, but only when they
 *   have the expected format (see OTA_TAG_FORMATS and scrubOtaUpdatesContext).
 *
 * Release and dist are left to the SDK, which reads them from the installed
 * binary: release `<bundle id>@<version>+<build number>`, dist `<build number>`
 * (CFBundleShortVersionString / CFBundleVersion on iOS, versionName /
 * versionCode on Android). That is the real native build number on both
 * platforms, which expo-constants cannot give on Android.
 *
 * The scrubbing functions are exported for the unit tests.
 */
import * as Sentry from '@sentry/react-native';
import type {
  Breadcrumb,
  ErrorEvent,
  Exception,
  ReactNativeOptions,
  TouchEventBoundaryProps,
} from '@sentry/react-native';
import type { ComponentType } from 'react';

import { mockMode } from '../dev/dev-tools';
import { env } from './env';

let enabled = false;

/** True once crash reporting has started (release build with a DSN). */
export function isCrashReportingEnabled(): boolean {
  return enabled;
}

/* -------------------------------------------------------------------------- */
/* Text scrubbing                                                              */
/* -------------------------------------------------------------------------- */

/**
 * English and French month names and abbreviations, with or without accents
 * (janv, févr/fevr, avr, juil/juill, août/aout, déc/dec…). A trailing period
 * is matched separately.
 */
const MONTHS = [
  'jan(?:uary)?',
  'janv(?:ier)?',
  'feb(?:ruary)?',
  'f[ée]v(?:r(?:ier)?)?',
  'mar(?:ch|s)?',
  'apr(?:il)?',
  'avr(?:il)?',
  'may',
  'mai',
  'june?',
  'juin',
  'july?',
  'juil(?:l(?:et)?)?',
  'aug(?:ust)?',
  'ao[uû]t',
  'sep(?:t(?:ember|embre)?)?',
  'oct(?:ober|obre)?',
  'nov(?:ember|embre)?',
  'd[ée]c(?:ember|embre)?',
].join('|');

/** A month name that is a whole word (not the start of a longer word), with an optional period. */
const MONTH = `(?:${MONTHS})(?![a-zà-ÿ])\\.?`;
/** A day of the month: 1, 01, 1st, 2nd, 1er. */
const DAY = '\\d{1,2}(?:st|nd|rd|th|er)?(?!\\d)';
/** A year: 2025, or a short year as in Dec '26. */
const YEAR = `(?:\\d{4}(?!\\d)|['’]\\d{2}(?!\\d))`;

/** Patterns that could carry personal data in free text, with their replacement. */
const TEXT_PATTERNS: [RegExp, string][] = [
  // Authorization header values and bare bearer tokens
  [/\b(bearer)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '$1 [token]'],
  // JWTs
  [/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[token]'],
  // Email addresses
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]'],
  // Query strings and fragments in URLs
  [/(https?:\/\/[^\s?#"']*)[?#][^\s"']*/gi, '$1?[query]'],
  // ISO dates and date-times, also without leading zeros: 2025-03-01,
  // 2025-3-1, 2025-03-01T12:00:00Z
  [/\b\d{4}-\d{1,2}-\d{1,2}(?:[T ][0-9:.]+(?:Z|[+-]\d{2}:?\d{2})?)?\b/g, '[date]'],
  // Numeric dates: 01/03/2025, 1.3.2025, 2025/03/01
  [/\b(?:\d{1,2}[/.]\d{1,2}[/.]\d{2,4}|\d{4}[/.]\d{1,2}[/.]\d{1,2})\b/g, '[date]'],
  // Written dates, English and French, with or without a year:
  // 1 March 2025 / 1er mars 2025 / 7 nov. / March 1, 2025 / Nov 7 / Mar 2025 /
  // déc. 2026 / Dec '26
  [
    new RegExp(
      `\\b${DAY}\\s+${MONTH}(?:,?\\s+${YEAR})?` +
        `|\\b${MONTH}(?:\\s+${DAY},?(?:\\s+${YEAR})?|\\s+${YEAR}|\\s*['’]\\d{2}(?!\\d))`,
      'gi'
    ),
    '[date]',
  ],
  // Long opaque strings (session tokens, reset codes, hashes)
  [/\b[A-Za-z0-9_-]{32,}\b/g, '[token]'],
  // 6-digit codes (password reset and verification codes), also typed with a
  // space or a dash: 482913, 482 913, 482-913
  [/\b\d{6}\b/g, '[code]'],
  [/\b\d{3}[ -]\d{3}\b/g, '[code]'],
];

/** Remove emails, tokens, dates, codes and query strings from free text. */
export function scrubText(text: string): string {
  return TEXT_PATTERNS.reduce(
    (result, [pattern, replacement]) => result.replace(pattern, replacement),
    text
  );
}

/** A path segment kept as-is: API words such as `v1`, `timeline` or `password-reset`. */
const SAFE_SEGMENT = /^(?:v\d{1,2}|[a-z][a-z_-]{0,39})$/i;

/**
 * The path of a URL with its origin, query string and fragment removed, and
 * every segment that is not a plain word replaced by `:id`.
 * `https://api.example/v1/timeline/3f2a…?x=1` → `/v1/timeline/:id`
 */
export function urlToPathTemplate(url: unknown): string | undefined {
  if (typeof url !== 'string' || !url) return undefined;
  const withoutOrigin = url.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i, '');
  const path = withoutOrigin.split(/[?#]/)[0] ?? '';
  return (
    ('/' + path.replace(/^\/+/, ''))
      .split('/')
      .map((segment) => (segment === '' || SAFE_SEGMENT.test(segment) ? segment : ':id'))
      .join('/') || '/'
  );
}

/* -------------------------------------------------------------------------- */
/* Breadcrumbs                                                                 */
/* -------------------------------------------------------------------------- */

const HTTP_CATEGORIES = new Set(['xhr', 'fetch', 'http']);
/** Categories whose (scrubbed) message is kept; their data is always dropped. */
const MESSAGE_CATEGORIES = new Set([
  'navigation',
  // expo-updates state changes ("Checking for update", "Update downloaded"…),
  // added by the SDK's ExpoUpdatesListener integration
  'expo.updates',
  'app.lifecycle',
  'device.orientation',
  'sentry.exception',
  'sentry.event',
]);

/**
 * The message given to user-interaction breadcrumbs (touch, gesture and `ui.*`
 * such as ui.click or ui.multiClick). The SDK builds their message from the
 * touched element's label: its accessibility label, test ID or visible text,
 * which can be a note, a date or an email. None of it is kept.
 */
export const INTERACTION_MESSAGE = 'User interaction';

function isInteractionBreadcrumb(breadcrumb: Breadcrumb, category: string): boolean {
  return (
    breadcrumb.type === 'user' ||
    category === 'touch' ||
    category === 'gesture' ||
    category.startsWith('ui.') ||
    category.startsWith('touch.')
  );
}

/**
 * The breadcrumb reduced to what cannot hold personal data, or null to drop it.
 *
 * - console: dropped (log lines can contain anything).
 * - HTTP: method, path template and status code only (no URL host or query,
 *   no headers, no bodies or body sizes).
 * - User interactions (touch, gesture, ui.*): a constant message, no label,
 *   no data.
 * - Known lifecycle, navigation and error categories: scrubbed message, no data.
 * - Anything else: category and level only.
 */
export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb | null {
  const category = breadcrumb.category ?? '';
  if (category === 'console' || category.startsWith('console.')) return null;

  const base: Breadcrumb = {
    type: breadcrumb.type,
    category: breadcrumb.category,
    level: breadcrumb.level,
    timestamp: breadcrumb.timestamp,
  };

  if (breadcrumb.type === 'http' || HTTP_CATEGORIES.has(category)) {
    const data = breadcrumb.data ?? {};
    const method = typeof data.method === 'string' ? data.method.toUpperCase() : undefined;
    const statusCode = typeof data.status_code === 'number' ? data.status_code : undefined;
    return { ...base, data: { method, url: urlToPathTemplate(data.url), status_code: statusCode } };
  }

  if (isInteractionBreadcrumb(breadcrumb, category)) {
    return { ...base, message: INTERACTION_MESSAGE };
  }

  if (MESSAGE_CATEGORIES.has(category) && typeof breadcrumb.message === 'string') {
    return { ...base, message: scrubText(breadcrumb.message) };
  }

  return base;
}

/* -------------------------------------------------------------------------- */
/* Events                                                                      */
/* -------------------------------------------------------------------------- */

/** Context fields kept, by context name. Every other context is dropped. */
const CONTEXT_FIELDS: Record<string, string[]> = {
  os: ['name', 'version', 'build'],
  device: ['family', 'model', 'model_id', 'manufacturer', 'brand', 'arch', 'simulator'],
  app: ['app_version', 'app_build', 'app_identifier', 'build_type'],
  react_native_context: [
    'js_engine',
    'hermes_version',
    'react_native_version',
    'fabric',
    'turbo_module',
  ],
  // Component names from the error boundary (no props or state)
  react: ['componentStack'],
};

/** A UUID, as expo-updates uses for update IDs (the SDK lowercases it). */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** A channel or runtime version: `production`, `1.0.0`, a fingerprint hash. */
const TECHNICAL_NAME = /^[a-z0-9][a-z0-9._+-]{0,63}$/;
/** An expo-updates `checkAutomatically` value, lowercased: `on_load`, `never`… */
const SETTING_NAME = /^[a-z_]{1,32}$/;

/**
 * The tags the SDK adds for expo-updates, with the exact format each must
 * have to be kept. They are not scrubbed as free text: the text patterns would
 * replace an update ID with "[token]" and a version such as 1.0.10 with "[date]".
 * A value that does not match is dropped.
 */
const OTA_TAG_FORMATS: Record<string, RegExp> = {
  'expo.updates.update_id': UUID,
  'expo.updates.channel': TECHNICAL_NAME,
  'expo.updates.runtime_version': TECHNICAL_NAME,
  'expo.updates.emergency_launch': /^true$/,
};

/**
 * The SDK's `ota_updates` context (which update is running, and whether
 * expo-updates fell back to the embedded bundle after an error) reduced to its
 * technical fields, each kept only with the expected type or format. The
 * update's creation time is dropped; the emergency launch reason is free text
 * from expo-updates and is scrubbed.
 */
export function scrubOtaUpdatesContext(context: unknown): Record<string, unknown> | undefined {
  if (!context || typeof context !== 'object') return undefined;
  const source = context as Record<string, unknown>;
  const result: Record<string, unknown> = {};
  for (const key of [
    'is_enabled',
    'is_embedded_launch',
    'is_emergency_launch',
    'is_using_embedded_assets',
  ]) {
    if (typeof source[key] === 'boolean') result[key] = source[key];
  }
  const formats: [string, RegExp][] = [
    ['update_id', UUID],
    ['channel', TECHNICAL_NAME],
    ['runtime_version', TECHNICAL_NAME],
    ['check_automatically', SETTING_NAME],
  ];
  for (const [key, format] of formats) {
    const value = source[key];
    if (typeof value === 'string' && format.test(value)) result[key] = value;
  }
  if (typeof source.launch_duration === 'number' && Number.isFinite(source.launch_duration)) {
    result.launch_duration = source.launch_duration;
  }
  if (typeof source.emergency_launch_reason === 'string') {
    result.emergency_launch_reason = scrubText(source.emergency_launch_reason).slice(0, 500);
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

function pick(source: Record<string, unknown>, keys: string[]): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const key of keys) {
    if (source[key] !== undefined) result[key] = source[key];
  }
  return result;
}

function scrubContexts(contexts: ErrorEvent['contexts']): ErrorEvent['contexts'] {
  if (!contexts) return undefined;
  const result: Record<string, Record<string, unknown>> = {};
  for (const [name, fields] of Object.entries(CONTEXT_FIELDS)) {
    const context = contexts[name];
    if (context && typeof context === 'object') {
      const kept = pick(context as Record<string, unknown>, fields);
      if (Object.keys(kept).length > 0) result[name] = kept;
    }
  }
  // Component names only, but scrubbed in case a name or path carries text
  if (typeof result.react?.componentStack === 'string') {
    result.react.componentStack = scrubText(result.react.componentStack);
  }
  const otaUpdates = scrubOtaUpdatesContext(contexts.ota_updates);
  if (otaUpdates) result.ota_updates = otaUpdates;
  return result;
}

type Stacktrace = Exception['stacktrace'];

/** The stack trace without local variables, which are never needed and could hold anything. */
function scrubStacktrace(stacktrace: Stacktrace): Stacktrace {
  return (
    stacktrace && {
      ...stacktrace,
      frames: stacktrace.frames?.map(({ vars: _vars, ...frame }) => frame),
    }
  );
}

function scrubException(exception: Exception): Exception {
  return {
    ...exception,
    value: typeof exception.value === 'string' ? scrubText(exception.value) : exception.value,
    stacktrace: scrubStacktrace(exception.stacktrace),
  };
}

/**
 * Tag values scrubbed like free text (tags are set by the SDK, never with user
 * data), except the expo-updates tags, which are kept as-is when they have
 * their expected format and dropped otherwise.
 */
export function scrubTags(tags: ErrorEvent['tags']): ErrorEvent['tags'] {
  if (!tags) return undefined;
  const result: NonNullable<ErrorEvent['tags']> = {};
  for (const [key, value] of Object.entries(tags)) {
    const format = OTA_TAG_FORMATS[key];
    if (format) {
      if (typeof value === 'string' && format.test(value)) result[key] = value;
    } else {
      result[key] = typeof value === 'string' ? scrubText(value) : value;
    }
  }
  return result;
}

/**
 * The event rebuilt from an allowlist of fields, with free text scrubbed.
 * Dropped entirely: user (including the SDK's installation ID), extra,
 * server name, modules, request headers, bodies, cookies and query strings,
 * and every context not in CONTEXT_FIELDS or `ota_updates` (locale, time zone,
 * memory, battery, screen, Expo config, …).
 */
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  const scrubbed: ErrorEvent = {
    type: event.type,
    event_id: event.event_id,
    timestamp: event.timestamp,
    platform: event.platform,
    level: event.level,
    release: event.release,
    dist: event.dist,
    environment: event.environment,
    // Holds `settings.infer_ip: 'never'`, which stops Sentry inferring the IP address
    sdk: event.sdk,
    // Needed to match minified stack traces to the uploaded source maps
    debug_meta: event.debug_meta,
    fingerprint: event.fingerprint,
    tags: scrubTags(event.tags),
    contexts: scrubContexts(event.contexts),
  };

  if (typeof event.message === 'string') scrubbed.message = scrubText(event.message);
  if (event.logentry) {
    // Parameters are dropped: they are the values a message was built from
    scrubbed.logentry = { message: event.logentry.message && scrubText(event.logentry.message) };
  }
  if (event.exception?.values) {
    scrubbed.exception = { values: event.exception.values.map(scrubException) };
  }
  if (event.threads?.values) {
    scrubbed.threads = {
      values: event.threads.values.map((thread) => ({
        ...thread,
        stacktrace: scrubStacktrace(thread.stacktrace),
      })),
    };
  }
  if (event.breadcrumbs) {
    scrubbed.breadcrumbs = event.breadcrumbs
      .map(scrubBreadcrumb)
      .filter((breadcrumb): breadcrumb is Breadcrumb => breadcrumb !== null);
  }
  if (event.request) {
    scrubbed.request = { method: event.request.method, url: urlToPathTemplate(event.request.url) };
  }

  // Drop keys left undefined so the payload stays minimal
  for (const key of Object.keys(scrubbed) as (keyof ErrorEvent)[]) {
    if (scrubbed[key] === undefined) delete scrubbed[key];
  }
  return scrubbed;
}

/* -------------------------------------------------------------------------- */
/* Setup                                                                       */
/* -------------------------------------------------------------------------- */

/** Integrations that must never run, even if a future SDK adds them by default. */
const BLOCKED_INTEGRATIONS = new Set([
  'MobileReplay',
  'MobileReplayNetworkBodies',
  'MobileReplayNetworkDetails',
  'Replay',
  'Screenshot',
  'ViewHierarchy',
  'HermesProfiling',
  'MobileFeedback',
  'AutoInjectMobileFeedback',
  'AutoInjectMobileFeedbackButton',
  'AutoInjectMobileScreenshotButton',
  'ShakeToReport',
  'ReactNativeTracing',
  'ReactNavigation',
  'ExpoRouter',
  'AppRegistry',
  'AppStart',
  'StandaloneAppStart',
  'StallTracking',
  'UserInteraction',
  'TimeToDisplay',
  'NativeFrames',
  'HttpClient',
  'ConsoleLogs',
  'LogEnricher',
  'BrowserSession',
  'Spotlight',
]);

/** The Sentry options used in release builds. */
export function crashReportingOptions(dsn: string): ReactNativeOptions {
  return {
    dsn,
    // No IP address, cookies or user details
    sendDefaultPii: false,

    // Errors and crashes only. Replay is off because no replay option or
    // integration is set (setting a replay rate, even 0, adds the integration).
    tracesSampleRate: 0,
    tracePropagationTargets: [],
    enableAutoPerformanceTracing: false,
    enableAppStartTracking: false,
    enableNativeFramesTracking: false,
    enableStallTracking: false,
    enableUserInteractionTracing: false,
    enableCaptureFailedRequests: false,
    enableLogs: false,
    attachScreenshot: false,
    attachViewHierarchy: false,
    // No release-health sessions (they carry an installation ID)
    enableAutoSessionTracking: false,
    sendClientReports: false,

    // Native crashes are sent by the native SDK, which never runs the
    // JavaScript beforeSend: stop it collecting its own breadcrumbs (network
    // URLs, system and lifecycle events). Breadcrumbs added in JavaScript are
    // scrubbed by beforeBreadcrumb before they reach the native scope.
    enableNetworkBreadcrumbs: false,
    enableAutoBreadcrumbTracking: false,
    enableNetworkEventBreadcrumbs: false,
    enableActivityLifecycleBreadcrumbs: false,
    enableAppLifecycleBreadcrumbs: false,
    enableSystemEventBreadcrumbs: false,
    enableAppComponentBreadcrumbs: false,
    maxBreadcrumbs: 30,

    integrations: (defaults) =>
      defaults.filter((integration) => !BLOCKED_INTEGRATIONS.has(integration.name)),

    beforeBreadcrumb: (breadcrumb) => scrubBreadcrumb(breadcrumb),
    beforeSend: (event) => (mockMode.enabled ? null : scrubEvent(event)),
  };
}

interface InitOptions {
  dsn?: string;
  /** Development build; defaults to `__DEV__` */
  isDev?: boolean;
}

/**
 * Start crash reporting if this is a release build with a DSN. Call once, as
 * early as possible. Returns whether it started.
 */
export function initCrashReporting({
  dsn = env.sentryDsn,
  isDev = __DEV__,
}: InitOptions = {}): boolean {
  if (enabled) return true;
  if (isDev || !/^https:\/\/\S+$/.test(dsn)) return false;
  Sentry.init(crashReportingOptions(dsn));
  enabled = true;
  return true;
}

/**
 * Props for the touch boundary that `Sentry.wrap` puts around the app. By
 * default it records a breadcrumb for every touch, labelled with the touched
 * element's accessibility label, test ID or visible text (a note, a date, an
 * email), plus rage-tap breadcrumbs with the same label. Here:
 * - no text is read from the touched element's children;
 * - no rage-tap breadcrumbs;
 * - every component name and label is ignored, so the touch path is always
 *   empty and no touch breadcrumb is recorded at all (the SDK has no switch to
 *   turn the boundary off, and it reads accessibility labels whatever
 *   `extractTextFromChildren` says).
 * scrubBreadcrumb also replaces the message of any interaction breadcrumb that
 * still gets through with a constant.
 */
export const TOUCH_EVENT_BOUNDARY_PROPS: TouchEventBoundaryProps = {
  extractTextFromChildren: false,
  enableRageTapDetection: false,
  ignoreNames: [/[\s\S]*/],
};

/** The root component wrapped as Sentry documents, or unchanged when reporting is off. */
export function wrapRootComponent<P extends Record<string, unknown>>(
  Root: ComponentType<P>
): ComponentType<P> {
  return enabled
    ? Sentry.wrap(Root, { touchEventBoundaryProps: TOUCH_EVENT_BOUNDARY_PROPS })
    : Root;
}

/** Report an error caught by a React error boundary. Does nothing when reporting is off. */
export function reportRenderError(error: unknown, componentStack?: string | null): void {
  if (!enabled) return;
  Sentry.captureException(error, {
    contexts: componentStack ? { react: { componentStack } } : undefined,
  });
}
