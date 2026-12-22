import type { Breadcrumb, ErrorEvent } from '@sentry/react-native';

jest.mock('@sentry/react-native', () => ({
  init: jest.fn(),
  wrap: jest.fn((component: unknown) => ({ wrapped: component })),
  captureException: jest.fn(),
}));

type CrashReporting = typeof import('../../src/lib/crash-reporting');
type SentryMock = { init: jest.Mock; wrap: jest.Mock; captureException: jest.Mock };

const DSN = 'https://0123456789abcdef0123456789abcdef@o123456.ingest.us.sentry.io/4500000000000000';

/** A fresh copy of the module (and of the Sentry mock), so `enabled` starts false. */
function load(): { crash: CrashReporting; sentry: SentryMock } {
  jest.resetModules();
  const sentry = require('@sentry/react-native') as SentryMock;
  const crash = require('../../src/lib/crash-reporting') as CrashReporting;
  return { crash, sentry };
}

const EMAIL = 'jane.doe@example.com';
const TOKEN = 'k7Qz2mP9xR4vB8nL1wE6tY3uI0oA5sD7fG2hJ9kL4zX';
const JWT =
  'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dBjftJeZ4CVPmB92K27uhbUJU1p1r_wW1gFWFOEjXk';
const ENTRY_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const SECRET_STRINGS = [
  EMAIL,
  'jane.doe',
  TOKEN,
  JWT,
  ENTRY_ID,
  '2025-03-14',
  '2025-06-02',
  '2024-11-20',
  'March 14, 2025',
  '14/03/2025',
  'Waiting on biometrics since',
  'my UCI is',
  '482913',
  "Jane's iPhone",
  '203.0.113.7',
  'user-42',
  'Authorization',
  'Cookie',
  'America/Toronto',
  'en_CA',
  'program=cec',
  'secret-reset',
];

