# Seed data: archived IRCC processing-time releases

**Source: Immigration, Refugees and Citizenship Canada (IRCC), processing
times, canada.ca. Reproduced without affiliation with, or endorsement by,
IRCC or the Government of Canada.**

These files are copies of public data files published by IRCC on canada.ca,
retrieved from the Internet Archive's Wayback Machine. They are reproduced
unchanged (gzip is only a wrapper) so the API can show how IRCC's published
figures changed before this server started its own daily downloads. They are
IRCC's published estimates, not this project's.

Terms: IRCC's website, like the rest of canada.ca, is covered by the
Canada.ca terms and conditions (https://www.canada.ca/en/transparency/terms.html).
They allow reproduction for personal or public non-commercial purposes
without charge or further permission, provided the source (title and author
organization) is acknowledged, the reproduction is identified as a copy of an
official work, and it is not presented as made in affiliation with, or with
the endorsement of, the Government of Canada. Reproduction or redistribution
for commercial purposes needs written permission. This bundle and the app's use of it
rely on the non-commercial terms. Check the current terms before any other
use.

The server stores them at boot (`src/ircc/seed.ts`), after migrations, through
the same code path as a live download. A release is skipped when a snapshot
with the same sha256, or with the same IRCC date for the same file, is already
stored, so later boots do nothing. Archived rows are marked
`origin = 'archive'`, carry their capture URL in `archive_url`, and use the
capture time as `fetched_at`.

## `flpt/`: future processing times (`flpt-en.json`)

Source: https://www.canada.ca/content/dam/ircc/documents/json/flpt-en.json

One file per IRCC release (`default-update.flpt_lastupdated`), original bytes
gzipped. `flpt/manifest.json` lists each file's IRCC date, sha256 of the
original bytes, size, capture time and capture URL.

| File | IRCC date | Captured (UTC) | Capture |
| --- | --- | --- | --- |
| `2025-10-09.json.gz` | 2025-10-09 | 2025-10-10T06:33:46Z | https://web.archive.org/web/20251010063346id_/https://www.canada.ca/content/dam/ircc/documents/json/flpt-en.json |
| `2025-11-06.json.gz` | 2025-11-06 | 2025-11-06T23:55:51Z | https://web.archive.org/web/20251106235551id_/https://www.canada.ca/content/dam/ircc/documents/json/flpt-en.json |
| `2025-12-09.json.gz` | 2025-12-09 | 2025-12-10T14:26:17Z | https://web.archive.org/web/20251210142617id_/https://www.canada.ca/content/dam/ircc/documents/json/flpt-en.json |
| `2026-01-14.json.gz` | 2026-01-14 | 2026-01-19T07:36:29Z | https://web.archive.org/web/20260119073629id_/https://www.canada.ca/content/dam/ircc/documents/json/flpt-en.json |
| `2026-02-12.json.gz` | 2026-02-12 | 2026-02-13T09:34:04Z | https://web.archive.org/web/20260213093404id_/https://www.canada.ca/content/dam/ircc/documents/json/flpt-en.json |
| `2026-03-09.json.gz` | 2026-03-09 | 2026-03-13T21:31:58Z | https://web.archive.org/web/20260313213158id_/https://www.canada.ca/content/dam/ircc/documents/json/flpt-en.json |
| `2026-04-07.json.gz` | 2026-04-07 | 2026-04-12T04:19:44Z | https://web.archive.org/web/20260412041944id_/https://www.canada.ca/content/dam/ircc/documents/json/flpt-en.json |
| `2026-05-12.json.gz` | 2026-05-12 | 2026-05-15T06:39:28Z | https://web.archive.org/web/20260515063928id_/https://www.canada.ca/content/dam/ircc/documents/json/flpt-en.json |
| `2026-06-08.json.gz` | 2026-06-08 | 2026-06-14T13:42:14Z | https://web.archive.org/web/20260614134214id_/https://www.canada.ca/content/dam/ircc/documents/json/flpt-en.json |
| `2026-07-07.json.gz` | 2026-07-07 | 2026-07-08T19:38:33Z | https://web.archive.org/web/20260708193833id_/https://www.canada.ca/content/dam/ircc/documents/json/flpt-en.json |
| `2026-08-10.json.gz` | 2026-08-10 | 2026-08-11T18:51:02Z | https://web.archive.org/web/20260811185102id_/https://www.canada.ca/content/dam/ircc/documents/json/flpt-en.json |
| `2026-09-03.json.gz` | 2026-09-03 | 2026-09-09T16:46:13Z | https://web.archive.org/web/20260909164613id_/https://www.canada.ca/content/dam/ircc/documents/json/flpt-en.json |
| `2026-10-09.json.gz` | 2026-10-09 | 2026-10-13T20:00:03Z | https://web.archive.org/web/20261013200003id_/https://www.canada.ca/content/dam/ircc/documents/json/flpt-en.json |
| `2026-11-17.json.gz` | 2026-11-17 | 2026-11-18T07:47:21Z | https://web.archive.org/web/20261118074721id_/https://www.canada.ca/content/dam/ircc/documents/json/flpt-en.json |
| `2026-12-07.json.gz` | 2026-12-07 | 2026-12-10T07:48:54Z | https://web.archive.org/web/20261210074854id_/https://www.canada.ca/content/dam/ircc/documents/json/flpt-en.json |

Skipped: the 13 September 2025 capture
(https://web.archive.org/web/20250913063325id_/https://www.canada.ca/content/dam/ircc/documents/json/flpt-en.json), a
two-program pilot dated "08/09/2025" in a format the parser does not read.

Known quirks, left as published:

- In January 2026 IRCC renamed or split several program keys (for example
  `protected-persons-roc` became `protected-persons-in-canada-roc`, and
  `caregiver` was added while the childcare and home support worker pilot keys
  were removed). No old key is mapped to a new one: the API's history for a
  program starts with the first release that uses its current key.
- The 8 June 2026 release repeats the people-ahead counts of the 12 May 2026
  release for 2,546 of the 2,694 cohorts that have a count in both, while
  months left moved as in other months. Stored as published; the app points
  out repeated figures instead of hiding them.

## `pr-card-history.json`: PR card processing time

Source: `pr_card.new_pr` in https://www.canada.ca/content/dam/ircc/documents/json/data-ptime-non-country-en.json

At most one capture per month (CDX `collapse=timestamp:6`, HTTP 200 only),
deduplicated by IRCC's date for the figure (`default-update.lastupdated`, or
`pr_card.lastupdated` in the 2018 to 2021 layout). Each entry keeps IRCC's
text, the number of days, the capture time and URL, and the sha256 of the
whole archived file. 94 entries, 2018-08-26 to
2026-11-25. A capture the Wayback Machine served from an
earlier identical capture (a "revisit") is cited by the capture that holds the
bytes.

The server stores each entry as a small labelled excerpt
(`archive_excerpt`, `default-update`, `pr_card.new_pr`) that the same parser
reads; the full archived files are not bundled.

## Regenerating

From `server/`, with Node 24:

    node scripts/build-flpt-seed.ts [--cache DIR]
    node scripts/build-pr-card-history.ts [--cache DIR] [--out seed/pr-card-history.json]

The scripts request captures one at a time, at least five seconds apart,
with an identifying User-Agent (`scripts/wayback.ts`). On HTTP 429 or 5xx they
wait at least as long as the archive's `Retry-After` header asks and at least
an exponential back-off (1, 2, 4, 8, 15 minutes), double the pause between
later requests after a 429, and stop with an error (instead of retrying
sooner) after 6 attempts or when asked to wait more than 15 minutes.
Downloads are kept in the cache directory so a re-run only fetches new
captures.
