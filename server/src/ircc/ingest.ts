/**
 * IRCC ingestion: download the published file and store it as a snapshot.
 *
 * Flow: fetch -> sha256 -> skip if (source, sha256) already stored ->
 *       parse (parse.ts, unchanged) -> snapshot + parsed rows in one transaction.
 * Every attempt made through runIngest (inserted, unchanged or failed) is also
 * recorded in official_ingest_runs.
 */
import { createHash } from 'node:crypto';

import { queryOne, withTransaction, type Pool } from '../db.ts';
import type { Logger } from '../logger.ts';
import { parseFlpt } from './parse.ts';

export const SOURCE = 'flpt';
export const SOURCE_URL = 'https://www.canada.ca/content/dam/ircc/documents/json/flpt-en.json';
// Plain, honest User-Agent. (A browser-like UA reportedly times out on canada.ca.)
export const USER_AGENT = 'timeline-ecopr-ingest/1.0 (daily fetch of public IRCC processing times)';
const FETCH_TIMEOUT_MS = 60_000;
export const MAX_BYTES = 20 * 1024 * 1024;

export type IngestResult =
  | { status: 'unchanged'; sha256: string; snapshot_id: number }
  | {
      status: 'inserted';
      snapshot_id: number;
      sha256: string;
      source_last_updated: string | null;
      programs: number;
      cohorts: number;
      warnings: number;
    }
  | { status: 'failed'; reason: string; sha256?: string };

export async function fetchFlpt(
  fetchImpl: typeof fetch = fetch,
  url = SOURCE_URL,
  maxBytes = MAX_BYTES
): Promise<Uint8Array> {
  const controller = new AbortController();
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(FETCH_TIMEOUT_MS)]);
  const res = await fetchImpl(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    signal,
  });
  if (!res.ok) {
    controller.abort();
    throw new Error(`Upstream returned HTTP ${res.status}`);
  }

  // Reject early on a declared size over the limit, without reading the body.
  const declared = Number(res.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    controller.abort();
    await res.body?.cancel().catch(() => {});
    throw new Error(`Upstream body too large (Content-Length ${declared} bytes)`);
  }
  if (!res.body) return new Uint8Array(0);

  // Stream with a running total so an undeclared or lying length cannot make us
  // buffer more than maxBytes.
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      controller.abort();
      await reader.cancel().catch(() => {});
      throw new Error(`Upstream body too large (more than ${maxBytes} bytes)`);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/**
 * Where a stored file came from. Live downloads use the defaults; archived
 * copies of earlier IRCC releases (seed.ts) say so and carry the capture.
 */
export interface SnapshotOrigin {
  origin: 'live' | 'archive';
  /** For archive copies: when the Internet Archive captured the file (ISO 8601) */
  fetchedAt?: string;
  /** For archive copies: the capture URL */
  archiveUrl?: string;
}

export const LIVE: SnapshotOrigin = { origin: 'live' };

