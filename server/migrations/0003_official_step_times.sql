-- =============================================================================
-- 0003_official_step_times: IRCC's published time for individual steps
--
-- Source: IRCC's "processing times, not by country" file
-- (data-ptime-non-country-en.json), stored like flpt: one official_snapshots
-- row per distinct file content with source = 'ptime_nc' (already allowed by
-- official_snapshots_source_check and official_ingest_runs_source_check), and
-- the parsed figures here, one row per step per snapshot. Every stored
-- snapshot keeps its rows, so this is a history, not only the latest value.
--
--   ecopr_to_pr_card  pr_card.new_pr: time to get a PR card for a new
--                     permanent resident (e.g. "37 days")
--
-- days is null when IRCC gives no number (e.g. "Not enough data"); raw_text
-- keeps IRCC's text either way.
-- =============================================================================

create table official_step_times (
  snapshot_id bigint not null references official_snapshots (id) on delete cascade,
  step text not null,
  days integer,
  raw_text text not null,
  constraint official_step_times_pkey primary key (snapshot_id, step),
  constraint official_step_times_step_check check (step in ('ecopr_to_pr_card')),
  constraint official_step_times_days_check check (days is null or days >= 0),
  constraint official_step_times_raw_text_length_check check (char_length(raw_text) <= 200)
);

comment on table official_step_times is
  'Per-step IRCC processing times (from the ptime_nc file), one row per step per stored snapshot.';
