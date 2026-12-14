-- =============================================================================
-- 0005_official_snapshot_origin: tell files the server downloaded from IRCC
-- apart from older releases restored from the Internet Archive
--
-- IRCC publishes only the current version of its processing-time files. To
-- show how the figures moved before this server started its daily download,
-- archived copies of earlier releases are bundled with the server
-- (server/seed/) and stored at boot through the same parser and tables as a
-- live download (src/ircc/seed.ts). Those rows are marked here:
--
--   origin       'live'    downloaded from canada.ca by this server (all rows
--                          before this migration)
--                'archive' an Internet Archive copy of an earlier release
--   archive_url  the Internet Archive capture it came from (archive rows only)
--
-- For archive rows, fetched_at is when the Internet Archive captured the file,
-- not when this server stored it (official_ingest_runs has a 'seeded' row with
-- that time). Archive rows are never counted as a daily check.
-- =============================================================================

-- Fail fast instead of queueing behind a long-running query on a live table.
set local lock_timeout = '10s';

alter table official_snapshots
  add column origin text not null default 'live',
  add column archive_url text,
  add constraint official_snapshots_origin_check check (origin in ('live', 'archive')),
  add constraint official_snapshots_archive_url_check
    check ((origin = 'archive') = (archive_url is not null)),
  add constraint official_snapshots_archive_url_length_check
    check (archive_url is null or char_length(archive_url) <= 500);

comment on column official_snapshots.origin is
  'live = downloaded from canada.ca by this server; archive = an Internet Archive copy of an earlier release, stored from server/seed/.';
comment on column official_snapshots.archive_url is
  'Internet Archive capture URL (archive rows only). fetched_at is then the capture time.';
