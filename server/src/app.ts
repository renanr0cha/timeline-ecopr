import { randomUUID } from 'node:crypto';

import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { HTTPException } from 'hono/http-exception';

import { createSigninThrottle, type SigninThrottle } from './auth/signin-throttle.ts';
import { ApiError, errorBody } from './errors.ts';
import { createRateLimiter, type RateLimiter } from './middleware/rate-limit.ts';
import { applicationRoutes } from './routes/application.ts';
import { authRoutes } from './routes/auth.ts';
import { meRoutes } from './routes/me.ts';
import { officialRoutes } from './routes/official.ts';
import { statsRoutes } from './routes/stats.ts';
import { timelineRoutes } from './routes/timeline.ts';
import type { AppDeps, AppEnv } from './types.ts';

export const MAX_BODY_BYTES = 16 * 1024;

export interface CreatedApp {
  app: Hono<AppEnv>;
  authRateLimiter: RateLimiter;
  signinThrottle: SigninThrottle;
  close(): void;
}

export function createApp(deps: AppDeps): CreatedApp {
  const { pool, config, logger } = deps;
  const app = new Hono<AppEnv>();

  // Request log: one line per request, no query string, no PII.
  app.use('*', async (c, next) => {
    const started = performance.now();
    const requestId = randomUUID();
    c.set('requestId', requestId);
    await next();
    const status = c.res.status;
    const fields = {
      request_id: requestId,
      method: c.req.method,
      path: c.req.path,
      status,
      ms: Math.round((performance.now() - started) * 10) / 10,
    };
    if (c.req.path === '/healthz' && status === 200) logger.debug('request', fields);
    else logger.info('request', fields);
  });

  if (config.corsOrigins.length > 0) {
    app.use(
      '*',
      cors({
        origin: config.corsOrigins.includes('*') ? '*' : config.corsOrigins,
        allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowHeaders: ['Authorization', 'Content-Type'],
        maxAge: 600,
      })
    );
  }

  app.use(
    '*',
    bodyLimit({
      maxSize: MAX_BODY_BYTES,
      onError: (c) => c.json(errorBody('payload_too_large', 'Request body is too large'), 413),
    })
  );

  app.get('/healthz', async (c) => {
    try {
      await pool.query('select 1');
      return c.json({ ok: true });
    } catch (err) {
      logger.error('health check failed', { err });
      return c.json(errorBody('unavailable', 'Database unavailable'), 503);
    }
  });

  const authRateLimiter = createRateLimiter({
    limit: config.authRateLimitPerMinute,
    windowMs: 60_000,
    trustedProxyHops: config.trustedProxyHops,
  });
  app.use('/v1/auth/*', authRateLimiter.middleware);
  const signinThrottle = createSigninThrottle();

  app.route('/v1/auth', authRoutes(deps, signinThrottle));
  app.route('/v1/me', meRoutes(deps));
  app.route('/v1/timeline', timelineRoutes(deps));
  app.route('/v1/application', applicationRoutes(deps));
  app.route('/v1/stats', statsRoutes(deps));
  app.route('/v1/official', officialRoutes(deps));

  app.notFound((c) => c.json(errorBody('not_found', 'Not found'), 404));

  app.onError((err, c) => {
    if (err instanceof ApiError) {
      return c.json(errorBody(err.code, err.message), err.status, err.headers);
    }
    if (err instanceof HTTPException && err.status < 500) {
      const code = err.status === 401 ? 'unauthorized' : err.status === 404 ? 'not_found' : 'validation_error';
      return c.json(errorBody(code, err.message || 'Bad request'), err.status);
    }
    logger.error('unhandled error', {
      request_id: c.get('requestId'),
      method: c.req.method,
      path: c.req.path,
      err,
    });
    return c.json(errorBody('internal_error', 'Internal server error'), 500);
  });

  return {
    app,
    authRateLimiter,
    signinThrottle,
    close: () => authRateLimiter.stop(),
  };
}