/** An error event as the SDK hands it to beforeSend, full of things that must not leave the device. */
function realisticEvent(): ErrorEvent {
  return {
    type: undefined,
    event_id: 'a1b2c3d4e5f60718293a4b5c6d7e8f90',
    timestamp: 1765584000.123,
    platform: 'javascript',
    level: 'error',
    release: 'app.northedge.prtimeline@1.0.0+12',
    dist: '12',
    environment: 'production',
    server_name: "Jane's iPhone",
    sdk: {
      name: 'sentry.javascript.react-native',
      version: '8.28.1',
      settings: { infer_ip: 'never' },
    },
    message: `Could not save milestone for ${EMAIL} dated 2025-03-14`,
    exception: {
      values: [
        {
          type: 'ApiError',
          value: `Request failed for ${EMAIL} (Bearer ${TOKEN}) on March 14, 2025 / 14/03/2025, code 482913`,
          mechanism: { type: 'onerror', handled: false },
          stacktrace: {
            frames: [
              {
                filename: 'app:///index.android.bundle',
                function: 'saveEntry',
                lineno: 1,
                colno: 48213,
                in_app: true,
                vars: { email: EMAIL, token: TOKEN },
              },
            ],
          },
        },
      ],
    },
    request: {
      method: 'POST',
      url: `https://prcanada-api.northedge.app/v1/timeline/${ENTRY_ID}?email=${encodeURIComponent(EMAIL)}`,
      query_string: `email=${EMAIL}`,
      headers: { Authorization: `Bearer ${TOKEN}`, Cookie: `session=${TOKEN}` },
      cookies: { session: TOKEN },
      data: JSON.stringify({
        milestone: 'p2',
        date: '2025-06-02',
        notes: 'Waiting on biometrics since 2024-11-20, my UCI is 1234-5678',
      }),
    },
    user: { id: 'user-42', email: EMAIL, ip_address: '203.0.113.7' },
    extra: { session: { token: TOKEN, user: { email: EMAIL } } },
    tags: { 'event.origin': 'javascript', 'event.environment': 'javascript' },
    contexts: {
      device: {
        model: 'iPhone16,2',
        family: 'iOS',
        manufacturer: 'Apple',
        name: "Jane's iPhone",
        free_memory: 123456,
        battery_level: 54,
        timezone: 'America/Toronto',
      },
      os: { name: 'iOS', version: '19.1', build: '23B85', kernel_version: 'Darwin Kernel' },
      app: {
        app_version: '1.0.0',
        app_build: '12',
        app_identifier: 'app.northedge.prtimeline',
        app_start_time: '2025-06-02T10:00:00Z',
        device_app_hash: 'deadbeef',
      },
      culture: { locale: 'en_CA', timezone: 'America/Toronto' },
      expo_constants: { session_id: 'secret-reset', app_name: 'PR Timeline' },
      react: { componentStack: '\n    in TimelineScreen\n    in AppNavigator' },
      session: { token: TOKEN },
    },
    breadcrumbs: [
      {
        category: 'console',
        level: 'log',
        message: `Signed in as ${EMAIL}`,
        timestamp: 1765583990,
      },
      {
        type: 'http',
        category: 'xhr',
        level: 'info',
        timestamp: 1765583995,
        data: {
          method: 'post',
          url: 'https://prcanada-api.northedge.app/v1/timeline',
          status_code: 201,
          request_body_size: 96,
          response_body_size: 210,
          body: JSON.stringify({ milestone: 'aor', date: '2025-03-14' }),
          headers: { Authorization: `Bearer ${TOKEN}` },
        },
      },
      {
        type: 'http',
        category: 'fetch',
        timestamp: 1765583996,
        data: {
          method: 'GET',
          url: 'https://prcanada-api.northedge.app/v1/stats/community?program=cec',
          status_code: 200,
        },
      },
      {
        category: 'navigation',
        message: 'Navigated to EntryDetails',
        timestamp: 1765583997,
        data: {
          from: 'Timeline',
          to: 'EntryDetails',
          params: { date: '2025-03-14', email: EMAIL },
        },
      },
      {
        category: 'touch',
        message: `Touch event within element: Delete entry 2025-03-14`,
        data: { path: [{ name: 'TouchableOpacity', label: `Delete ${EMAIL}` }] },
        timestamp: 1765583998,
      },
      {
        category: 'deeplink',
        message: `timelinepr://reset?code=482913&email=${EMAIL}`,
        data: { url: `timelinepr://reset?code=482913&email=${EMAIL}` },
        timestamp: 1765583999,
      },
      {
        category: 'sentry.exception',
        level: 'error',
        message: `Previous error for ${EMAIL}: ${JWT}`,
        timestamp: 1765583999.5,
      },
    ],
  } as ErrorEvent;
}

