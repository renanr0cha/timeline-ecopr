/**
 * Entry point: `node src/index.ts`.
 * Validates env, applies migrations, serves HTTP, stores the bundled archive
 * releases (seed/), schedules IRCC ingestion,
 * shuts down gracefully on SIGTERM/SIGINT.
 */
import type { Server } from 'node:http';

import { serve } from '@hono/node-server';

import { createApp } from './app.ts';
import { getDummyHash } from './auth/crypto.ts';
import { ConfigError, loadConfig } from './config.ts';
import { createPool, isTransientConnectionError } from './db.ts';
import { seedArchive } from './ircc/seed.ts';
import { createLogger } from './logger.ts';
import { createMailer } from './mail.ts';
import { migrate } from './migrate.ts';
import { startScheduler } from './scheduler.ts';

const SHUTDOWN_GRACE_MS = 10_000;

async function migrateWithRetry(
  databaseUrl: string,
  logger: ReturnType<typeof createLogger>
): Promise<void> {
  // The database container may still be starting when the app boots.
  const deadline = Date.now() + 60_000;
  for (let attempt = 1; ; attempt++) {
    try {
      const { applied } = await migrate(databaseUrl, logger);
      logger.info('migrations up to date', { applied: applied.length });
      return;
    } catch (err) {
      const code = (err as { code?: string }).code;
      const transient = isTransientConnectionError(err);
      if (!transient || Date.now() > deadline) throw err;
      logger.warn('database not reachable yet, retrying', { attempt, code });
      await new Promise((r) => setTimeout(r, Math.min(1000 * attempt, 5000)));
    }
  }
}

async function main(): Promise<void> {
  let config;
  try {
    config = loadConfig();
  } catch (err) {
    createLogger().error(err instanceof ConfigError ? err.message : 'Invalid configuration', {
      ...(err instanceof ConfigError ? {} : { err }),
    });
    process.exit(1);
  }

  const logger = createLogger(config.logLevel);
  logger.info('starting', { node: process.version, env: config.nodeEnv, port: config.port });

  await migrateWithRetry(config.databaseUrl, logger);

  const pool = createPool(config.databaseUrl);
  pool.on('error', (err) => logger.error('idle database client error', { err }));

  const mailer = createMailer(config, logger);
  const { app, close: closeApp } = createApp({ pool, config, logger, mailer });
  void getDummyHash(); // precompute so the first sign-in is not slower

  const server = serve({ fetch: app.fetch, port: config.port }, (info) => {
    logger.info('listening', { port: info.port });
  }) as Server;
  // Longer than Traefik's 90 s idle timeout so the proxy never reuses a socket we just closed.
  server.keepAliveTimeout = 95_000;
  server.headersTimeout = 96_000;
  server.requestTimeout = 30_000;

  // Older IRCC releases bundled in seed/ (local files; a no-op once stored).
  // Not awaited: the server answers requests meanwhile. Never throws.
  const seeding = seedArchive(pool, logger);

  const scheduler = startScheduler(pool, logger, {
    ingestEnabled: config.ingestEnabled,
    beforeFirstRun: seeding,
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('shutting down', { signal });
    const force = setTimeout(() => {
      logger.error('forced exit after shutdown timeout');
      process.exit(1);
    }, SHUTDOWN_GRACE_MS);
    force.unref();

    server.close(async () => {
      try {
        await scheduler.stop();
        await seeding;
        closeApp();
        mailer.close?.();
        await pool.end();
        logger.info('stopped');
        process.exit(0);
      } catch (err) {
        logger.error('error during shutdown', { err });
        process.exit(1);
      }
    });
    server.closeIdleConnections();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  process.on('unhandledRejection', (reason) => {
    logger.error('unhandled promise rejection', { err: reason });
  });
}

main().catch((err: unknown) => {
  createLogger().error('fatal startup error', { err });
  process.exit(1);
});
