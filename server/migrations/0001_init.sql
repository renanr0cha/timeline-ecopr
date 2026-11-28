-- =============================================================================
-- 0001_init: schema for the timeline-ecopr API
--
-- There is no row-level security: authorization is enforced by the API, which
-- filters every query by the authenticated user's id.
--
-- Requires PostgreSQL 13+ (gen_random_uuid() is built in) and permission to
-- create the citext extension (the Coolify Postgres user is a superuser).
-- =============================================================================

create extension if not exists citext;

-- -----------------------------------------------------------------------------
-- Shared trigger function
-- -----------------------------------------------------------------------------

create function set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Accounts
-- -----------------------------------------------------------------------------

create table users (
  id uuid primary key default gen_random_uuid(),
  email citext not null,
  password_hash text not null,
  created_at timestamptz not null default now(),
  constraint users_email_key unique (email),
  constraint users_email_length_check check (char_length(email) <= 254)
);

-- Opaque bearer tokens. Only sha256(token) is stored, never the token itself.
create table sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users (id) on delete cascade,
  token_hash text not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz not null default now(),
  expires_at timestamptz not null,
  constraint sessions_token_hash_key unique (token_hash)
);

create index sessions_user_id_idx on sessions (user_id);
create index sessions_expires_at_idx on sessions (expires_at);

-- At most one active reset code per user (primary key on user_id).
-- attempts counts wrong guesses against this code only; a new code starts at 0.
create table password_resets (
  user_id uuid primary key references users (id) on delete cascade,
  code_hash text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  attempts integer not null default 0,
  constraint password_resets_attempts_check check (attempts >= 0)
);

-- One row per issued reset code, kept for 24 h: caps codes per account per
-- rolling hour / day (bounds brute force and email bombing).
create table password_reset_issues (
  user_id uuid not null references users (id) on delete cascade,
  issued_at timestamptz not null default now()
);

create index password_reset_issues_user_id_issued_at_idx
  on password_reset_issues (user_id, issued_at);

-- -----------------------------------------------------------------------------
-- applications (one per user in v1)
-- -----------------------------------------------------------------------------

create table applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users (id) on delete cascade,
  program text not null,
  region text not null default 'roc',
  application_received_date date,
  stats_opt_in boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint applications_user_id_key unique (user_id),
  constraint applications_program_check check (program in (
    'cec', 'fsw', 'fst', 'pnp-ee', 'pnp-base', 'qsw', 'aip', 'caregiver',
    'spousal-canada', 'spousal-abroad', 'pgp', 'other'
  )),
  constraint applications_region_check check (region in ('roc', 'quebec'))
);

comment on table applications is
  'One PR application per user (v1). stats_opt_in = false excludes the user from community statistics.';
comment on column applications.region is
  'roc = rest of Canada, quebec = Quebec-selected. Used to pick the matching IRCC estimate.';
comment on column applications.application_received_date is
  'Date IRCC received the application (AOR/submission); its month selects the IRCC cohort.';

create trigger applications_set_updated_at
  before update on applications
  for each row execute function set_updated_at();

-- -----------------------------------------------------------------------------
-- timeline_entries
-- -----------------------------------------------------------------------------

create table timeline_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users (id) on delete cascade,
  entry_type text not null,
  entry_date date not null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint timeline_entries_user_id_entry_type_key unique (user_id, entry_type),
  constraint timeline_entries_entry_type_check check (entry_type in (
    'submission', 'aor', 'biometrics_request', 'biometrics_complete',
    'medicals_request', 'medicals_complete', 'background_start',
    'background_complete', 'additional_docs', 'p1', 'p2', 'ecopr', 'pr_card'
  )),
  constraint timeline_entries_entry_date_check check (entry_date >= date '2015-01-01'),
  constraint timeline_entries_notes_length_check check (notes is null or char_length(notes) <= 500)
);

create index timeline_entries_entry_type_entry_date_idx
  on timeline_entries (entry_type, entry_date);

comment on table timeline_entries is 'User timeline entries for PR journey milestones';
comment on column timeline_entries.entry_date is 'Calendar date of the milestone (no time zone)';

-- entry_date upper bound: not after tomorrow (UTC; allows for time zones). A
-- CHECK cannot use the current date, so this is a trigger. The API validates
-- the same rule first; this is the backstop. On UPDATE it only fires when the
-- date changes, so old rows can still have their notes edited.
create function timeline_entries_check_entry_date()
returns trigger
language plpgsql
as $$
begin
  if new.entry_date > (now() at time zone 'utc')::date + 1 then
    raise exception 'entry_date % is in the future', new.entry_date
      using errcode = '23514',
            constraint = 'timeline_entries_entry_date_not_future';
  end if;
  return new;
end;
$$;

create trigger timeline_entries_check_entry_date
  before insert or update of entry_date on timeline_entries
  for each row execute function timeline_entries_check_entry_date();

create trigger timeline_entries_set_updated_at
  before update on timeline_entries
  for each row execute function set_updated_at();

-- -----------------------------------------------------------------------------
-- Official IRCC data (written only by the ingestion job)
-- -----------------------------------------------------------------------------

create table official_snapshots (
  id bigint generated always as identity primary key,
  source text not null,
  fetched_at timestamptz not null default now(),
  source_last_updated date,
  sha256 text not null,
  raw jsonb not null,
  constraint official_snapshots_source_check check (source in ('flpt', 'ptime_nc')),
  constraint official_snapshots_source_sha256_key unique (source, sha256)
);

create index official_snapshots_source_fetched_at_idx
  on official_snapshots (source, fetched_at desc);

comment on table official_snapshots is
  'Raw copies of IRCC processing-time JSON, one row per distinct file content (sha256).';

create table official_program_estimates (
  snapshot_id bigint not null references official_snapshots (id) on delete cascade,
  program_key text not null,
  region text not null,
  current_months numeric,
  current_text text,
  total_waiting integer,
  total_waiting_text text,
  constraint official_program_estimates_pkey primary key (snapshot_id, program_key, region),
  constraint official_program_estimates_region_check check (region in ('roc', 'quebec', 'all'))
);

comment on table official_program_estimates is
  'Program-level IRCC figures ("current-flpt" and "total-people"). region = all when IRCC does not split the program by region.';

create table official_cohort_estimates (
  snapshot_id bigint not null references official_snapshots (id) on delete cascade,
  program_key text not null,
  region text not null,
  application_month date not null,
  months_left numeric,
  status text not null,
  people_ahead integer,
  people_ahead_text text,
  raw_text text,
  constraint official_cohort_estimates_pkey
    primary key (snapshot_id, program_key, region, application_month),
  constraint official_cohort_estimates_region_check check (region in ('roc', 'quebec', 'all')),
  constraint official_cohort_estimates_status_check
    check (status in ('estimate', 'over_10y', 'need_more_time', 'no_data')),
  constraint official_cohort_estimates_month_check
    check (application_month = date_trunc('month', application_month)::date)
);

comment on table official_cohort_estimates is
  'Per application-month IRCC estimates ("wait-times" and "people-ahead"). raw_text keeps the original wait-times string.';
