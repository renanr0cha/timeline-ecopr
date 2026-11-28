import type { MiddlewareHandler } from 'hono';

import { findSession } from '../auth/sessions.ts';
import type { Pool } from '../db.ts';
import { unauthorized } from '../errors.ts';
import type { AppEnv } from '../types.ts';

/** Requires `Authorization: Bearer <token>`; sets c.var.session. */
export function requireAuth(pool: Pool): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const header = c.req.header('authorization');
    const m = header ? /^Bearer\s+(\S+)\s*$/i.exec(header) : null;
    if (!m) throw unauthorized();
    const session = await findSession(pool, m[1]);
    if (!session) throw unauthorized();
    c.set('session', session);
    await next();
  };
}
