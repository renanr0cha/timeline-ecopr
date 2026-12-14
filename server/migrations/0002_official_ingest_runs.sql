-- =============================================================================
-- 0002_official_ingest_runs: one row per attempt to download an IRCC file
--
-- official_snapshots only gets a row when the file's content changes (IRCC
-- updates it about once a month), so on its own it cannot tell "checked today,
-- unchanged" from "the daily job stopped". This table records every check:
--   inserted  - new content, stored as snapshot_id
--   unchanged - identical to the stored snapshot_id
--   failed    - download or parse failed; reason says why (no PII, only
--               upstream status / parser messages)
--   seeded    - not a check: an archived copy of an older IRCC release was
--               stored from the files bundled with the server (see
--               0005_official_snapshot_origin.sql). Never counted as a check.
-- About one row per day; small enough to keep.
-- =============================================================================

create table official_ingest_runs (
  id bigint generated always as identity primary key,
  source text not null,
  checked_at timestamptz not null default now(),
  status text not null,
  snapshot_id bigint references official_snapshots (id) on delete set null,
  reason text,
  constraint official_ingest_runs_source_check check (source in ('flpt', 'ptime_nc')),
  constraint official_ingest_runs_status_check check (status in ('inserted', 'unchanged', 'failed', 'seeded')),
  constraint official_ingest_runs_reason_length_check check (reason is null or char_length(reason) <= 500)
);

create index official_ingest_runs_source_checked_at_idx
  on official_ingest_runs (source, checked_at desc);

comment on table official_ingest_runs is
  'Every IRCC download attempt (daily job and manual runs), including unchanged and failed ones.';

-- Existing snapshots were each the result of a successful check at fetched_at.
insert into official_ingest_runs (source, checked_at, status, snapshot_id)
select source, fetched_at, 'inserted', id
  from official_snapshots
 order by fetched_at, id;
