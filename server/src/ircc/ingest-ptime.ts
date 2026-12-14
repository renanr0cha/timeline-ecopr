/**
 * Ingestion of IRCC's "processing times, not by country" file, which holds the
 * one official per-step figure the app uses: the PR card processing time for a
 * new permanent resident (pr_card.new_pr).
 *
 * Same pattern as the flpt ingest (ingest.ts): fetch with a size limit and
 * timeout -> sha256 -> skip if (source, sha256) already stored -> parse ->
 * snapshot + parsed rows in one transaction -> record the check in
 * official_ingest_runs. Never throws; failures are logged and returned.
 *
 * Note: files are parsed once, when first stored. Adding a step to
 * PTIME_STEP_PATHS later does not re-parse files already stored: the daily
 * download of an unchanged file stops at the sha256 check, so the new step
 * only appears from IRCC's next change to the file. For files downloaded by
 * this server (origin 'live') the whole file is kept in official_snapshots.raw,
 * so the step can be re-extracted from it in a migration or a one-off script.
 * Archived releases (origin 'archive', see seed.ts) keep only an excerpt with
 * the PR card figure and the date: a new step cannot be recovered from them,
 * only from the archived files themselves (server/scripts, seed/README.md).
 */
import { createHash } from 'node:crypto';

import { queryOne, withTransaction, type Pool } from '../db.ts';
import type { Logger } from '../logger.ts';
import { fetchFlpt, LIVE, recordIngestRun, type SnapshotOrigin } from './ingest.ts';
import { parsePtimeNonCountry } from './parse.ts';

export const PTIME_SOURCE = 'ptime_nc';
export const PTIME_SOURCE_URL =
  'https://www.canada.ca/content/dam/ircc/documents/json/data-ptime-non-country-en.json';
/** The real file is under 1 KB; anything near this is not it. */
export const PTIME_MAX_BYTES = 1024 * 1024;

export type PtimeIngestResult =
  | { status: 'unchanged'; sha256: string; snapshot_id: number }
  | {
      status: 'inserted';
      snapshot_id: number;
      sha256: string;
      source_last_updated: string | null;
      steps: number;
      warnings: number;
    }
  | { status: 'failed'; reason: string; sha256?: string };

async function findSnapshot(pool: Pool, sha256: string): Promise<number | null> {
  const row = await queryOne<{ id: number }>(
    pool,
    'select id from official_snapshots where source = $1 and sha256 = $2',
    [PTIME_SOURCE, sha256]
  );
  return row?.id ?? null;
}

/** Store one downloaded file. Idempotent on (source, sha256). Never throws for bad content. */
export async function ingestPtimeBytes(
  pool: Pool,
  bytes: Uint8Array,
  logger: Logger
): Promise<PtimeIngestResult> {
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const existing = await findSnapshot(pool, sha256);
  if (existing !== null) {
    logger.info('ingest ptime_nc: unchanged', { sha256, snapshot_id: existing });
    return { status: 'unchanged', sha256, snapshot_id: existing };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    logger.error('ingest ptime_nc: response is not valid JSON', { sha256 });
    return { status: 'failed', reason: 'Upstream body is not JSON', sha256 };
  }
  return ingestPtimeDocument(pool, sha256, raw, logger, LIVE);
}

/**
 * Store one parsed document under `sha256` (the original file's hash): the
 * common path for a live download (ingestPtimeBytes) and an archived release
 * (seed.ts, where `raw` is an excerpt of the archived file). Idempotent on
 * (source, sha256). Never throws for bad content.
 */
export async function ingestPtimeDocument(
  pool: Pool,
  sha256: string,
  raw: unknown,
  logger: Logger,
  from: SnapshotOrigin
): Promise<PtimeIngestResult> {
  const existing = await findSnapshot(pool, sha256);
  if (existing !== null) {
    logger.info('ingest ptime_nc: unchanged', { sha256, snapshot_id: existing });
    return { status: 'unchanged', sha256, snapshot_id: existing };
  }

  const parsed = parsePtimeNonCountry(raw);
  if (parsed.warnings.length > 0) {
    logger.warn('ingest ptime_nc: parser warnings', {
      count: parsed.warnings.length,
      first: parsed.warnings.slice(0, 20),
    });
  }
  if (parsed.steps.length === 0) {
    // Structure changed: do not store, so a fixed parser can ingest this same file later.
    logger.error('ingest ptime_nc: nothing parsed; structure may have changed', { sha256 });
    return { status: 'failed', reason: 'Parsed no rows; not stored', sha256 };
  }

  const snapshotId = await withTransaction(pool, async (client) => {
    const snapshot = await queryOne<{ id: number }>(
      client,
      `insert into official_snapshots
         (source, sha256, source_last_updated, raw, origin, archive_url, fetched_at)
       values ($1, $2, $3, $4::jsonb, $5, $6, coalesce($7::timestamptz, now()))
       on conflict (source, sha256) do nothing
       returning id`,
      [
        PTIME_SOURCE,
        sha256,
        parsed.source_last_updated,
        JSON.stringify(raw),
        from.origin,
        from.archiveUrl ?? null,
        from.fetchedAt ?? null,
      ]
    );
    if (!snapshot) return null; // a concurrent run stored it first
    await client.query(
      `insert into official_step_times (snapshot_id, step, days, raw_text)
       select $1, r.step, r.days, r.raw_text
         from jsonb_to_recordset($2::jsonb) as r(step text, days integer, raw_text text)`,
      [snapshot.id, JSON.stringify(parsed.steps)]
    );
    return snapshot.id;
  });

  if (snapshotId === null) {
    return { status: 'unchanged', sha256, snapshot_id: (await findSnapshot(pool, sha256)) ?? 0 };
  }

  const result: PtimeIngestResult = {
    status: 'inserted',
    snapshot_id: snapshotId,
    sha256,
    source_last_updated: parsed.source_last_updated,
    steps: parsed.steps.length,
    warnings: parsed.warnings.length,
  };
  logger.info('ingest ptime_nc: inserted', { ...result, origin: from.origin });
  return result;
}

/** Fetch + store + record the check. Never throws: failures are logged and returned. */
export async function runPtimeIngest(
  pool: Pool,
  logger: Logger,
  options: { fetchImpl?: typeof fetch; url?: string; maxBytes?: number } = {}
): Promise<PtimeIngestResult> {
  let result: PtimeIngestResult;
  try {
    const bytes = await fetchFlpt(
      options.fetchImpl,
      options.url ?? PTIME_SOURCE_URL,
      options.maxBytes ?? PTIME_MAX_BYTES
    );
    result = await ingestPtimeBytes(pool, bytes, logger);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    logger.error('ingest ptime_nc: failed', { err });
    result = { status: 'failed', reason };
  }
  await recordIngestRun(pool, result, logger, PTIME_SOURCE);
  return result;
}