describe('scrubEvent', () => {
  it('lets nothing personal through from a realistic event', () => {
    const { crash } = load();
    const raw = JSON.stringify(realisticEvent());
    const json = JSON.stringify(crash.scrubEvent(realisticEvent()));

    for (const secret of SECRET_STRINGS) {
      // The input really contains it, so its absence below means it was removed
      expect(raw).toContain(secret);
      expect(json).not.toContain(secret);
    }
    expect(json).not.toMatch(/@example\.com/);
    expect(json).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(json).not.toMatch(/notes|request_body_size|query_string|ip_address/);
  });

  it('keeps what is needed to fix the bug', () => {
    const { crash } = load();
    const event = crash.scrubEvent(realisticEvent());

    expect(event).toMatchObject({
      event_id: 'a1b2c3d4e5f60718293a4b5c6d7e8f90',
      timestamp: 1765584000.123,
      level: 'error',
      release: 'app.northedge.prtimeline@1.0.0+12',
      dist: '12',
      environment: 'production',
      sdk: { settings: { infer_ip: 'never' } },
      contexts: {
        device: { model: 'iPhone16,2', family: 'iOS', manufacturer: 'Apple' },
        os: { name: 'iOS', version: '19.1', build: '23B85' },
        app: { app_version: '1.0.0', app_build: '12', app_identifier: 'app.northedge.prtimeline' },
        react: { componentStack: '\n    in TimelineScreen\n    in AppNavigator' },
      },
      request: { method: 'POST', url: '/v1/timeline/:id' },
    });
    expect(Object.keys(event.contexts ?? {}).sort()).toEqual(['app', 'device', 'os', 'react']);
    expect(event.user).toBeUndefined();
    expect(event.extra).toBeUndefined();
    expect(event.server_name).toBeUndefined();

    const [exception] = event.exception?.values ?? [];
    expect(exception.type).toBe('ApiError');
    expect(exception.value).toBe(
      'Request failed for [email] (Bearer [token]) on [date] / [date], code [code]'
    );
    expect(exception.mechanism).toEqual({ type: 'onerror', handled: false });
    expect(exception.stacktrace?.frames).toEqual([
      {
        filename: 'app:///index.android.bundle',
        function: 'saveEntry',
        lineno: 1,
        colno: 48213,
        in_app: true,
      },
    ]);
    expect(event.message).toBe('Could not save milestone for [email] dated [date]');
  });

  it('keeps HTTP breadcrumbs as method, path template and status only, and drops console ones', () => {
    const { crash } = load();
    const breadcrumbs = crash.scrubEvent(realisticEvent()).breadcrumbs ?? [];

    expect(breadcrumbs.map((breadcrumb) => breadcrumb.category)).toEqual([
      'xhr',
      'fetch',
      'navigation',
      'touch',
      'deeplink',
      'sentry.exception',
    ]);
    expect(breadcrumbs[0]).toEqual({
      type: 'http',
      category: 'xhr',
      level: 'info',
      timestamp: 1765583995,
      data: { method: 'POST', url: '/v1/timeline', status_code: 201 },
    });
    expect(breadcrumbs[1].data).toEqual({
      method: 'GET',
      url: '/v1/stats/community',
      status_code: 200,
    });
    expect(breadcrumbs[2]).toEqual({
      category: 'navigation',
      message: 'Navigated to EntryDetails',
      timestamp: 1765583997,
    });
    expect(breadcrumbs[3].message).toBe('User interaction');
    expect(breadcrumbs[3].data).toBeUndefined();
    // Unknown categories keep no message or data
    expect(breadcrumbs[4]).toEqual({ category: 'deeplink', timestamp: 1765583999 });
    expect(breadcrumbs[5].message).toBe('Previous error for [email]: [token]');
  });
});

