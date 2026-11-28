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
  migrations/0001_init.sql      schema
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
    ircc/ingest.ts              fetch -> sha256 -> dedupe -> parse -> store
    cli/ingest.ts               `npm run ingest`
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
environment. Without `SMTP_URL`, password-reset codes are printed in the log
(development only). Set `INGEST_ENABLED=false` in `.env` if you don't want the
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
- `npm test -- --test-name-pattern=reset` runs a subset.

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
   | `SMTP_URL` | e.g. `smtps://user:pass@smtp.provider.com:465` (optional, but password reset needs it) |
   | `MAIL_FROM` | e.g. `Timeline PR <no-reply@your-domain.example>` (required when `SMTP_URL` is set) |

   `NODE_ENV=production` and `PORT=3000` are already set in the image. Leave the
   other variables at their defaults unless you need them (table below).
7. **Health Check** (Advanced / Healthcheck): enabled, path **`/healthz`**, port
   `3000`, method GET, expected 200. The image also declares a Docker `HEALTHCHECK`.
8. Optional: **Resource Limits** -> memory 256 MB (idle usage is ~55 MB).
   **Watch Paths**: `server/**`, so app-only commits don't redeploy the API.
9. **Deploy**. The log should show `migration applied`, `listening`, and ~30 s
   later `ingest: inserted` (or `ingest: unchanged`).
10. Check: `curl https://api.your-domain.example/healthz` -> `{"ok":true}`.

To ingest IRCC data immediately: application -> **Terminal** -> `npm run ingest`.

Zero-downtime rolling deploys are safe: migrations take an advisory lock, and the
old container drains in-flight requests on SIGTERM (10 s grace).

## Environment variables

| name | default | |
| --- | --- | --- |
| `DATABASE_URL` | (required) | `postgres://` or `postgresql://` URL. `?sslmode=require` etc. are honoured. |
| `PORT` | `3000` | HTTP port. |
| `NODE_ENV` | `development` (`production` in the image) | In production reset codes are never logged. |
| `SMTP_URL` | unset | `smtp://` or `smtps://` URL for nodemailer. Unset: reset codes are logged in non-production; in production a warning is logged at boot and codes are not delivered (the request still returns 204). |
| `MAIL_FROM` | unset | Sender; required when `SMTP_URL` is set. |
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
  codes in non-production when SMTP is not configured).
- **Database pool**: at most 5 connections, 15 s statement timeout.
- **Rate limiting** is in memory, per container, fixed windows; it resets on
  restart. Per IP: one-minute windows on `/v1/auth/*` (many users behind one
  carrier-grade NAT share an IP). Per account: 10 failed sign-ins per email per
  15 minutes. Running more than one container would need a shared store.
- **Scheduler**: first run 30 s after boot, then every 24 h: IRCC ingestion, and
  deletion of expired sessions, expired reset codes and reset-issue history
  older than 24 h. Failures are logged, never fatal.
- **Migrations**: add `migrations/NNNN_name.sql` (next number). Each file runs
  once, in a transaction. Never edit an applied file (a warning is logged if its
  checksum changes).

## IRCC data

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
| 400 | `invalid_email`, `weak_password`, `invalid_code` | auth routes, see below |
| 401 | `unauthorized` | missing, invalid or expired token |
| 401 | `invalid_credentials` | sign-in failed |
| 404 | `not_found` | unknown route, or a resource that is not the caller's |
| 409 | `email_taken`, `duplicate_entry` | see below |
| 413 | `payload_too_large` | body over 16 KB |
| 429 | `rate_limited` | per-IP auth limit, or the per-account sign-in throttle (`Retry-After` header in seconds) |
| 500 | `internal_error` | anything unexpected (details only in the server log) |
| 503 | `unavailable` | `/healthz` when the database is unreachable |

### Health

`GET /healthz` -> `200 {"ok": true}` (runs `select 1`), or `503` with `unavailable`.

### Auth

Sessions last 90 days from last use (sliding; extended at most once a day).
Tokens are 43-character base64url strings (32 random bytes).

- `POST /v1/auth/signup` `{email, password}` -> `201 {token, user: {id, email}}`.
  `400 invalid_email` (missing or not an email, max 254 chars), `400 weak_password`
  (8 to 200 characters), `409 email_taken` (case-insensitive).
- `POST /v1/auth/signin` `{email, password}` -> `200 {token, user}`.
  `401 invalid_credentials` with the same body and similar timing whether or not
  the email exists. `400 validation_error` if either field is not a string.
  After 10 failed sign-ins for the same email (case-insensitive) within 15
  minutes, every sign-in for that email, even with the right password, gets
  `429 rate_limited` until the window ends (counted from the first failure). This
  applies the same way to emails with no account, so it reveals nothing. A
  successful sign-in before the limit clears the counter.
