/**
 * Archive seeding: store older IRCC releases bundled with the server, so the
 * trend charts have history from before this server's own daily downloads.
 *
 * IRCC publishes only the current version of its files. server/seed/ holds
 * Internet Archive copies of earlier releases (see server/seed/README.md):
 *
 *   seed/flpt/manifest.json + <YYYY-MM-DD>.json.gz   flpt-en.json, original bytes
 *   seed/pr-card-history.json                        pr_card.new_pr from
 *                                                    data-ptime-non-country-en.json
 *
 * Run at boot after the migrations. For each bundled release not already
 * stored, it goes through the same code as a live download (ingestBytes /
 * ingestPtimeDocument: parse, snapshot + rows in one transaction), marked
 * origin = 'archive' with fetched_at = the capture time and the capture URL,
 * and a 'seeded' row in official_ingest_runs (never counted as a check).
 *
 * "Already stored" means the same sha256 (the live download of that release
 * stored it), or any stored file of that source with the same IRCC date (a
 * live copy of the same release wins over the archive's, even if its bytes
 * differ). So later boots, and the releases production downloaded itself, are
 * no-ops; the manifest is compared with the database before any file is read.
 *
 * The snapshot and its 'seeded' row are written one after the other, not in
 * one transaction. If the process stops in between, the next boot finds the
 * release already stored (so it is not stored again) and adds the missing
 * 'seeded' row (repairSeededRuns).
 *
 * Never throws and never blocks the server: failures are logged and skipped.
 */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

import { queryRows, type Pool } from '../db.ts';
import type { Logger } from '../logger.ts';
import { ingestBytes, recordIngestRun, SOURCE } from './ingest.ts';
import { ingestPtimeDocument, PTIME_SOURCE } from './ingest-ptime.ts';

export const SEED_DIR = fileURLToPath(new URL('../../seed/', import.meta.url));

export interface FlptManifestEntry {
  /** File name in seed/flpt/, gzipped original bytes */
  file: string;
  /** IRCC's date for the release, YYYY-MM-DD */
  source_last_updated: string;
  /** sha256 of the original (uncompressed) bytes */
  sha256: string;
  /** Size of the original bytes */
  bytes: number;
  /** When the Internet Archive captured it (ISO 8601 UTC) */
  captured_at: string;
  capture_url: string;
}

export interface FlptManifest {
  description: string;
  source_url: string;
  releases: FlptManifestEntry[];
  skipped: Array<{ capture_url: string; reason: string }>;
}

export interface PrCardSeedEntry {
  source_last_updated: string;
  date_field: string;
  raw_text: string;
  days: number | null;
  captured_at: string;
  capture_url: string;
  sha256: string;
}

export interface PrCardSeed {
  description: string;
  source_url: string;
  entries: PrCardSeedEntry[];
  skipped: Array<{ capture_url: string; reason: string }>;
}

export interface SeedSourceSummary {
  /** Releases in the bundle */
  bundled: number;
  /** Stored by this run */
  inserted: number;
  /** Already stored (same sha256 or same IRCC date) */
  present: number;
  /** Could not be stored (logged) */
  failed: number;
}

export interface SeedSummary {
  flpt: SeedSourceSummary;
  ptime_nc: SeedSourceSummary;
}

const empty = (): SeedSourceSummary => ({ bundled: 0, inserted: 0, present: 0, failed: 0 });

async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as T;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw err;
  }
}

/** sha256s and IRCC dates already stored for a source. */
async function storedKeys(pool: Pool, source: string) {
  const rows = await queryRows<{ sha256: string; source_last_updated: string | null }>(
    pool,
    'select sha256, source_last_updated from official_snapshots where source = $1',
    [source]
  );
  return {
    sha256: new Set(rows.map((r) => r.sha256)),
    dates: new Set(rows.map((r) => r.source_last_updated).filter((d): d is string => d !== null)),
  };
}

async function seedFlpt(pool: Pool, logger: Logger, dir: string): Promise<SeedSourceSummary> {
  const summary = empty();
  const manifest = await readJson<FlptManifest>(path.join(dir, 'flpt', 'manifest.json'));
  if (!manifest) return summary;
  summary.bundled = manifest.releases.length;
  const stored = await storedKeys(pool, SOURCE);

  for (const release of manifest.releases) {
    if (stored.sha256.has(release.sha256) || stored.dates.has(release.source_last_updated)) {
      summary.present++;
      continue;
    }
    try {
      const bytes = new Uint8Array(gunzipSync(await readFile(path.join(dir, 'flpt', release.file))));
      const sha256 = createHash('sha256').update(bytes).digest('hex');
      if (sha256 !== release.sha256) {
        throw new Error(`sha256 mismatch for ${release.file}`);
      }
      const result = await ingestBytes(pool, bytes, logger, {
        origin: 'archive',
        fetchedAt: release.captured_at,
        archiveUrl: release.capture_url,
      });
      if (result.status === 'inserted') {
        if (result.source_last_updated !== release.source_last_updated) {
          logger.warn('archive seed: IRCC date differs from the manifest', {
            file: release.file,
            parsed: result.source_last_updated,
          });
        }
        summary.inserted++;
        await recordIngestRun(pool, { status: 'seeded', snapshot_id: result.snapshot_id }, logger, SOURCE);
      } else if (result.status === 'unchanged') {
        summary.present++;
      } else {
        summary.failed++;
        logger.error('archive seed: release not stored', { file: release.file, reason: result.reason });
      }
    } catch (err) {
      summary.failed++;
      logger.error('archive seed: release not stored', { file: release.file, err });
    }
  }
  return summary;
}