describe('expo-updates fields', () => {
  const UPDATE_ID = '0f3c1a2b-4d5e-4f60-8a71-92b3c4d5e6f7';

  /** An event as the SDK's ExpoContext integration leaves it, running a downloaded update. */
  function eventRunningAnUpdate(): ErrorEvent {
    const event = realisticEvent();
    event.tags = {
      ...event.tags,
      'expo.updates.update_id': UPDATE_ID,
      'expo.updates.channel': 'production',
      'expo.updates.runtime_version': '1.0.10',
    };
    event.contexts = {
      ...event.contexts,
      ota_updates: {
        is_enabled: true,
        is_embedded_launch: false,
        is_emergency_launch: false,
        is_using_embedded_assets: false,
        update_id: UPDATE_ID,
        channel: 'production',
        runtime_version: '1.0.10',
        check_automatically: 'on_load',
        launch_duration: 412,
        created_at: '2026-12-01T10:00:00.000Z',
      },
    };
    event.breadcrumbs = [
      ...(event.breadcrumbs ?? []),
      {
        category: 'expo.updates',
        level: 'error',
        message: 'Update check failed',
        data: { error: `Network error for ${EMAIL}` },
        timestamp: 1765584000,
      },
    ];
    return event;
  }

  it('keeps the update ID, channel and runtime version as tags and context', () => {
    const { crash } = load();
    const event = crash.scrubEvent(eventRunningAnUpdate());

    expect(event.tags).toEqual({
      'event.origin': 'javascript',
      'event.environment': 'javascript',
      'expo.updates.update_id': UPDATE_ID,
      'expo.updates.channel': 'production',
      // Not mistaken for a date
      'expo.updates.runtime_version': '1.0.10',
    });
    expect(event.contexts?.ota_updates).toEqual({
      is_enabled: true,
      is_embedded_launch: false,
      is_emergency_launch: false,
      is_using_embedded_assets: false,
      update_id: UPDATE_ID,
      channel: 'production',
      runtime_version: '1.0.10',
      check_automatically: 'on_load',
      launch_duration: 412,
    });
    expect(Object.keys(event.contexts ?? {}).sort()).toEqual([
      'app',
      'device',
      'os',
      'ota_updates',
      'react',
    ]);
  });

  it('still removes everything else', () => {
    const { crash } = load();
    const json = JSON.stringify(crash.scrubEvent(eventRunningAnUpdate()));
    for (const secret of SECRET_STRINGS) expect(json).not.toContain(secret);
    expect(json).not.toContain('created_at');
    expect(json).not.toContain('Network error');
  });

  it('keeps the message of expo-updates breadcrumbs but not their data', () => {
    const { crash } = load();
    const breadcrumbs = crash.scrubEvent(eventRunningAnUpdate()).breadcrumbs ?? [];
    expect(breadcrumbs[breadcrumbs.length - 1]).toEqual({
      category: 'expo.updates',
      level: 'error',
      message: 'Update check failed',
      timestamp: 1765584000,
    });
  });

  it('drops expo-updates tags and context fields that do not have the expected format', () => {
    const { crash } = load();
    expect(
      crash.scrubTags({
        'expo.updates.update_id': `${UPDATE_ID} ${EMAIL}`,
        'expo.updates.channel': EMAIL,
        'expo.updates.runtime_version': 'my UCI is 1234',
        'expo.updates.emergency_launch': 'true',
      })
    ).toEqual({ 'expo.updates.emergency_launch': 'true' });

    expect(
      crash.scrubOtaUpdatesContext({
        is_enabled: 'yes',
        update_id: TOKEN,
        channel: 'Jane Doe',
        runtime_version: `1.0.0/${EMAIL}`,
        check_automatically: 'ON LOAD; rm',
        launch_duration: Infinity,
        emergency_launch_reason: `Failed to launch update for ${EMAIL} on 2026-12-01`,
        extra: { email: EMAIL },
      })
    ).toEqual({ emergency_launch_reason: 'Failed to launch update for [email] on [date]' });

    expect(crash.scrubOtaUpdatesContext(undefined)).toBeUndefined();
    expect(crash.scrubOtaUpdatesContext({ created_at: '2026-12-01' })).toBeUndefined();
  });

  it('keeps the context of a build running its embedded bundle', () => {
    const { crash } = load();
    expect(
      crash.scrubOtaUpdatesContext({
        is_enabled: true,
        is_embedded_launch: true,
        is_emergency_launch: false,
        is_using_embedded_assets: true,
        update_id: UPDATE_ID,
        channel: 'preview',
        runtime_version: '1.0.0',
      })
    ).toMatchObject({ is_embedded_launch: true, channel: 'preview', runtime_version: '1.0.0' });
  });
});

describe('scrubBreadcrumb', () => {
  it('drops console breadcrumbs', () => {
    const { crash } = load();
    expect(crash.scrubBreadcrumb({ category: 'console', message: EMAIL })).toBeNull();
  });

  it('reduces a /v1/timeline request to method, path and status', () => {
    const { crash } = load();
    const breadcrumb: Breadcrumb = {
      type: 'http',
      category: 'xhr',
      data: {
        method: 'PUT',
        url: `https://prcanada-api.northedge.app/v1/timeline/${ENTRY_ID}?date=2025-03-14`,
        status_code: 400,
        request_body: { date: '2025-03-14', notes: 'private' },
      },
    };
    expect(crash.scrubBreadcrumb(breadcrumb)).toEqual({
      type: 'http',
      category: 'xhr',
      data: { method: 'PUT', url: '/v1/timeline/:id', status_code: 400 },
    });
  });

  it('keeps no label or on-screen text from interaction breadcrumbs', () => {
    const { crash } = load();
    const notes = 'Waiting on biometrics since the fall, UCI in my notes';
    const label = `Touch event within element: ${notes} ${EMAIL} March 14, 2025 1er mars 2025`;
    for (const breadcrumb of [
      { category: 'touch', type: 'user', message: label, data: { path: [{ label }] } },
      { category: 'ui.multiClick', message: label },
      { category: 'ui.click', message: label },
      { category: 'gesture', message: label },
      { type: 'user', category: 'custom', message: label },
    ] as Breadcrumb[]) {
      const scrubbed = crash.scrubBreadcrumb(breadcrumb);
      expect(scrubbed?.message).toBe(crash.INTERACTION_MESSAGE);
      expect(scrubbed?.data).toBeUndefined();
      const json = JSON.stringify(scrubbed);
      for (const secret of [notes, 'biometrics', EMAIL, 'jane', 'March', '2025', 'mars']) {
        expect(json).not.toContain(secret);
      }
    }
  });
});