- `POST /v1/auth/signout` (auth) -> `204`; deletes that session only.
- `POST /v1/auth/password-reset/request` `{email}` -> always `204` (for any string;
  `400 validation_error` only if `email` is not a string). If the account exists,
  emails a 6-digit code valid 15 minutes and replaces any previous code (one
  active code per account). Requests are silently ignored (still `204`, nothing
  sent, logged server-side) when a code was issued less than a minute ago, or
  when the account already got 5 codes in the last hour or 10 in the last 24 h.
- `POST /v1/auth/password-reset/confirm` `{email, code, password}` ->
  `200 {token, user}`; sets the new password, deletes the code and **all** the
  user's existing sessions, and returns a new session.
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

### Account

- `GET /v1/me` (auth) -> `{user: {id, email}}`.
- `DELETE /v1/me` (auth) -> `204`; deletes the user and everything of theirs
  (sessions, reset codes and their history, application, timeline entries).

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
  `{application: {program, region, application_received_date, stats_opt_in} | null}`.
- `PUT /v1/application` (auth)
  `{program, region, application_received_date: string|null, stats_opt_in: boolean}`
  (all four required) -> `200 {application}` (create or replace).
  - `program`: `cec, fsw, fst, pnp-ee, pnp-base, qsw, aip, caregiver,
    spousal-canada, spousal-abroad, pgp, other`
  - `region`: `roc` (rest of Canada) or `quebec`
  - `application_received_date`: same rule as `entry_date`, or null; its month
    selects the IRCC cohort
  - `stats_opt_in`: only `true` includes the user in community statistics (users
    with no application are never counted)

### Community statistics

`GET /v1/stats/community?transition=<aor-p2|p2-ecopr|ecopr-pr_card>&program=<program>`
(auth, both optional) ->

```json
{ "stats": [ { "transition_type": "aor-p2", "start_month": "2026-08-01", "count": 6,
               "median_days": 35, "p25_days": 23, "p75_days": 48, "waiting_count": 5 } ] }
```

- Aggregates only. Only users who have an application with `stats_opt_in = true`
  are counted (explicit opt-in; no application = not counted), and only accounts
  at least `STATS_MIN_ACCOUNT_AGE_DAYS` (default 7) days old. Both rules apply to
  completed pairs and to `waiting_count`. With `program`, only users whose
  application has that program.
- A pair counts when the end milestone is on or after the start milestone
  (whole days); `waiting_count` = users with the start milestone in that month
  and no end milestone yet, reported as `0` when it is below 5.
- `start_month` = first day of the start milestone's month; last 24 start
  months including the current one; groups with `count < 5` are hidden;
  percentiles are continuous, rounded to whole days; ordered by `start_month`
  then `transition_type`.
- Privacy, residual risk: a group of 5 can still be "solved" by someone who
  controls 4 of its members. With 4 accounts whose dates they choose, an
  attacker can make the published median (or a percentile) equal the one real
  user's duration. The account-age minimum and whole-day rounding raise the
  cost but do not prevent it: there is no email verification yet, so a patient
  attacker can create accounts, wait out the age window and do it anyway. Treat
  small groups as potentially revealing; raising `STATS_MIN_ACCOUNT_AGE_DAYS`,
  adding email verification or raising the minimum group size would help further.
- Invalid `transition` -> `400 validation_error`. An unknown `program` returns `[]`.

### Official IRCC estimate

`GET /v1/official/estimate` (auth) ->

```json
{
  "estimate": {
    "program": "cec", "region": "roc", "application_month": "2026-10-01",
    "snapshot_id": 3, "source_last_updated": "2026-11-17", "fetched_at": "2026-11-28T06:30:12.000Z",
    "estimate_region": "all", "months_left": 4, "status": "estimate",
    "people_ahead": 48200, "people_ahead_text": "About 48,200 people ahead of you",
    "raw_text": "4 months left",
    "current_months": 6, "current_text": "6 months",
    "total_waiting": 48200, "total_waiting_text": "About 48,200 people waiting"
  },
  "cohorts": [
    { "application_month": "2025-11-01", "months_left": null, "status": "need_more_time", "people_ahead": 3900 },
    { "application_month": "2026-10-01", "months_left": 4, "status": "estimate", "people_ahead": 48200 }
  ]
}
```

- `estimate` is null when the user has no application or no snapshot has been ingested yet.
- Uses the latest snapshot. IRCC rows for the user's region win over region
  `all`; `estimate_region` says which matched (null if none).
- `application_month` is the month of `application_received_date` (null if no date).
  Cohort fields (`months_left, status, people_ahead, people_ahead_text, raw_text`)
  are null when IRCC has no row for that program/region/month; program fields
  (`current_*`, `total_waiting*`) are null when IRCC has no row for the program.
- `status`: `estimate` (then `months_left` is set), `over_10y`, `need_more_time`, `no_data`.
- `cohorts`: the 12 most recent application months IRCC publishes for the same
  program and matched region in that snapshot, oldest first; `[]` when
  `estimate` is null or IRCC publishes no cohorts for the program.