/**
 * The document stored for an archived PR card figure. The seed keeps only the
 * figure, not the whole archived file, so this is an excerpt, labelled as one,
 * shaped so the live parser (parsePtimeNonCountry) reads it exactly as it read
 * the archived file.
 */
export function prCardExcerpt(entry: PrCardSeedEntry): Record<string, unknown> {
  return {
    archive_excerpt: {
      note: 'Excerpt of an Internet Archive copy of data-ptime-non-country-en.json; only pr_card.new_pr and the date were kept.',
      capture_url: entry.capture_url,
      captured_at: entry.captured_at,
      date_field: entry.date_field,
    },
    'default-update': { lastupdated: entry.source_last_updated },
    pr_card: { new_pr: entry.raw_text },
  };
}

async function seedPrCard(pool: Pool, logger: Logger, dir: string): Promise<SeedSourceSummary> {
  const summary = empty();
  const seed = await readJson<PrCardSeed>(path.join(dir, 'pr-card-history.json'));
  if (!seed) return summary;
  summary.bundled = seed.entries.length;
  const stored = await storedKeys(pool, PTIME_SOURCE);

  for (const entry of seed.entries) {
    if (stored.sha256.has(entry.sha256) || stored.dates.has(entry.source_last_updated)) {
      summary.present++;
      continue;
    }
    try {
      const result = await ingestPtimeDocument(pool, entry.sha256, prCardExcerpt(entry), logger, {
        origin: 'archive',
        fetchedAt: entry.captured_at,
        archiveUrl: entry.capture_url,
      });
      if (result.status === 'inserted') {
        summary.inserted++;
        await recordIngestRun(pool, { status: 'seeded', snapshot_id: result.snapshot_id }, logger, PTIME_SOURCE);
      } else if (result.status === 'unchanged') {
        summary.present++;
      } else {
        summary.failed++;
        logger.error('archive seed: PR card figure not stored', {
          date: entry.source_last_updated,
          reason: result.reason,
        });
      }
    } catch (err) {
      summary.failed++;
      logger.error('archive seed: PR card figure not stored', { date: entry.source_last_updated, err });
    }
  }
  return summary;
}

/**
 * Adds the 'seeded' run row of archive snapshots that have none (the process
 * stopped between storing the snapshot and recording the run). checked_at is
 * the repair time, as it would have been the seeding time. Returns how many
 * rows were added.
 */
export async function repairSeededRuns(pool: Pool): Promise<number> {
  const result = await pool.query(
    `insert into official_ingest_runs (source, status, snapshot_id)
     select s.source, 'seeded', s.id
       from official_snapshots s
      where s.origin = 'archive'
        and not exists (
          select 1 from official_ingest_runs r
           where r.snapshot_id = s.id and r.status = 'seeded'
        )
      order by s.id`
  );
  return result.rowCount ?? 0;
}

/** Store bundled archive releases that are not stored yet. Never throws. */
export async function seedArchive(
  pool: Pool,
  logger: Logger,
  dir: string = SEED_DIR
): Promise<SeedSummary> {
  const started = Date.now();
  const summary: SeedSummary = { flpt: empty(), ptime_nc: empty() };
  try {
    summary.flpt = await seedFlpt(pool, logger, dir);
  } catch (err) {
    logger.error('archive seed: flpt failed', { err });
  }
  try {
    summary.ptime_nc = await seedPrCard(pool, logger, dir);
  } catch (err) {
    logger.error('archive seed: ptime_nc failed', { err });
  }
  try {
    const repaired = await repairSeededRuns(pool);
    if (repaired > 0) logger.warn('archive seed: added missing seeded run rows', { repaired });
  } catch (err) {
    logger.error('archive seed: could not repair seeded run rows', { err });
  }
  const inserted = summary.flpt.inserted + summary.ptime_nc.inserted;
  logger.info(inserted > 0 ? 'archive seed: stored' : 'archive seed: nothing to do', {
    ...summary,
    ms: Date.now() - started,
  });
  return summary;
}