describe('touch event boundary', () => {
  /** A touched button as React hands it to the boundary: label, text child and parent. */
  function touchedFiber(label: string) {
    const parent = { elementType: { displayName: 'EntryRow' }, memoizedProps: {}, return: null };
    const text = { elementType: { displayName: 'Text' }, memoizedProps: { children: label } };
    return {
      elementType: { displayName: 'TouchableOpacity' },
      memoizedProps: { accessibilityLabel: label, testID: label },
      child: { ...text, child: label, sibling: null },
      return: parent,
    };
  }

  it('records no touch or rage-tap breadcrumb with the props given to Sentry.wrap', () => {
    const { crash } = load();
    // The SDK starts a cleanup interval when it loads: keep it on fake timers so
    // it does not hold the test run open
    jest.useFakeTimers();
    const { TouchEventBoundary } = jest.requireActual('@sentry/react-native') as {
      TouchEventBoundary: {
        new (props: object): {
          _onTouchStart: (event: object) => void;
          _logTouchEvent: (...args: unknown[]) => void;
          _rageTapDetector: { check: (...args: unknown[]) => void };
        };
        defaultProps: object;
      };
    };
    const label = `Edit note for ${EMAIL} on March 14, 2025 / 14 mars 2025`;

    // The SDK's own defaults would log the label: proves the check below is meaningful
    const defaults = new TouchEventBoundary({ ...TouchEventBoundary.defaultProps });
    const defaultLog = jest.spyOn(defaults, '_logTouchEvent').mockImplementation(() => {});
    defaults._onTouchStart({ _targetInst: touchedFiber(label) });
    expect(defaultLog).toHaveBeenCalledWith(expect.anything(), label);

    const boundary = new TouchEventBoundary({
      ...TouchEventBoundary.defaultProps,
      ...crash.TOUCH_EVENT_BOUNDARY_PROPS,
    });
    const log = jest.spyOn(boundary, '_logTouchEvent').mockImplementation(() => {});
    const rageTap = jest.spyOn(boundary._rageTapDetector, 'check');
    for (let i = 0; i < 5; i += 1) boundary._onTouchStart({ _targetInst: touchedFiber(label) });
    expect(log).not.toHaveBeenCalled();
    expect(rageTap).not.toHaveBeenCalled();
    jest.clearAllTimers();
    jest.useRealTimers();
  });
});

describe('urlToPathTemplate', () => {
  it('removes the origin, query string and fragment, and replaces identifiers', () => {
    const { crash } = load();
    expect(crash.urlToPathTemplate('https://api.example/v1/auth/password-reset/confirm')).toBe(
      '/v1/auth/password-reset/confirm'
    );
    expect(crash.urlToPathTemplate(`https://api.example/v1/timeline/${ENTRY_ID}#x`)).toBe(
      '/v1/timeline/:id'
    );
    expect(crash.urlToPathTemplate(`https://user:pass@api.example/v1/users/${EMAIL}?a=1`)).toBe(
      '/v1/users/:id'
    );
    expect(crash.urlToPathTemplate('/v1/timeline/2025-03-14')).toBe('/v1/timeline/:id');
    expect(crash.urlToPathTemplate('https://api.example')).toBe('/');
    expect(crash.urlToPathTemplate(undefined)).toBeUndefined();
  });
});

