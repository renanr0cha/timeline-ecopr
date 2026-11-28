import type { SessionInfo } from './auth/sessions.ts';
import type { Config } from './config.ts';
import type { Pool } from './db.ts';
import type { Logger } from './logger.ts';
import type { Mailer } from './mail.ts';

export interface AppDeps {
  pool: Pool;
  config: Config;
  logger: Logger;
  mailer: Mailer;
}

export type AppEnv = {
  Variables: {
    session: SessionInfo;
    requestId: string;
  };
};