/** Store one downloaded file. Idempotent on (source, sha256). Never throws for bad content. */
export async function ingestBytes(
  pool: Pool,
  bytes: Uint8Array,
  logger: Logger,
  from: SnapshotOrigin = LIVE
): Promise<IngestResult> {
  const sha256 = createHash('sha256').update(bytes).digest('hex');

  // 1. Already stored? (The insert below also guards this with ON CONFLICT DO NOTHING.)
  const existing = await queryOne<{ id: number }>(
    pool,
    'select id from official_snapshots where source = $1 and sha256 = $2',
    [SOURCE, sha256]
  );
  if (existing) {
    logger.info('ingest: unchanged', { sha256, snapshot_id: existing.id });
    return { status: 'unchanged', sha256, snapshot_id: existing.id };
  }

  // 2. Parse.
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    logger.error('ingest: response is not valid JSON', { sha256 });
    return { status: 'failed', reason: 'Upstream body is not JSON', sha256 };
  }
  const parsed = parseFlpt(raw);
  if (parsed.warnings.length > 0) {
    logger.warn('ingest: parser warnings', {
      count: parsed.warnings.length,
      first: parsed.warnings.slice(0, 20),
    });
  }
  if (parsed.cohorts.length === 0 || parsed.programs.length === 0) {
    // Structure changed: do not store, so a fixed parser can ingest this same file later.
    logger.error('ingest: nothing parsed; structure may have changed', {
      sha256,
      programs: parsed.programs.length,
      cohorts: parsed.cohorts.length,
    });
    return { status: 'failed', reason: 'Parsed no rows; not stored', sha256 };
  }

  // 3. Store snapshot + parsed rows atomically.
  const snapshotId = await withTransaction(pool, async (client) => {
    const snapshot = await queryOne<{ id: number }>(
      client,
      `insert into official_snapshots
         (source, sha256, source_last_updated, raw, origin, archive_url, fetched_at)
       values ($1, $2, $3, $4::jsonb, $5, $6, coalesce($7::timestamptz, now()))
       on conflict (source, sha256) do nothing
       returning id`,
      [
        SOURCE,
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
      `insert into official_program_estimates
         (snapshot_id, program_key, region, current_months, current_text, total_waiting, total_waiting_text)
       select $1, r.program_key, r.region, r.current_months, r.current_text, r.total_waiting, r.total_waiting_text
         from jsonb_to_recordset($2::jsonb) as r(
           program_key text, region text, current_months numeric, current_text text,
           total_waiting integer, total_waiting_text text
         )`,
      [snapshot.id, JSON.stringify(parsed.programs)]
    );
    await client.query(
      `insert into official_cohort_estimates
         (snapshot_id, program_key, region, application_month, months_left, status,
          people_ahead, people_ahead_text, raw_text)
       select $1, r.program_key, r.region, r.application_month, r.months_left, r.status,
              r.people_ahead, r.people_ahead_text, r.raw_text
         from jsonb_to_recordset($2::jsonb) as r(
           program_key text, region text, application_month date, months_left numeric, status text,
           people_ahead integer, people_ahead_text text, raw_text text
         )`,
      [snapshot.id, JSON.stringify(parsed.cohorts)]
    );
    return snapshot.id;
  });

  if (snapshotId === null) {
    const again = await queryOne<{ id: number }>(
      pool,
      'select id from official_snapshots where source = $1 and sha256 = $2',
      [SOURCE, sha256]
    );
    // 0 only if the concurrent row vanished in between; recordIngestRun stores it as null.
    return { status: 'unchanged', sha256, snapshot_id: again?.id ?? 0 };
  }

  const result: IngestResult = {
    status: 'inserted',
    snapshot_id: snapshotId,
    sha256,
    source_last_updated: parsed.source_last_updated,
    programs: parsed.programs.length,
    cohorts: parsed.cohorts.length,
    warnings: parsed.warnings.length,
  };
  logger.info('ingest: inserted', { ...result, origin: from.origin });
  return result;
}

/**
 * What recordIngestRun needs from any source's result. 'seeded' records that
 * an archived release was stored at boot (seed.ts); it is not a check of
 * IRCC's live file and is never counted as one.
 */
export type IngestRunOutcome =
  | { status: 'inserted' | 'unchanged' | 'seeded'; snapshot_id: number }
  | { status: 'failed'; reason: string };

/**
 * Record one check in official_ingest_runs, so "checked today, unchanged" can be
 * told apart from "not checked". Never throws (the database may be the reason
 * the run failed); a recording failure is only logged.
 */
export async function recordIngestRun(
  pool: Pool,
  result: IngestRunOutcome,
  logger: Logger,
  source: string = SOURCE
): Promise<void> {
  const snapshotId =
    result.status !== 'failed' && result.snapshot_id > 0 ? result.snapshot_id : null;
  const reason = result.status === 'failed' ? result.reason.slice(0, 500) : null;
  try {
    await pool.query(
      `insert into official_ingest_runs (source, status, snapshot_id, reason)
       values ($1, $2, $3, $4)`,
      [source, result.status, snapshotId, reason]
    );
  } catch (err) {
    logger.error('ingest: could not record the run', { err, source, status: result.status });
  }
}

/** Fetch + store + record the check. Never throws: failures are logged and returned. */
export async function runIngest(
  pool: Pool,
  logger: Logger,
  options: { fetchImpl?: typeof fetch; url?: string; maxBytes?: number } = {}
): Promise<IngestResult> {
  let result: IngestResult;
  try {
    const bytes = await fetchFlpt(options.fetchImpl, options.url, options.maxBytes);
    result = await ingestBytes(pool, bytes, logger);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    logger.error('ingest: failed', { err });
    result = { status: 'failed', reason };
  }
  await recordIngestRun(pool, result, logger);
  return result;
}
