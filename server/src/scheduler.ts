/**
 * In-process daily jobs (no cron dependency): IRCC ingestion (the flpt file,
 * then the non-country processing-times file for the PR card) and cleanup of
 * expired sessions / reset codes / email confirmation codes. First run ~30 s after boot, then every 24 h.
 * Errors are logged and never escape.
 */
import { purgeExpired } from './auth/sessions.ts';
import type { Pool } from './db.ts';
import { runPtimeIngest } from './ircc/ingest-ptime.ts';
import { runIngest } from './ircc/ingest.ts';
import type { Logger } from './logger.ts';

export const FIRST_RUN_DELAY_MS = 30_000;
export const INTERVAL_MS = 24 * 60 * 60 * 1000;

export interface Scheduler {
  /** Run the jobs now (unless a run is in progress) and wait for it. */
  runNow(): Promise<void>;
  /** Resolves when the current run (if any) has finished. */
  stop(): Promise<void>;
}

export function startScheduler(
  pool: Pool,
  logger: Logger,
  options: {
    ingestEnabled: boolean;
    firstRunDelayMs?: number;
    intervalMs?: number;
    /** Test hook: replaces global fetch for the IRCC downloads (both files). */
    fetchImpl?: typeof fetch;
    /**
     * Settles when archive seeding (ircc/seed.ts) has finished; the first run
     * waits for it so the first live download comes after the bundled history.
     */
    beforeFirstRun?: Promise<unknown>;
  }
): Scheduler {
  let running: Promise<void> | null = null;
  let stopped = false;

  const runOnce = async () => {
    await options.beforeFirstRun?.catch(() => {});
    if (options.ingestEnabled) {
      // Both never throw; one failing does not stop the other.
      await runIngest(pool, logger, { fetchImpl: options.fetchImpl });
      await runPtimeIngest(pool, logger, { fetchImpl: options.fetchImpl });
    }
    try {
      const purged = await purgeExpired(pool);
      if (purged.sessions > 0 || purged.resets > 0 || purged.verifications > 0) {
        logger.info('purged expired rows', purged);
      }
    } catch (err) {
      logger.error('purge failed', { err });
    }
  };

  const tick = () => {
    if (stopped || running) return;
    running = runOnce()
      .catch((err: unknown) => logger.error('scheduled job failed', { err }))
      .finally(() => {
        running = null;
      });
  };

  let interval: NodeJS.Timeout | undefined;
  const first = setTimeout(() => {
    tick();
    interval = setInterval(tick, options.intervalMs ?? INTERVAL_MS);
    interval.unref();
  }, options.firstRunDelayMs ?? FIRST_RUN_DELAY_MS);
  first.unref();

  if (!options.ingestEnabled) logger.info('IRCC ingestion disabled (INGEST_ENABLED=false)');

  return {
    runNow: async () => {
      tick();
      if (running) await running;
    },
    async stop() {
      stopped = true;
      clearTimeout(first);
      if (interval) clearInterval(interval);
      if (running) await running;
    },
  };
}
