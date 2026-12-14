/**
 * One-shot IRCC ingestion: `npm run ingest` (or `node src/cli/ingest.ts`).
 * Needs DATABASE_URL; applies pending migrations first.
 * Ingests both IRCC files (flpt, then ptime_nc) and prints one JSON line each.
 * Exit code 0 when both are inserted or unchanged, 1 if either failed.
 */
import { ConfigError, loadConfig, type Config } from '../config.ts';
import { createPool } from '../db.ts';
import { runPtimeIngest } from '../ircc/ingest-ptime.ts';
import { runIngest } from '../ircc/ingest.ts';
import { createLogger } from '../logger.ts';
import { migrate } from '../migrate.ts';

let config: Config;
try {
  config = loadConfig();
} catch (err) {
  if (!(err instanceof ConfigError)) throw err;
  process.stderr.write(`${err.message}\n`);
  process.exit(1);
}
const logger = createLogger(config.logLevel);
await migrate(config.databaseUrl, logger);
const pool = createPool(config.databaseUrl, { max: 2, applicationName: 'timeline-ecopr-ingest' });
try {
  const flpt = await runIngest(pool, logger);
  process.stdout.write(JSON.stringify({ source: 'flpt', ...flpt }) + '\n');
  const ptime = await runPtimeIngest(pool, logger);
  process.stdout.write(JSON.stringify({ source: 'ptime_nc', ...ptime }) + '\n');
  process.exitCode = flpt.status === 'failed' || ptime.status === 'failed' ? 1 : 0;
} finally {
  await pool.end();
}
