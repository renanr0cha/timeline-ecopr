# PR Timeline

A mobile app for Canadian permanent-residence applicants: record the milestones of your own
application, see the official IRCC processing-time estimate for applications like yours, and
compare step durations with other users.

Not affiliated with IRCC or the Government of Canada.

## What it does

- **Timeline**: record each milestone (submission, AOR, biometrics, medicals, background check,
  P1, P2, eCOPR, PR card) with a date and optional notes.
- **Official estimate**: choose your program and the date IRCC received your application; the app
  shows IRCC's published estimate of time left and people ahead for that month.
- **Your current step**: how long you have waited for the step you are on, next to what is
  typical for other users.
- **Community statistics**: median and middle-half range of days per step, from dates reported
  by app users. A month only appears once at least 5 people have reported it.
- **Account**: email sign-in, password reset, and in-app account deletion.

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

| Command | What it does |
| --- | --- |
| `npm start` | Start the Metro dev server |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | ESLint and Prettier check |
| `npm test` | Jest tests |

## Configuration

Public settings are `EXPO_PUBLIC_*` variables (see `.env.example`). Locally they come from `.env`;
for EAS builds, set the same names as EAS environment variables for each environment.

## Backend

Everything is in `server/`: email and password accounts, the timeline and application profile,
community statistics, and a daily import of IRCC's published processing-time file.
[server/README.md](server/README.md) covers running it locally, its tests, the API, and deploying
it to Coolify (one application from `server/Dockerfile` plus one Postgres database).

Password-reset codes are sent by email, so production needs `SMTP_URL` and `MAIL_FROM` set on the
server.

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

`eas.json` defines development, preview and production profiles, and the EAS project is linked in
`app.json`. Before the first build: deploy the server, set `EXPO_PUBLIC_API_URL`,
`EXPO_PUBLIC_PRIVACY_POLICY_URL` and `EXPO_PUBLIC_SUPPORT_URL` as EAS environment variables (or keep the
values in `eas.json`), and replace the placeholder icon and
splash in `assets/`.