describe('scrubText', () => {
  it('replaces emails, tokens, dates and codes', () => {
    const { crash } = load();
    expect(crash.scrubText(`Authorization: Bearer ${TOKEN}`)).toBe('Authorization: Bearer [token]');
    expect(crash.scrubText(`hello ${EMAIL}`)).toBe('hello [email]');
    expect(crash.scrubText('AOR 2025-03-14T09:30:00Z, P2 1 June 2025, eCOPR Jun 3, 2025')).toBe(
      'AOR [date], P2 [date], eCOPR [date]'
    );
    expect(crash.scrubText('https://x.example/a?token=abc&email=b')).toBe(
      'https://x.example/a?[query]'
    );
    expect(crash.scrubText('Your code is 482913')).toBe('Your code is [code]');
    expect(crash.scrubText("Cannot read property 'map' of undefined")).toBe(
      "Cannot read property 'map' of undefined"
    );
  });

  it.each([
    // French month names and abbreviations, with and without accents and periods
    ['14 janvier 2025', '[date]'],
    ['14 janv. 2025', '[date]'],
    ['3 février 2025', '[date]'],
    ['3 fevrier 2025', '[date]'],
    ['3 févr. 2025', '[date]'],
    ['3 fevr 2025', '[date]'],
    ['3 mars 2025', '[date]'],
    ['3 avril 2025', '[date]'],
    ['3 avr. 2025', '[date]'],
    ['3 mai 2025', '[date]'],
    ['3 juin 2025', '[date]'],
    ['3 juillet 2025', '[date]'],
    ['3 juill. 2025', '[date]'],
    ['3 juil 2025', '[date]'],
    ['3 août 2025', '[date]'],
    ['3 aout 2025', '[date]'],
    ['3 septembre 2025', '[date]'],
    ['3 sept. 2025', '[date]'],
    ['3 octobre 2025', '[date]'],
    ['3 oct. 2025', '[date]'],
    ['3 novembre 2025', '[date]'],
    ['3 nov. 2025', '[date]'],
    ['3 décembre 2025', '[date]'],
    ['3 decembre 2025', '[date]'],
    ['3 déc. 2025', '[date]'],
    ['3 dec 2025', '[date]'],
    ['mars 2025', '[date]'],
    ['déc. 2026', '[date]'],
    // 1er
    ['1er mars 2025', '[date]'],
    ['le 1er janv.', 'le [date]'],
    // Day and month without a year
    ['Nov 7', '[date]'],
    ['November 7th', '[date]'],
    ['7 nov.', '[date]'],
    ['7 novembre', '[date]'],
    ['AOR on 7 nov., P1 on Dec 2', 'AOR on [date], P1 on [date]'],
    // Short years
    ["Dec '26", '[date]'],
    ['Dec ’26', '[date]'],
    ["déc. '26", '[date]'],
    ['déc. 26', '[date]'],
    // Loose ISO
    ['2025-3-1', '[date]'],
    ['2025-03-1T09:30:00Z', '[date]'],
    // Codes typed with a space or a dash
    ['123 456', '[code]'],
    ['code 123-456 sent', 'code [code] sent'],
  ])('scrubs %s', (input, expected) => {
    const { crash } = load();
    expect(crash.scrubText(input)).toBe(expected);
  });

  it('leaves words that only start like a month alone', () => {
    const { crash } = load();
    for (const text of [
      'Decimal 2 places',
      'Mayor 2025',
      'Marshal 3',
      'Juniper 7',
      'Octopus 12',
      'Decline 1 item',
    ]) {
      expect(crash.scrubText(text)).toBe(text);
    }
  });
});

