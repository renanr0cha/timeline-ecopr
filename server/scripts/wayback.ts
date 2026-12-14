/**
 * Small helpers for the archive seed scripts: list Internet Archive (Wayback
 * Machine) captures of a URL and download their original bytes.
 *
 * Polite by design: one request at a time, a pause between requests, an
 * identifying User-Agent, Retry-After and back-off on HTTP 429/5xx (see
 * archiveGet), and a local cache so a re-run downloads nothing it already
 * has. Used only by the scripts in this directory, never by the server.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const USER_AGENT =
  'timeline-ecopr-archive-seed/1.0 (one-off backfill of public IRCC processing-time files)';
/** Pause between two requests; doubled (up to MAX_PAUSE_MS) each time the archive says we are too fast */
const PAUSE_MS = 5_000;
const MAX_PAUSE_MS = 60_000;
const MAX_ATTEMPTS = 6;
/** Longest single wait; if the archive asks for longer (Retry-After), the script stops instead */
const MAX_WAIT_MS = 15 * 60_000;
const TIMEOUT_MS = 60_000;

export interface Capture {
  /** Wayback timestamp, YYYYMMDDhhmmss (UTC) */
  timestamp: string;
  digest: string;
}

interface RawResponse {
  status: number;
  /** URL after redirects */
  url: string;
  body: Uint8Array;
  /** Retry-After header, if any */
  retryAfter: string | null;
}

/** One GET with Node's fetch (follows redirects, decodes gzip/deflate/br). */
async function get(url: string): Promise<RawResponse> {
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: '*/*' },
    redirect: 'follow',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const body = new Uint8Array(await res.arrayBuffer());
  return { status: res.status, url: res.url, body, retryAfter: res.headers.get('retry-after') };
}

/**
 * Retry-After in milliseconds: either delay-seconds or an HTTP date
 * (RFC 9110 10.2.3). null when absent or unreadable.
 */
export function retryAfterMs(header: string | null, now = Date.now()): number | null {
  if (header === null || header.trim() === '') return null;
  const value = header.trim();
  if (/^\d+$/.test(value)) return Number(value) * 1000;
  const at = Date.parse(value); // an HTTP date such as "Wed, 21 Oct 2026 07:28:00 GMT"
  return Number.isNaN(at) ? null : Math.max(0, at - now);
}

let lastRequest = 0;
let pauseMs = PAUSE_MS;

/**
 * GET that respects the archive's rate limits: one request at a time, at
 * least `pauseMs` between requests, and on HTTP 429 or 5xx a wait of at least
 * what Retry-After asks for and at least an exponential back-off (1, 2, 4, 8,
 * 15 minutes). Each 429 also doubles the pause between later requests. Gives
 * up (throws) after MAX_ATTEMPTS, or at once when asked to wait longer than
 * MAX_WAIT_MS, rather than ignoring the request.
 */
export async function archiveGet(url: string): Promise<RawResponse> {
  for (let attempt = 1; ; attempt++) {
    const wait = lastRequest + pauseMs - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastRequest = Date.now();
    const res = await get(url);
    if (res.status !== 429 && res.status < 500) return res;

    if (res.status === 429) pauseMs = Math.min(pauseMs * 2, MAX_PAUSE_MS);
    const requested = retryAfterMs(res.retryAfter);
    const waitMs = Math.max(requested ?? 0, Math.min(60_000 * 2 ** (attempt - 1), MAX_WAIT_MS));
    if (attempt >= MAX_ATTEMPTS || waitMs > MAX_WAIT_MS) {
      throw new Error(
        `HTTP ${res.status} from the Wayback Machine after ${attempt} attempt(s)` +
          (requested !== null ? `; it asked to wait ${Math.round(requested / 1000)} s` : '') +
          '. Stopping; run the script again later (downloads so far are cached).'
      );
    }
    process.stderr.write(
      `HTTP ${res.status}${requested !== null ? ` (Retry-After ${res.retryAfter})` : ''}; ` +
        `waiting ${Math.round(waitMs / 1000)} s before retrying\n`
    );
    await new Promise((r) => setTimeout(r, waitMs));
  }
}

/**
 * Captures with HTTP status 200, oldest first. `collapse` is passed to the CDX
 * API as is (e.g. "timestamp:6" = at most one capture per month, "digest" =
 * one per distinct content).
 */
export async function listCaptures(url: string, collapse: string): Promise<Capture[]> {
  const cdx = new URL('https://web.archive.org/cdx/search/cdx');
  cdx.searchParams.set('url', url);
  cdx.searchParams.set('output', 'json');
  cdx.searchParams.set('collapse', collapse);
  cdx.searchParams.set('filter', 'statuscode:200');
  cdx.searchParams.set('fl', 'timestamp,digest');
  const res = await archiveGet(cdx.toString());
  if (res.status !== 200) throw new Error(`CDX query failed: HTTP ${res.status}`);
  const rows = JSON.parse(new TextDecoder().decode(res.body)) as string[][];
  return rows
    .slice(1)
    .map(([timestamp, digest]) => ({ timestamp, digest }))
    .filter((c) => /^\d{14}$/.test(c.timestamp));
}

/** The raw-bytes ("id_") URL of a capture: the archived response body, not rewritten. */
export function captureUrl(timestamp: string, url: string): string {
  return `https://web.archive.org/web/${timestamp}id_/${url}`;
}

/** 20251010063346 -> 2025-10-10T06:33:46Z */
export function captureTime(timestamp: string): string {
  const t = timestamp;
  return `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}T${t.slice(8, 10)}:${t.slice(10, 12)}:${t.slice(12, 14)}Z`;
}

/**
 * Original bytes of one capture, and the timestamp of the capture that served
 * them. For a "revisit" (the archive saw the same content again) the archive
 * redirects to the capture that holds the bytes; that capture's timestamp is
 * returned. Looks in cacheDir first (`<timestamp>-<name>`, plus
 * `<timestamp>-<name>.served-by` after a redirect) and stores downloads there.
 */
export async function fetchCapture(
  timestamp: string,
  url: string,
  cacheDir: string
): Promise<{ bytes: Uint8Array; timestamp: string }> {
  const file = path.join(cacheDir, `${timestamp}-${path.basename(new URL(url).pathname)}`);
  try {
    const bytes = new Uint8Array(await readFile(file));
    const servedBy = await readFile(`${file}.served-by`, 'utf8').catch(() => timestamp);
    return { bytes, timestamp: servedBy.trim() };
  } catch {
    // not cached
  }
  const res = await archiveGet(captureUrl(timestamp, url));
  if (res.status !== 200) throw new Error(`capture ${timestamp}: HTTP ${res.status}`);
  const served = /\/web\/(\d{14})id_\//.exec(res.url)?.[1];
  if (!served || !res.url.endsWith(url)) {
    throw new Error(`capture ${timestamp}: unexpected final URL ${res.url}`);
  }
  await mkdir(cacheDir, { recursive: true });
  await writeFile(file, res.body);
  if (served !== timestamp) await writeFile(`${file}.served-by`, served);
  return { bytes: res.body, timestamp: served };
}
