-- =============================================================================
-- 0004_stats_opt_in_default_false: sharing dates with community statistics is
-- an explicit choice
--
-- A pre-selected "yes" is not valid consent. Until now the app showed a sharing
-- switch that was already on, and the column defaulted to true, so a stored
-- true does not show that anyone chose to share. This migration:
--
-- 1. Makes the column default false, so a row inserted without a value can
--    never silently opt someone in.
-- 2. Sets stats_opt_in = false on every existing row. This is safe because the
--    product has not launched: production holds no real users (only throwaway
--    test accounts, since deleted), and every earlier true came from the
--    pre-selected switch, never from an explicit choice. Anyone who wants to
--    share chooses again in the app.
-- 3. Adds stats_choice_at: when the user last saved an explicit yes or no.
--    The API sets it only for clients that say the user actually chose (the
--    current app sends stats_choice_explicit: true). Older builds, which still
--    show the pre-selected switch, do not send that marker: their "true" is
--    not stored as a yes (see routes/application.ts). Community statistics
--    count only rows with stats_opt_in = true and stats_choice_at set.
-- =============================================================================

-- Fail fast instead of queueing behind a long-running query on a live table.
set local lock_timeout = '10s';

alter table applications
  alter column stats_opt_in set default false,
  add column stats_choice_at timestamptz;

update applications set stats_opt_in = false where stats_opt_in;

comment on column applications.stats_opt_in is
  'true only when the user explicitly chose to include their dates in community statistics (see stats_choice_at). Default false.';
comment on column applications.stats_choice_at is
  'When the user last saved an explicit yes/no for community statistics; null = never chosen explicitly (not counted).';