describe('initCrashReporting', () => {
  it('does nothing without a DSN', () => {
    const { crash, sentry } = load();
    expect(crash.initCrashReporting({ dsn: '', isDev: false })).toBe(false);
    expect(sentry.init).not.toHaveBeenCalled();
    expect(crash.isCrashReportingEnabled()).toBe(false);

    const App = () => null;
    expect(crash.wrapRootComponent(App)).toBe(App);
    expect(sentry.wrap).not.toHaveBeenCalled();
    crash.reportRenderError(new Error('boom'), 'in App');
    expect(sentry.captureException).not.toHaveBeenCalled();
  });

  it('does nothing in development, even with a DSN', () => {
    const { crash, sentry } = load();
    expect(crash.initCrashReporting({ dsn: DSN, isDev: true })).toBe(false);
    expect(sentry.init).not.toHaveBeenCalled();
  });

  it('defaults to off in the test run (__DEV__ and no DSN)', () => {
    const { crash, sentry } = load();
    expect(crash.initCrashReporting()).toBe(false);
    expect(sentry.init).not.toHaveBeenCalled();
  });

  it('ignores a value that is not an https DSN', () => {
    const { crash, sentry } = load();
    expect(crash.initCrashReporting({ dsn: 'changeme', isDev: false })).toBe(false);
    expect(sentry.init).not.toHaveBeenCalled();
  });

  it('starts once in a release build with a DSN, for errors only', () => {
    const { crash, sentry } = load();
    expect(crash.initCrashReporting({ dsn: DSN, isDev: false })).toBe(true);
    expect(crash.initCrashReporting({ dsn: DSN, isDev: false })).toBe(true);
    expect(sentry.init).toHaveBeenCalledTimes(1);

    const options = sentry.init.mock.calls[0][0];
    expect(options).toMatchObject({
      dsn: DSN,
      sendDefaultPii: false,
      tracesSampleRate: 0,
      enableAutoPerformanceTracing: false,
      enableLogs: false,
      attachScreenshot: false,
      attachViewHierarchy: false,
      enableAutoSessionTracking: false,
      enableNetworkBreadcrumbs: false,
      enableAutoBreadcrumbTracking: false,
    });
    // Any replay option, even 0, would add the replay integration
    expect(options).not.toHaveProperty('replaysSessionSampleRate');
    expect(options).not.toHaveProperty('replaysOnErrorSampleRate');
    expect(options).not.toHaveProperty('profilesSampleRate');
    expect(options).not.toHaveProperty('release');
    expect(options).not.toHaveProperty('dist');

    const defaults = [
      'ReactNativeErrorHandlers',
      'MobileReplay',
      'Screenshot',
      'ViewHierarchy',
      'HermesProfiling',
      'MobileFeedback',
      'Dedupe',
    ].map((name) => ({ name }));
    expect(options.integrations(defaults).map((i: { name: string }) => i.name)).toEqual([
      'ReactNativeErrorHandlers',
      'Dedupe',
    ]);

    // The hooks are the scrubbers
    expect(options.beforeBreadcrumb({ category: 'console', message: EMAIL })).toBeNull();
    expect(JSON.stringify(options.beforeSend(realisticEvent()))).not.toContain(EMAIL);

    const App = () => null;
    expect(crash.wrapRootComponent(App)).toEqual({ wrapped: App });
    expect(sentry.wrap).toHaveBeenCalledWith(App, {
      touchEventBoundaryProps: expect.objectContaining({
        extractTextFromChildren: false,
        enableRageTapDetection: false,
      }),
    });
    const error = new Error('render failed');
    crash.reportRenderError(error, '\n    in HomeScreen');
    expect(sentry.captureException).toHaveBeenCalledWith(error, {
      contexts: { react: { componentStack: '\n    in HomeScreen' } },
    });
  });

  it('sends nothing while development mock data is on', () => {
    const { crash, sentry } = load();
    crash.initCrashReporting({ dsn: DSN, isDev: false });
    const { mockMode } = require('../../src/dev/dev-tools');
    mockMode.set(true);
    try {
      expect(sentry.init.mock.calls[0][0].beforeSend(realisticEvent())).toBeNull();
    } finally {
      mockMode.set(false);
    }
  });
});
