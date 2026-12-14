/**
 * Build server/seed/pr-card-history.json: IRCC's published processing time for
 * a PR card for a new permanent resident (pr_card.new_pr in
 * data-ptime-non-country-en.json), from archived copies of that file in the
 * Internet Archive, at most one capture per month.
 *
 *   node scripts/build-pr-card-history.ts [--cache DIR] [--out FILE]
 *
 * - Lists captures with the CDX API (collapse=timestamp:6: the first capture of
 *   each month with HTTP 200) and downloads each one's original bytes (the
 *   Wayback "id_" URL), sequentially, a few seconds apart, with an identifying
 *   User-Agent. Downloads are cached in --cache (default: a temp dir), so a
 *   re-run only fetches what is new.
 * - Reads each copy with the server's own parser (parsePtimeNonCountry), so the
 *   seed means exactly what a live download would have meant. IRCC's date is
 *   default-update.lastupdated, or pr_card.lastupdated in the 2018-2021 layout.
 * - A capture is skipped, with the reason recorded in `skipped`, when it is not
 *   JSON, has no readable date, has no pr_card.new_pr, or has a value the parser
 *   cannot read as days (other than IRCC's "Not enough data"). Nothing is guessed.
 * - One entry per IRCC date: when several captures carry the same date, the
 *   earliest capture is kept.
 *
 * The server loads the result at boot (src/ircc/seed.ts). Re-running this script
 * and committing the new file adds the new dates on the next deploy.
 */
import { createHash } from 'node:crypto';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { PTIME_SOURCE_URL } from '../src/ircc/ingest-ptime.ts';
import { parsePtimeNonCountry } from '../src/ircc/parse.ts';
import type { PrCardSeed, PrCardSeedEntry } from '../src/ircc/seed.ts';
import { captureTime, captureUrl, fetchCapture, listCaptures } from './wayback.ts';

/** Interpret one archived copy. Returns the entry, or why it was skipped. */
export function extractPrCard(
  bytes: Uint8Array,
  timestamp: string
): PrCardSeedEntry | { skip: string } {
  let doc: unknown;
  try {
    doc = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return { skip: 'not JSON' };
  }
  const parsed = parsePtimeNonCountry(doc);
  const step = parsed.steps.find((s) => s.step === 'ecopr_to_pr_card');
  if (!step) return { skip: 'no pr_card.new_pr' };
  if (step.days === null && !/^not enough data/i.test(step.raw_text)) {
    return { skip: `value not readable as days: ${JSON.stringify(step.raw_text)}` };
  }
  if (!parsed.source_last_updated || !parsed.source_last_updated_field) {
    return { skip: 'no readable last-updated date' };
  }
  return {
    source_last_updated: parsed.source_last_updated,
    date_field: parsed.source_last_updated_field,
    raw_text: step.raw_text,
    days: step.days,
    captured_at: captureTime(timestamp),
    capture_url: captureUrl(timestamp, PTIME_SOURCE_URL),
    sha256: createHash('sha256').update(bytes).digest('hex'),
  };
}

async function main() {
  const { values } = parseArgs({
    options: {
      cache: { type: 'string' },
      out: { type: 'string' },
    },
  });
  const cacheDir = values.cache ?? (await mkdtemp(path.join(tmpdir(), 'ptime-captures-')));
  const out =
    values.out ?? new URL('../seed/pr-card-history.json', import.meta.url).pathname;

  const captures = await listCaptures(PTIME_SOURCE_URL, 'timestamp:6');
  process.stderr.write(`${captures.length} monthly captures; cache ${cacheDir}\n`);

  const byDate = new Map<string, PrCardSeedEntry>();
  const skipped: PrCardSeed['skipped'] = [];
  for (const capture of captures) {
    let bytes: Uint8Array;
    let servedBy: string;
    try {
      ({ bytes, timestamp: servedBy } = await fetchCapture(capture.timestamp, PTIME_SOURCE_URL, cacheDir));
    } catch (err) {
      skipped.push({
        capture_url: captureUrl(capture.timestamp, PTIME_SOURCE_URL),
        reason: `download failed: ${(err as Error).message}`,
      });
      process.stderr.write(`download failed ${capture.timestamp}: ${(err as Error).message}\n`);
      continue;
    }
    // A revisit is served by an earlier capture with the same bytes: cite that one
    const result = extractPrCard(bytes, servedBy);
    if ('skip' in result) {
      skipped.push({ capture_url: captureUrl(capture.timestamp, PTIME_SOURCE_URL), reason: result.skip });
      process.stderr.write(`skip ${capture.timestamp}: ${result.skip}\n`);
      continue;
    }
    // Captures are oldest first, so the first one seen for a date is kept
    if (!byDate.has(result.source_last_updated)) byDate.set(result.source_last_updated, result);
    process.stderr.write(
      `${capture.timestamp}${servedBy !== capture.timestamp ? ` (served by ${servedBy})` : ''}: ${result.source_last_updated} ${result.raw_text}\n`
    );
  }

  const seed: PrCardSeed = {
    description:
      "IRCC's published processing time for a PR card for a new permanent resident (pr_card.new_pr), " +
      'from archived copies of data-ptime-non-country-en.json in the Internet Archive. ' +
      'Government of Canada content. Generated by server/scripts/build-pr-card-history.ts.',
    source_url: PTIME_SOURCE_URL,
    entries: [...byDate.values()].sort((a, b) =>
      a.source_last_updated.localeCompare(b.source_last_updated)
    ),
    skipped,
  };
  await writeFile(out, `${JSON.stringify(seed, null, 1)}\n`);
  process.stderr.write(`wrote ${seed.entries.length} entries (${skipped.length} skipped) to ${out}\n`);
}

if (import.meta.main) {
  await main();
}
