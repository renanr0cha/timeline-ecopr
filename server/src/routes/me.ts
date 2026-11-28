import { Hono } from 'hono';

import { requireAuth } from '../middleware/require-auth.ts';
import type { AppDeps, AppEnv } from '../types.ts';

export function meRoutes(deps: AppDeps) {
  const { pool, logger } = deps;
  const app = new Hono<AppEnv>();
  app.use('*', requireAuth(pool));

  app.get('/', (c) => c.json({ user: c.get('session').user }));

  // Deletes the user; sessions, resets, application and entries cascade.
  app.delete('/', async (c) => {
    const { user } = c.get('session');
    await pool.query('delete from users where id = $1', [user.id]);
    logger.info('user deleted', { user_id: user.id });
    return c.body(null, 204);
  });

  return app;
}
