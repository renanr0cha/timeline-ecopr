# timeline-ecopr API

Small self-hosted backend for the timeline-ecopr mobile app: accounts, timeline
milestones, the user's PR application, community step-time statistics and
IRCC's official processing-time estimates. It is **one API container + one plain
Postgres database**, with no dependency on a hosted platform.

- Node 24 (TypeScript run directly with Node's built-in type stripping; `tsc` is used only to type-check)
- Hono + `@hono/node-server`, `pg` (no ORM), `zod`, `nodemailer`
- Passwords: `node:crypto` scrypt. Sessions: opaque random tokens, only their sha256 is stored.
- Plain SQL migrations applied at boot; IRCC data downloaded daily by an in-process scheduler.

```
server/
  Dockerfile, .dockerignore, .env.example
  migrations/                   schema (0001_init.sql, then numbered changes)
  src/
    index.ts                    entry point (env -> migrations -> HTTP -> scheduler; graceful shutdown)
    app.ts                      Hono app: middleware, routes, error handling
    config.ts                   env validation
    migrate.ts                  migration runner (schema_migrations, one transaction per file, advisory lock)
    db.ts, logger.ts, mail.ts, scheduler.ts, validation.ts, errors.ts
    auth/                       scrypt, tokens, sessions
    middleware/                 auth, rate limit, client IP
    routes/                     auth, me, timeline, application, stats, official
    ircc/parse.ts               IRCC parser (pure, no I/O)
    ircc/ingest.ts              flpt file: fetch -> sha256 -> dedupe -> parse -> store
    ircc/ingest-ptime.ts        non-country processing times (PR card): same flow
    cli/ingest.ts               `npm run ingest`
    cli/demo-account.ts         `npm run demo-account` (store reviewers' account)
  test/                         node:test integration tests (real Postgres in Docker)
```

## Run locally

Requires Node 24 and Docker.

```sh
cd server
nvm use 24                      # or any Node >= 24
npm ci

# a local Postgres (any 13+ works)
docker run -d --name timeline-ecopr-dev-pg -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=timeline_ecopr -p 127.0.0.1:5432:5432 postgres:16

cp .env.example .env            # DATABASE_URL already points at the container above
npm run dev                     # http://localhost:3000, restarts on file changes
curl http://localhost:3000/healthz
```

`npm run dev` loads `.env`; `npm start` (what the image runs) reads only the real
environment. Without `CLOUDFLARE_*` or `SMTP_URL`, password-reset and email confirmation codes
are printed in the log (development only). Set `INGEST_ENABLED=false` in `.env` if you don't want the
IRCC download 30 s after every restart. To ingest once by hand:

```sh
node --env-file=.env src/cli/ingest.ts     # same as `npm run ingest` with the env loaded
```

To point the app at it: in the Expo app, set the API base URL to
`http://<your LAN IP>:3000` (a device cannot reach `localhost` of your Mac).

## Tests

```sh
cd server
npm run typecheck
npm test
```

`npm test` starts a throwaway `postgres:16` container on a random local port
(name `timeline-ecopr-test-pg-<random>`, data on tmpfs), creates a separate
database per test file, runs every `test/**/*.test.ts` with `node:test`, and
removes the container afterwards (also on failure). Options:

- `TEST_DATABASE_URL=postgres://...` uses an existing server instead of Docker
  (the role must be allowed to `CREATE DATABASE`).
- `IRCC_FULL_FILE=/path/to/flpt-en.json npm test` also parses and ingests a full
  downloaded IRCC file (the repo only holds a trimmed fixture,
  `test/fixtures/flpt-trimmed.json`).
- `npm test -- --test-name-pattern=reset` runs a subset (the runner uses
  `--test-force-exit`, so files with no matching test end at once).

## Deploy on Coolify

One Postgres database resource + one application resource, in the same Coolify
project/environment (they then share Coolify's Docker network).

### 1. Database

1. Project -> environment -> **+ New** -> **Database** -> **PostgreSQL** (16 or 17).
2. Name it e.g. `timeline-ecopr-db`. Leave "Make it publicly available" **off**.
3. Optional on a small VPS: under **Configuration**, add a custom `postgresql.conf`
   with e.g. `shared_buffers = 64MB`, `max_connections = 30`.
4. **Start** it, then copy **Postgres URL (internal)**
   (`postgres://postgres:<password>@<container-name>:5432/postgres`).
5. **Backups** tab: add a scheduled backup (daily) to S3 or local storage.

The API creates its tables on first boot. It needs the `citext` extension, which
the default `postgres` superuser can create.

### 2. Application

1. **+ New** -> **Application** -> **Public Repository** (or **Private Repository**
   with the GitHub App / deploy key) -> repository URL, branch.
2. **Build Pack: Dockerfile**.
3. **Base Directory: `/server`**, Dockerfile location `/Dockerfile`.
4. **Ports Exposes: `3000`**.
5. **Domains**: `https://api.your-domain.example` (create a DNS `A` record for it
   pointing at the VPS first; Traefik gets the Let's Encrypt certificate).
6. **Environment Variables** (runtime, not "Build Variable"):

   | name | value |
   | --- | --- |
   | `DATABASE_URL` | the internal Postgres URL from step 1 (tick **Is Literal** so `$` in the password is not interpolated) |
   | `CLOUDFLARE_ACCOUNT_ID` | the Cloudflare account where the domain in `MAIL_FROM` is set up under Email Service > Email Sending (password reset and email confirmation need email) |
   | `CLOUDFLARE_EMAIL_TOKEN` | an API token of that account with only **Email Sending: Edit**; the account needs Workers Paid |
   | `SMTP_URL` | instead of `CLOUDFLARE_*`, e.g. `smtp://user:pass@smtp.provider.com:587` (see the note on ports below) |
   | `MAIL_FROM` | e.g. `Pousar <no-reply@your-domain.example>` (required with either) |

   `NODE_ENV=production` and `PORT=3000` are already set in the image. Leave the
   other variables at their defaults unless you need them (table below).

   SMTP ports: use port 587 with `smtp://`; the connection then upgrades with
   STARTTLS (append `?requireTLS=true` to refuse to send without it). Some hosts,
   Hetzner included, block outbound ports 465 and 25, so mail on those ports never
   leaves the VPS. Use `smtps://` only with port 465, never with 587. Percent-encode
   special characters in the credentials: an `@` in the username (e.g.
   `me@example.com`) must be written `%40` (`smtp://me%40example.com:pass@host:587`).
7. **Health Check** (Advanced / Healthcheck): enabled, path **`/healthz`**, port
   `3000`, method GET, expected 200. The image also declares a Docker `HEALTHCHECK`.
8. Optional: **Resource Limits** -> memory 256 MB (idle usage is ~55 MB).
   **Watch Paths**: `server/**`, so app-only commits don't redeploy the API.
9. **Deploy**. The log should show `migration applied`, `listening`, and ~30 s
   later `ingest: inserted` (or `ingest: unchanged`) and `ingest ptime_nc: inserted`
   (or `unchanged`).
10. Check: `curl https://api.your-domain.example/healthz` -> `{"ok":true}`.

To ingest IRCC data immediately: application -> **Terminal** -> `npm run ingest`.

Zero-downtime rolling deploys are safe: migrations take an advisory lock, and the
old container drains in-flight requests on SIGTERM (10 s grace).

### Demo account for store reviewers

App review needs an account to sign in with. It is created by hand, never at
boot, and no password is stored in the repository. In the application's
**Terminal** on Coolify:

```sh
DEMO_ACCOUNT_EMAIL=app-review@your-domain.example npm run demo-account -- create
```

It prints a generated password once (set `DEMO_ACCOUNT_PASSWORD`, 16 characters
or more, to choose it instead; that leaves it in the shell history). The address
must start with `app-review`, so the command can never touch a user's account.
Running `create` again resets the account: new password, sample data restored,
sessions ended. Use it if a reviewer deleted or changed the account. `remove`
deletes it. The account's email stays unconfirmed and it does not share its
dates, so the sample data never enters community statistics.

## Environment variables

| name | default | |
| --- | --- | --- |
| `DATABASE_URL` | (required) | `postgres://` or `postgresql://` URL. `?sslmode=require` etc. are honoured. |
| `PORT` | `3000` | HTTP port. |
| `NODE_ENV` | `development` (`production` in the image) | In production reset and confirmation codes are never logged. |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_EMAIL_TOKEN` | unset | Send through Cloudflare Email Sending over HTTPS. Set both or neither; they win over `SMTP_URL`. A failed send is logged with Cloudflare's code: `401` wrong token, `403` sender or plan refused (`CF_10208`: not on Workers Paid), `429` daily limit reached. |
| `SMTP_URL` | unset | `smtp://` or `smtps://` URL for nodemailer. Prefer `smtp://user:pass@host:587` (STARTTLS); `smtps://` only with port 465, which some hosts (Hetzner) block along with 25. Write an `@` in the username as `%40`. With neither: reset and confirmation codes are logged in non-production; in production a warning is logged at boot and codes are not delivered (the requests still succeed). |
| `MAIL_FROM` | unset | Sender; required with `CLOUDFLARE_*` or `SMTP_URL`. |
| `CORS_ORIGIN` | unset | Comma-separated allowed origins, or `*`. Unset: no CORS headers (native apps don't need them). |
| `INGEST_ENABLED` | `true` | `false` disables the daily IRCC download (the scheduler still purges expired sessions). |
| `TRUSTED_PROXY_HOPS` | `1` | Proxies in front of the app that append to `X-Forwarded-For` (1 = Traefik). The client IP is taken that many entries from the right; left-most (client-supplied) entries are ignored. `0` ignores the header. |
| `AUTH_RATE_LIMIT_PER_MINUTE` | `10` | Requests per minute per client IP across all `/v1/auth/*` routes. |
| `STATS_MIN_ACCOUNT_AGE_DAYS` | `7` | Accounts younger than this many days are left out of community statistics (pairs and waiting counts). `0` disables the minimum. |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn`, `error`. |

Invalid configuration stops the process at boot with a message naming the
variable (never its value).

## Operations notes

- **Logs**: one JSON object per line on stdout/stderr (`ts`, `level`, `msg`, ...).
  Request lines carry method, path (no query string), status and duration. No
  emails, tokens, passwords, codes or IPs are logged (the only exception: reset
  and confirmation codes in non-production when SMTP is not configured).
- **Database pool**: at most 5 connections, 15 s statement timeout.
- **Rate limiting** is in memory, per container, fixed windows; it resets on
  restart. Per IP: one-minute windows on `/v1/auth/*` (many users behind one
  carrier-grade NAT share an IP). Per account: 10 failed sign-ins per email per
  15 minutes. Running more than one container would need a shared store.
- **Scheduler**: first run 30 s after boot, then every 24 h: IRCC ingestion
  (both files, see "IRCC data"; one failing does not stop the other), and
  deletion of expired sessions, expired reset and email confirmation codes, and
  reset/confirmation issue history older than 24 h. Failures are logged, never fatal.
- **Migrations**: add `migrations/NNNN_name.sql` (next number). Each file runs
  once, in a transaction. Never edit an applied file (a warning is logged if its
  checksum changes).

## IRCC data

Two public IRCC files are downloaded once a day, with the same safeguards: a
plain User-Agent, a 60 s timeout, a size limit (20 MB for flpt, 1 MB for
ptime_nc), sha256 change detection, and errors logged, never thrown.

Every download attempt, for either file, is recorded in `official_ingest_runs`
(`source` = `flpt` or `ptime_nc`; `status` = `inserted`, `unchanged` or
`failed` with a short `reason`). This is what `checked_at` in the API is read
from, so "checked today, nothing changed" can be told apart from "the daily job
stopped". Archive seeding (below) records `seeded` rows, which are not checks.

### Archived releases (seed data)

IRCC does not publish past versions of these files, so `seed/` bundles copies
of earlier releases from the Internet Archive (Government of Canada content;
sources, capture URLs and regeneration steps in `seed/README.md`):

- `seed/flpt/`: 15 releases of flpt-en.json, IRCC dates 2025-10-09 to
  2026-12-07, original bytes gzipped (about 430 KB), listed in `manifest.json`.
- `seed/pr-card-history.json`: `pr_card.new_pr` from 94 monthly captures of
  the ptime_nc file, IRCC dates 2018-08-26 to 2026-11-25 (about 40 KB).

At every boot, after migrations and without delaying startup
(`src/ircc/seed.ts`), each bundled release that is not already stored is
inserted through the same code as a live download: same parser, same tables.
A release counts as already stored when a snapshot of the same source has the
same sha256 or the same IRCC date, so releases the daily job already
downloaded (in production, the 2026-11-17 and 2026-12-07 flpt files) are
skipped. Seeded snapshots have `origin = 'archive'`, `archive_url` = the
capture URL and `fetched_at` = the capture time; downloads have
`origin = 'live'`. Each stored release adds a `seeded` run row. The log says
`archive seed: stored` with counts once, then `archive seed: nothing to do` on
later boots; errors are logged and never stop the server. The first daily
ingest waits for seeding to finish.

### flpt (future processing times)

Source: <https://www.canada.ca/content/dam/ircc/documents/json/flpt-en.json>
(IRCC "future processing times", updated monthly). It is fetched with a plain,
honest User-Agent (a browser-like one reportedly times out). Each distinct file
(sha256) is stored once in `official_snapshots` with its parsed rows in
`official_program_estimates` and `official_cohort_estimates`; identical
downloads are skipped. If the parser finds no rows (structure change), nothing
is stored and an error is logged, so a fixed parser can ingest the same file later.

- Program keys have an optional `-roc` / `-quebec` suffix; keys without one are
  stored with region `all` and match either application region (an exact region
  match wins).
- Cohort keys are `<program>-YYYY/MM`, covering application months from 2016-01
  to the month before the update. IRCC publishes nothing for `fst` or `other`.
- `wait-times` strings map to `status`: `estimate` (with `months_left`),
  `over_10y`, `need_more_time`, `no_data`; the original text is kept in `raw_text`.
  "Less than N people" gives a null `people_ahead` with the text kept.

### ptime_nc (processing times not by country): PR card

Source: <https://www.canada.ca/content/dam/ircc/documents/json/data-ptime-non-country-en.json>
(under 1 KB; IRCC's processing-times page says "Updated weekly"). Observed
structure (December 2026): `default-update.lastupdated` ("December 9, 2026") and
sections of `key: "text"` pairs, e.g. `pr_card.new_pr` ("37 days", a PR card for
a new permanent resident), `pr_card.existing_pr` ("51 days"), `citizenship.*`,
`iec.*`.

Only `pr_card.new_pr` is extracted, as step `ecopr_to_pr_card`, into
`official_step_times` (one row per step per stored snapshot, so the history is
kept). Values like "37 days", "5 weeks", "2 months", "1 year" (optionally
"About ...") become whole days (a month is 365.25/12 days); anything else, e.g.
"Not enough data", is stored with `days` null and the text in `raw_text`. The
whole file is kept in `official_snapshots.raw` (source `ptime_nc`), so other
figures can be extracted later. If `pr_card.new_pr` is missing (structure
change), nothing is stored and the run is recorded as failed.

## API

JSON in and out. Dates are `YYYY-MM-DD`; timestamps are ISO 8601 UTC strings.
Authenticated routes need `Authorization: Bearer <token>`. Request bodies are
limited to 16 KB.

### Errors

```json
{ "error": { "code": "validation_error", "message": "entry_date: must not be in the future" } }
```

| status | code | when |
| --- | --- | --- |
| 400 | `validation_error` | malformed JSON or invalid fields (message names the field) |
| 400 | `invalid_email`, `weak_password`, `invalid_code`, `code_expired`, `too_many_attempts` | auth routes, see below |
| 401 | `unauthorized` | missing, invalid or expired token |
| 401 | `invalid_credentials` | sign-in failed |
| 404 | `not_found` | unknown route, or a resource that is not the caller's |
| 409 | `email_taken`, `duplicate_entry` | see below |
| 413 | `payload_too_large` | body over 16 KB |
| 429 | `rate_limited` | per-IP auth limit, the per-account sign-in throttle, or the email confirmation code limits (`Retry-After` header in seconds) |
| 500 | `internal_error` | anything unexpected (details only in the server log) |
| 503 | `unavailable` | `/healthz` when the database is unreachable |

### Health

`GET /healthz` -> `200 {"ok": true}` (runs `select 1`), or `503` with `unavailable`.

### Auth

Sessions last 90 days from last use (sliding; extended at most once a day).
Tokens are 43-character base64url strings (32 random bytes).

- `POST /v1/auth/signup` `{email, password, locale?}` -> `201 {token, user: {id, email, email_verified: false}}`.
  `400 invalid_email` (missing or not an email, max 254 chars), `400 weak_password`
  (8 to 200 characters), `409 email_taken` (case-insensitive). Also emails a
  6-digit confirmation code (in the background; a failed send does not fail
  the signup). The account works without confirming. `locale` (optional, see
  "Email language" below) picks the language of that email.
- `POST /v1/auth/signin` `{email, password}` -> `200 {token, user: {id, email, email_verified}}`.
  `401 invalid_credentials` with the same body and similar timing whether or not
  the email exists. `400 validation_error` if either field is not a string.
  After 10 failed sign-ins for the same email (case-insensitive) within 15
  minutes, every sign-in for that email, even with the right password, gets
  `429 rate_limited` until the window ends (counted from the first failure). This
  applies the same way to emails with no account, so it reveals nothing. A
  successful sign-in before the limit clears the counter.
- `POST /v1/auth/signout` (auth) -> `204`; deletes that session only.
- `POST /v1/auth/password-reset/request` `{email, locale?}` -> always `204` (for any string;
  `400 validation_error` only if `email` is not a string). If the account exists,
  emails a 6-digit code valid 15 minutes and replaces any previous code (one
  active code per account). Requests are silently ignored (still `204`, nothing
  sent, logged server-side) when a code was issued less than a minute ago, or
  when the account already got 5 codes in the last hour or 10 in the last 24 h.
- `POST /v1/auth/password-reset/confirm` `{email, code, password}` ->
  `200 {token, user}`; sets the new password, deletes the code and **all** the
  user's existing sessions, and returns a new session. It also marks the email
  as confirmed (the code reached the mailbox), so `user.email_verified` is `true`.
  `400 weak_password` (checked first, does not use up an attempt),
  `400 invalid_code` (wrong, expired, used, or too many attempts; always the same
  response). Each code allows 5 wrong guesses, then it is dead; requesting a new
  code (after the one-minute cooldown) starts a fresh counter, so someone else
  guessing cannot lock the owner out. With the issue caps that is at most
  50 guesses per account per day against 10^6 possible codes.
  Residual risk: someone who knows the email can use up the hourly/daily code
  cap (each code is emailed to the owner), delaying the owner's reset by up to
  an hour, or a day if they keep at it.
- All `/v1/auth/*` routes also share a per-IP limit (default 10 requests/minute).
  IPv6 clients are counted per /64 prefix (one client can use any address in
  its /64); IPv4 clients per address.

#### Email language (added December 2026)

Sign-up, `password-reset/request` and `email-verification/request` accept an
optional `locale`: the app's language, so the emailed code comes in English or
French. Any string starting with `fr` (`fr`, `fr-CA`, `fr_FR`) means French;
anything else, a missing field or a non-string means English, never an error,
so builds that send no `locale` keep getting English emails. The locale is
used for that one email and neither stored nor logged (each request that
sends an email carries it). API errors stay machine-readable codes with an English `message`
for developers; the app shows its own text for each `code`.
Only the email text is translated; the brand "Pousar" is not.

#### Email confirmation (added December 2026)

`users.email_verified_at` (migration 0006) records when the user proved they
receive email at their address: a confirmation code, or a completed password
reset. Accounts created before 0006 start unconfirmed. Confirming is never
required to sign in or use the API (builds that predate it keep working); it
is required to be counted in community statistics. Codes follow the reset
code rules in their own tables (`email_verifications`,
`email_verification_issues`): 6 digits, only a hash stored (bound to the user
and the address), one active code per user, valid 15 minutes, 5 wrong guesses
per code, and per account at most one code a minute, 5 an hour and 10 a day
(the signup code included). The per-IP limit applies too.

- `POST /v1/auth/email-verification/request` (auth; optional body `{locale?}`,
  no body is fine) -> `204`; emails a new code, replacing any earlier one. `204` without sending anything when the
  email is already confirmed. `429 rate_limited` with `Retry-After` (seconds)
  during the one-minute cooldown (also right after signup) or when the
  hourly/daily cap is reached.
- `POST /v1/auth/email-verification/confirm` (auth) `{code}` ->
  `200 {user: {id, email, email_verified: true}}`; also when the email was
  already confirmed (the code is then not checked). Errors, all `400`:
  `invalid_code` (wrong code, counted; or not 6 digits, not counted),
  `code_expired` (expired, or no active code: request a new one),
  `too_many_attempts` (the 5th wrong guess and every try after it, until a new
  code is requested). `validation_error` if `code` is not a string.

### Account

- `GET /v1/me` (auth) -> `{user: {id, email, email_verified}}` (`email_verified`
  added December 2026).
- `DELETE /v1/me` (auth) -> `204`; deletes the user and everything of theirs
  (sessions, reset and confirmation codes and their history, application,
  timeline entries).

### Timeline

Entry: `{id, entry_type, entry_date, notes, created_at, updated_at}`.

- `entry_type`: `submission, aor, biometrics_request, biometrics_complete,
  medicals_request, medicals_complete, background_start, background_complete,
  additional_docs, p1, p2, ecopr, pr_card`; one entry per type per user.
- `entry_date`: a real date, `>= 2015-01-01` and not after tomorrow (UTC).
- `notes`: string of at most 500 characters, or null.

Endpoints (all auth):

- `GET /v1/timeline` -> `{entries: [...]}` ordered by `entry_date` desc.
- `POST /v1/timeline` `{entry_type, entry_date, notes?, replace?: boolean}` ->
  `201 {entry}`. A second entry of the same type -> `409 duplicate_entry`, unless
  `replace: true`, which overwrites that entry's date and notes (notes become
  null if omitted) and returns `200 {entry}` (`201` if there was none).
- `PATCH /v1/timeline/:id` `{entry_type?, entry_date?, notes?}` -> `200 {entry}`.
  `notes: null` clears them; an empty object returns the entry unchanged.
  `404 not_found` if the id is not one of the caller's entries;
  `409 duplicate_entry` if the new type is already used.
- `DELETE /v1/timeline/:id` -> `204`; `404 not_found`.

### Application (one per user)

- `GET /v1/application` (auth) ->
  `{application: {program, region, application_received_date, stats_opt_in, stats_choice_explicit} | null}`.
- `PUT /v1/application` (auth)
  `{program, region, application_received_date: string|null, stats_opt_in: boolean, stats_choice_explicit?: boolean}`
  (the first four required) -> `200 {application}` (create or replace).
  - `program`: `cec, fsw, fst, pnp-ee, pnp-base, qsw, aip, caregiver,
    spousal-canada, spousal-abroad, pgp, other`
  - `region`: `roc` (rest of Canada) or `quebec`
  - `application_received_date`: same rule as `entry_date`, or null; its month
    selects the IRCC cohort
  - `stats_opt_in`: must be an explicit boolean on every PUT: missing or `null`
    is `400 validation_error`, never a default. The database default is `false`.
  - `stats_choice_explicit` (added December 2026): the current app sends `true`,
    meaning the user picked yes or no with nothing pre-selected. The server then
    stores `stats_opt_in` as sent and records the time in
    `applications.stats_choice_at`. Older builds (which showed a pre-selected
    switch) do not send it and get no error, but their `true` is not stored as a
    yes: without the marker a `false` is stored as sent, and a `true` only keeps
    an explicit yes saved earlier (otherwise it is stored as `false`);
    `stats_choice_at` is left unchanged.
  - In responses, `stats_choice_explicit` is `false` when no explicit choice has
    been recorded (rows from before migration 0004, which also set every
    existing `stats_opt_in` to `false`, or saved only by older builds). The app
    then shows neither answer selected.
  - Only `stats_opt_in = true` with a recorded explicit choice includes the
    user in community statistics (users with no application are never counted),
    and only once their email is confirmed. Saving a yes is never blocked by an
    unconfirmed email.

### Community statistics

`GET /v1/stats/community?program=<program>&transition=<aor-p2|p2-ecopr|ecopr-pr_card>`
(auth; `program` needed, `transition` optional) ->

```json
{ "stats": [ { "transition_type": "aor-p2", "start_month": "2026-08-01", "count": 12,
               "median_days": 35, "p25_days": 23, "p75_days": 48, "waiting_count": 5 },
             { "transition_type": "p2-ecopr", "start_month": "2026-08-01", "count": 6,
               "median_days": 21, "p25_days": null, "p75_days": null, "waiting_count": 0 } ],
  "quarters": [ { "transition_type": "ecopr-pr_card", "quarter": "2026-Q4",
                  "from_month": "2026-10-01", "to_month": "2026-12-01", "count": 7,
                  "median_days": 41, "p25_days": null, "p75_days": null } ] }
```

The full rules and the reasoning behind them are in the comment at the top of
`src/routes/stats.ts`; the tests that reproduce each known attack are in
`test/stats-windows.test.ts`. In short:

- One program per request. Without `program`, or with a value that is not a
  known program, the response is `{ "stats": [], "quarters": [] }` (200, not
  400, so builds that never sent it keep working). There is no "all programs"
  figure: next to a per-program one it could be subtracted to isolate the
  people of the other programs.
- Aggregates only. Only users who have an application with `stats_opt_in = true`
  and a recorded explicit choice are counted (no application = not counted), only
  accounts with a confirmed email (`users.email_verified_at`), and only accounts
  at least `STATS_MIN_ACCOUNT_AGE_DAYS` (default 7) days old. These rules apply to
  completed pairs, to `waiting_count` and to `quarters`.
- A pair counts when the end milestone is on or after the start milestone
  (whole days); `waiting_count` = users with the start milestone in that month
  and no end milestone yet, reported as `0` when it is below 5.
- `stats`: `start_month` = first day of the start milestone's month (UTC); last
  24 start months including the current one; groups with `count < 5` are
  hidden; continuous percentiles rounded to whole days; ordered by
  `start_month` then `transition_type`.
- `p25_days` / `p75_days` are `null` when the group has fewer than 10 people
  (median only from 5 to 9), in `stats` and `quarters` alike.
- `quarters` (added December 2026): at most one pooled figure per transition,
  for a whole calendar quarter: the current quarter if it qualifies, else the
  previous one, else none; never a longer period. Calendar quarters do not
  slide with the date, so two published quarters are always the same quarter
  or disjoint. Qualifies = at least 5 people, and the people in it who are not
  in a month published in the same response's `stats` are 0 or at least 5.
  It counts only people who started the step in the quarter and have already
  finished it, so it is biased towards short durations.
- `stats` and `quarters` are read in one repeatable-read transaction.
- Residual risk: a median (or, from 10 people, a quartile) can equal one real
  person's exact duration. A group of 5 can still be "solved" by someone who
  controls 4 of its members (accounts older than the minimum age, chosen
  dates). Each of those accounts now needs its own confirmed, working mailbox,
  which raises the cost; mailboxes are easy to create, so a patient attacker
  can still do it. Figures that change from one day to the next (a new entry,
  an edited date, a changed program or sharing choice, a confirmed email, an
  account reaching the minimum age) can be compared over time to learn about
  the people who changed them. Raising `STATS_MIN_ACCOUNT_AGE_DAYS` or the
  minimum group size would help further.
- Invalid `transition` -> `400 validation_error`.

### Official IRCC estimate

`GET /v1/official/estimate` (auth) ->

```json
{
  "estimate": {
    "program": "cec", "region": "roc", "application_month": "2026-10-01",
    "snapshot_id": 3, "source_last_updated": "2026-11-17", "fetched_at": "2026-11-28T06:30:12.000Z",
    "checked_at": "2026-12-13T06:30:09.000Z", "origin": "live",
    "estimate_region": "all", "months_left": 4, "status": "estimate",
    "people_ahead": 48200, "people_ahead_text": "About 48,200 people ahead of you",
    "raw_text": "4 months left",
    "current_months": 6, "current_text": "6 months",
    "total_waiting": 48200, "total_waiting_text": "About 48,200 people waiting"
  },
  "cohorts": [
    { "application_month": "2025-11-01", "months_left": null, "status": "need_more_time", "people_ahead": 3900 },
    { "application_month": "2026-10-01", "months_left": 4, "status": "estimate", "people_ahead": 48200 }
  ],
  "history": [
    { "snapshot_id": 2, "source_last_updated": "2026-11-17", "fetched_at": "2026-11-28T06:30:12.000Z",
      "current_months": 6, "current_text": "6 months",
      "months_left": 4, "status": "estimate", "people_ahead": 48200,
      "raw_text": "4 months left", "origin": "live" },
    { "snapshot_id": 3, "source_last_updated": "2026-12-07", "fetched_at": "2026-12-08T06:30:10.000Z",
      "current_months": 6, "current_text": "6 months",
      "months_left": 3, "status": "estimate", "people_ahead": 34800,
      "raw_text": "3 months left", "origin": "live" }
  ],
  "steps": [
    { "step": "ecopr_to_pr_card", "days": 37, "raw_text": "37 days", "snapshot_id": 4,
      "source_last_updated": "2026-12-09", "fetched_at": "2026-12-10T06:30:14.000Z",
      "checked_at": "2026-12-13T06:30:10.000Z", "origin": "live" }
  ],
  "step_history": [
    { "step": "ecopr_to_pr_card", "source_last_updated": "2026-11-25", "days": 33,
      "raw_text": "33 days", "origin": "archive" },
    { "step": "ecopr_to_pr_card", "source_last_updated": "2026-12-09", "days": 37,
      "raw_text": "37 days", "origin": "live" }
  ]
}
```

- `estimate` is null when the user has no application or no snapshot has been ingested yet.
- Uses the current snapshot: the one with the newest IRCC update date
  (`source_last_updated`, or the UTC fetch date when IRCC's date could not be
  read or is more than 1 day after the fetch date, e.g. a typo such as 2062),
  the most recently fetched on a tie. Not simply the newest row: older
  releases can be stored later (archive seeding). IRCC rows for the user's
  region win over region `all`; `estimate_region` says which matched (null if none).
- `application_month` is the month of `application_received_date` (null if no date).
  Cohort fields (`months_left, status, people_ahead, people_ahead_text, raw_text`)
  are null when IRCC has no row for that program/region/month; program fields
  (`current_*`, `total_waiting*`) are null when IRCC has no row for the program.
- `status`: `estimate` (then `months_left` is set), `over_10y`, `need_more_time`, `no_data`.
- `cohorts`: the 12 most recent application months IRCC publishes for the same
  program and matched region in that snapshot, oldest first; `[]` when
  `estimate` is null or IRCC publishes no cohorts for the program.
- `fetched_at` is when the current snapshot's content was first downloaded; it only
  changes when IRCC changes the file (about monthly). `checked_at` is the latest
  daily check that downloaded IRCC's file successfully and found this release
  (or a newer one), whether or not it had changed (from `official_ingest_runs`,
  which records every attempt, failed ones included; archive seeding is not a
  check). A `checked_at` more than a day or two old means the daily job is not
  running or is failing; null if no check has confirmed the current release.
- `origin` (estimate and steps): `live` = downloaded by this server, `archive`
  = an Internet Archive copy stored from `seed/`. `origin: "archive"` with
  `checked_at: null` means the figure has never been confirmed against IRCC's
  live file (e.g. right after a fresh deploy, before the first download); the
  app shows it as not yet verified.
- `history`: the user's program at each stored IRCC update, oldest first, at most
  the 24 most recent. One point per IRCC update date (`source_last_updated`, or
  the UTC fetch date when IRCC's date could not be read); if several stored files
  share a date, the most recently fetched wins. `current_*` are the program's
  "applying today" figures; `months_left, status, people_ahead` are the user's
  application month in that update (null without a received date or a row).
  Regions match as for `estimate`, per update. Updates with no row at all for the
  program are left out, so `[]` when `estimate` is null or IRCC publishes nothing
  for the program. `raw_text` (IRCC's wording for the month) and `origin`
  (`live` or `archive`) were added in December 2026. History includes the
  archived releases (see "Archived releases"), so it starts with IRCC's
  October 2025 release, or later for a program first published later. Program
  keys are matched exactly per release; keys IRCC renamed in January 2026 are
  not mapped (`caregiver` history starts in January 2026; see
  `getOfficialHistory`).
- `steps` (added December 2026; older apps ignore it): IRCC's published
  processing time for individual steps, from the latest stored `ptime_nc` file.
  Not tied to the user's application, so it is returned even when `estimate`
  is null; `[]` until that file has been ingested once. Today the only step is
  `ecopr_to_pr_card`: IRCC's processing time for a PR card for a **new**
  permanent resident (`pr_card.new_pr`). `days` is whole days, null when IRCC
  gives no number (`raw_text` then says what IRCC published, e.g. "Not enough
  data"). `source_last_updated` is IRCC's date for the file (null if
  unreadable); `fetched_at` and `checked_at` mean the same as for `estimate`,
  for this file. Like `estimate`, the current file is the one with the newest
  IRCC date, so seeding older releases never replaces it. IRCC does not say from which day it counts this time for a
  first card, so clients should not claim a start point.
- `step_history` (added December 2026): the same step figures over time, one
  point per step per calendar month (the latest IRCC date in that month),
  oldest first, at most the last 120 months. Includes the archived PR card
  series from August 2018. `days` null means IRCC published no number
  (`raw_text` says what it published).
