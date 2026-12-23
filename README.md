# Pousar

A mobile app for Canadian permanent-residence applicants: record the milestones of your own
application, see the processing-time estimate IRCC publishes for applications like yours, and
compare step durations with other users.

Not affiliated with IRCC or the Government of Canada.

## What it does

- **Timeline**: record each milestone (submission, AOR, biometrics, medicals, background check,
  P1, P2, eCOPR, PR card) with a date and optional notes.
- **IRCC's published estimate**: choose your program and the date IRCC received your application; the app
  shows IRCC's published estimate of time left and people ahead for that month.
- **Your current step**: how long you have waited for the step you are on, next to what is
  typical for other users.
- **Community statistics**: median and middle-half range of days per step, from dates reported
  by app users. A month only appears once at least 5 people have reported it.
- **Account**: email sign-in, email confirmation (optional, but needed to be counted in community
  statistics), password reset, and in-app account deletion.
- **English and French**: the app follows the device language (French for any `fr` locale,
  English otherwise); **Settings > Language / Langue** overrides it.

## Stack

- **App**: Expo SDK 58 (React Native 0.88, React 19), TypeScript, NativeWind, React Navigation.
- **Server** (`server/`): Node 24, Hono, plain Postgres. One container plus one database, with
  no dependency on a hosted platform. See [server/README.md](server/README.md).

## Getting started

Requires Node 22.13 or newer (`.nvmrc` pins 24).

```bash
npm install
cp .env.example .env   # set EXPO_PUBLIC_API_URL to your server (see server/README.md)
npm run ios            # or: npm run android
```

The app uses native modules, so it runs in a development build, not Expo Go.

The app ID is `app.northedge.prtimeline` on both platforms. Builds made before 22 December 2026 used
`com.timeline.pr`: a new build installs beside them and starts without their data. If your `ios/` or
`android/` folder dates from then, run `npx expo prebuild --clean` once.

The app was called PR Timeline until 23 December 2026. What people never see, or cannot be changed,
keeps the old name: the app ID, the Expo slug (`timeline-pr`), the URL scheme (`timelinepr`), the
Sentry project (`pr-timeline`) and the API address (`prcanada-api.northedge.app`). The website moved
from `prcanada.northedge.app` to `pousar.northedge.app`; the old address redirects.

| Command | What it does |
| --- | --- |
| `npm start` | Start the Metro dev server |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | ESLint and Prettier check |
| `npm test` | Jest tests |

## Configuration

Public settings are `EXPO_PUBLIC_*` variables (see `.env.example`). Locally they come from `.env`;
for EAS builds, set the same names as EAS environment variables for each environment.

## Languages (English and French)

All user-facing text is in `src/i18n/`:

- `messages/en.ts` is the reference dictionary; `messages/fr.ts` must have the same keys and
  placeholders (a test checks this). Its header lists the French terms used (courriel, CRP
  électronique, carte RP, IRCC's program names) so the app and the website stay consistent.
- `t(key, params)` returns a message, `tp(key, count, params)` a plural (`one`/`other`; French
  treats 0 and 1 as singular). Number parameters are formatted for the language. Both take an
  optional language; by default they use the current one (`getLanguage()`).
- Dates and numbers: `src/i18n/format.ts` and `src/utils/dates.ts` (`12 mai 2026`, `1er mai`,
  `60 900` with a narrow no-break space). Dates are formatted from their digits, never through
  the time zone.
- French typography (a no-break space before `: ; ? !` and inside `« »`, typographic apostrophe)
  is applied to the whole French dictionary by `withFrenchSpacing`.
- IRCC's published text is English. `src/i18n/ircc-text.ts` rebuilds the wordings it recognises
  in French ("About 1 month left" -> "Environ 1 mois restant") and shows anything else as IRCC
  published it.
- API errors are shown from their `code` (`src/lib/api-errors.ts`); the server's English
  `message` never reaches the screen.
- The language choice is saved on the device (AsyncStorage `app.language`; absent means "follow
  the device") and applied at once. Screens call `useLanguage()` so they re-render.
- The app sends its language as `locale` when it asks the server to email a code, so those
  emails are in the same language (see server/README.md, "Email language").
- `app.json` declares English and French to iOS and Android (`expo-localization`
  `supportedLocales`, `languages/*.json`), so the system lists the app under both languages and Android
  13+ offers a per-app language setting.

Development-only screens and messages (mock data, the dev menu) stay in English.

## Crash reporting

Release builds can send crash and error reports to [Sentry](https://sentry.io)
(`@sentry/react-native`, set up as in Expo's and Sentry's Expo guides). Everything is in
`src/lib/crash-reporting.ts`.

- **Off unless a DSN is set.** `EXPO_PUBLIC_SENTRY_DSN` empty means no Sentry init, no network and
  no warnings. It is never on in development (`__DEV__`), so never with mock data.
- **Errors and crashes only.** No tracing (`tracesSampleRate: 0`), session replay, profiling,
  logs, screenshots, view hierarchy, release-health sessions or feedback widget;
  `sendDefaultPii: false`.
- **No personal data.** No user is set. `beforeSend` rebuilds each event from an allowlist (error
  type and message, stack trace, app version and build, device model, OS version, time) and
  `beforeBreadcrumb` drops console breadcrumbs and reduces HTTP ones to method, path template
  (`/v1/timeline/:id`) and status. Emails, bearer tokens, dates, 6-digit codes and query strings
  are removed from all text. Tests: `__tests__/lib/crash-reporting.test.ts`.
  Native crashes (Objective-C/Swift/Java/C++) are sent by the native SDK at the next launch and do
  not go through `beforeSend`; its own breadcrumbs are switched off, but its device context is
  fuller (for example memory and locale) and may include a random per-install ID. Turn on
  "Prevent Storing of IP Addresses" and the default data scrubbers in the Sentry project's
  security and privacy settings as a second layer.
- **Release and dist** come from the installed binary: `<bundle id>@<version>+<build number>` and
  the build number, so a report matches one EAS build.
- **Over-the-air updates.** When the app runs an update from EAS Update, the SDK's `ExpoContext`
  integration tags each event with `expo.updates.update_id`, `expo.updates.channel` and
  `expo.updates.runtime_version` and adds an `ota_updates` context (whether a downloaded or the
  embedded bundle is running, and whether expo-updates fell back after a failed launch). The
  scrubber keeps exactly those technical fields, each only if it has the expected format (a UUID,
  a channel or version name, a boolean), and drops the update's creation time. expo-updates
  breadcrumbs ("Checking for update", "Update check failed") keep their message but no data. A
  launch that falls back to the embedded bundle after an update failed is reported as a warning
  event tagged `expo.updates.emergency_launch`.

Sentry organization `cr-m6`, project `pr-timeline`. Setup:

1. The project's DSN is in `EXPO_PUBLIC_SENTRY_DSN` in the `preview` and `production` profiles of
   `eas.json` (a DSN is a public identifier, not a secret). The `development` profile has none.
   Builds take it from `eas.json`; updates take it from the EAS environment (see
   [Over-the-air updates](#over-the-air-updates-eas-update)).
2. For readable stack traces, the owner creates an organization auth token in Sentry
   (**Settings > Auth Tokens**) and adds three EAS environment variables to the `preview` and
   `production` environments. Never put the token in the repository.

   ```bash
   eas env:set --environment preview --environment production --name SENTRY_AUTH_TOKEN --visibility sensitive
   eas env:set --environment preview --environment production --name SENTRY_ORG --value cr-m6 --visibility plaintext
   eas env:set --environment preview --environment production --name SENTRY_PROJECT --value pr-timeline --visibility plaintext
   ```

   Use **sensitive**, not **secret**, for the token: source maps of an update are uploaded from
   your machine (see [Shipping an update](#shipping-an-update)), and EAS never releases secret
   values outside its build servers.

Source maps and iOS debug symbols are uploaded during the native release build by the
`@sentry/react-native/expo` config plugin (configured in `app.json`, adjusted by `app.config.js`).
Builds do not fail when those variables are missing:

- If any of the three variables is missing, `app.config.js` sets the plugin's
  `disableAutoUpload: true`, which writes `export SENTRY_DISABLE_AUTO_UPLOAD=true` into the Xcode
  build phases and `shouldSentryAutoUploadGeneral = false` into `android/app/build.gradle`: the
  upload steps are skipped and the app is bundled as usual. (Ignoring the error alone is not
  enough: without an org, sentry-cli stops before running the iOS JavaScript bundler.)
- When all three are set, `SENTRY_ALLOW_FAILURE=true` (in both profiles' `env`) turns an upload
  failure, such as an expired token, into a build warning.

Never commit an auth token: for local release builds, put it in `.env.local` (gitignored).

## Over-the-air updates (EAS Update)

`expo-updates` is installed and configured for EAS Update (project
`3d68fe1e-b7fc-418b-b556-96a2f6238cbc`, owner `carlosrenan`):

- `app.json`: `"runtimeVersion": { "policy": "appVersion" }` and
  `"updates": { "url": "https://u.expo.dev/3d68fe1e-b7fc-418b-b556-96a2f6238cbc", "checkAutomatically": "ON_LOAD", "fallbackToCacheTimeout": 0 }`.
  `expo prebuild` writes these into `Expo.plist` and `AndroidManifest.xml`.
- `eas.json`: the `preview` profile builds on channel `preview`, `production` on channel
  `production`. The `development` profile has no channel: development builds load JavaScript from
  Metro and never check for updates themselves.
- **Behaviour in release builds**: at launch the app starts at once with the newest bundle it
  already has (the one in the binary, or the last update downloaded); it never waits for the
  network. It checks for an update in the background and downloads it; the update runs at the
  next cold start (close the app completely and reopen it, up to twice). There is no in-app
  prompt. If an update crashes at launch, expo-updates goes back to the previous bundle.
- **Settings** shows which code is running: `Version 1.0.0 (12)` for the bundle in the binary,
  `Version 1.0.0 (12) · update 0f3c1a2b` (first 8 characters of the update ID) for a downloaded
  update (`src/utils/app-version.ts`).
- **Privacy**: the update check sends the device's IP address and technical details to Expo; the
  privacy policy (`site/public/privacy.html`, `site/public/fr/privacy.html`) describes it.

### Runtime version: `appVersion`

An update reaches only builds with the same runtime version. With the `appVersion` policy the
runtime version is the `version` in `app.json` (`1.0.0`). EAS manages the build numbers
(`appVersionSource: "remote"`, `autoIncrement`), but **not** `version`: you change it by hand.

`fingerprint` (a hash of everything native, so it changes on its own) is not used:

- Expo's deployment guide still calls it experimental and recommends `appVersion`, and
  `eas update:configure` chose `appVersion` for this project.
- Here it would not be stable from one machine to the next: `app.config.js` sets the Sentry
  plugin's options from `SENTRY_*` variables, and the fingerprint differs with and without them.
  An update published from a laptop could then get a different runtime version from the EAS build
  and silently never reach anyone.

What that means in practice:

| Change | What to ship |
| --- | --- |
| JavaScript/TypeScript code, text and translations, JavaScript-only npm packages, images and fonts loaded with `require`/`import`, `EXPO_PUBLIC_*` values | An update (`eas update`) |
| Adding, removing or upgrading a package with native code (any `expo-*` module, `@sentry/react-native`, `react-native-*` with `ios/`/`android/` code), an Expo SDK or React Native upgrade, config plugins, `app.json`/`app.config.js` fields that `expo prebuild` writes to the native projects (plugins, permissions, icon, splash, bundle ID, scheme, `infoPlist`, `locales`, `updates`, `runtimeVersion`) | **Bump `version` in `app.json` first** (for example `1.0.0` -> `1.1.0`), then a new store build. Updates published after that go only to the new build. |

If native code changes and `version` is not bumped, an update would be sent to binaries that lack
that native code and could crash them. When unsure whether a change is native, compare the
project with the last store build: `eas fingerprint:compare --build-id <build ID> --environment production`
(a difference limited to the Sentry plugin's `organization`, `project` or `disableAutoUpload`
comes from environment variables and does not matter).

Optional hardening, not set up: [code signing for
updates](https://docs.expo.dev/eas-update/code-signing/), so the app only runs updates signed
with a private key you hold, even if the Expo account were compromised.

### Before the first update

1. **EAS environment variables.** `eas update --environment <name>` builds the bundle with the
   variables of that EAS environment only. It does not read the `env` of the build profiles in
   `eas.json`, and it ignores `.env`. Without them the update would have no API URL. Create them
   in both environments (once), with the same values as `eas.json`:

   ```bash
   eas env:set --environment preview --environment production --visibility plaintext --name EXPO_PUBLIC_API_URL --value https://prcanada-api.northedge.app
   eas env:set --environment preview --environment production --visibility plaintext --name EXPO_PUBLIC_PRIVACY_POLICY_URL --value https://pousar.northedge.app/privacy
   eas env:set --environment preview --environment production --visibility plaintext --name EXPO_PUBLIC_SUPPORT_URL --value https://pousar.northedge.app/support
   eas env:set --environment preview --environment production --visibility plaintext --name EXPO_PUBLIC_SENTRY_DSN --value <DSN from eas.json>
   ```

   Check with `eas env:list production` and `eas env:list preview`. Keep these values the same as
   in `eas.json`, and the same in both environments (promoting an update from preview to
   production reuses the preview bundle).
2. **New builds.** Builds made before `expo-updates` was added can never receive updates. Make a
   preview build (`eas build --profile preview`) and production builds
   (`eas build --profile production`) and install them.

### Shipping an update

```bash
# 1. Publish to the preview channel (internal testers)
eas update --channel preview --environment preview --message "Fix the date picker on Android"

# 2. Upload the update's source maps to Sentry (from dist/, which eas update just wrote).
#    Needs SENTRY_AUTH_TOKEN, SENTRY_ORG and SENTRY_PROJECT in the EAS environment (see Crash reporting)
eas env:exec preview 'npx @sentry/expo-upload-sourcemaps dist'

# 3. On a preview build: close and reopen the app (up to twice), then check
#    Settings shows "· update <id>" and the change works.

# 4. Promote the same bundle to production
eas update:republish --channel preview --destination-channel production --message "Fix the date picker on Android"
```

Source maps are matched to crash reports by debug ID, so the upload in step 2 also covers the
republished production update. To publish straight to production instead, use
`eas update --channel production --environment production --message "..."` and upload its source
maps with `eas env:exec production 'npx @sentry/expo-upload-sourcemaps dist'`.

Optional: `--rollout-percentage 10` on `eas update` or `eas update:republish` sends the update to
a share of devices first; `eas update:edit` changes the share later.

**Rollback**: `eas update:rollback` (it asks which update group; it republishes the update before
it, or tells devices to go back to the bundle in the binary if there is none). Devices pick it up
at their next launches, like any update.

## Backend

Everything is in `server/`: email and password accounts, the timeline and application profile,
community statistics, and a daily import of IRCC's published processing-time file.
[server/README.md](server/README.md) covers running it locally, its tests, the API, and deploying
it to Coolify (one application from `server/Dockerfile` plus one Postgres database).

Password-reset and email confirmation codes are sent by email, so production needs
`CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_EMAIL_TOKEN` and `MAIL_FROM` set on the server (or `SMTP_URL`
instead of the first two).

## Mock data (development only)

`src/dev/` holds mock data and UI demo screens for testing without a backend. In a development
build, a dashed "DEV" bar on the Timeline and Statistics screens switches mock data on and off and
opens the UI demo, and the login screen has an "Explore with mock data" button that needs no
server. Mock data is read-only, always off at start-up, and is not included in release bundles:
every use is behind a literal `__DEV__` check, which Metro strips.

Production code must not import from `src/dev/` at module scope, other than `dev-tools`.

## Data sources and licence

Official figures come from IRCC's "Check processing times" data, published by the Government of
Canada under the canada.ca terms and conditions (non-commercial reproduction with attribution).
Adding advertising or paid features requires Crown copyright clearance first.

## Releasing

[docs/release/OWNER-CHECKLIST.md](docs/release/OWNER-CHECKLIST.md) lists the steps for the first store
release, with the store listing, privacy answers and dependency audit next to it.

`eas.json` defines development, preview and production profiles, and the EAS project is linked in
`app.json`. Before the first build: deploy the server, set `EXPO_PUBLIC_API_URL`,
`EXPO_PUBLIC_PRIVACY_POLICY_URL` and `EXPO_PUBLIC_SUPPORT_URL` as EAS environment variables (or keep the
values in `eas.json`), and replace the placeholder icon and
splash in `assets/`. For over-the-air updates and the `version` rule for store builds, see
[Over-the-air updates](#over-the-air-updates-eas-update).
