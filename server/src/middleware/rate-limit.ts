import type { MiddlewareHandler } from 'hono';

import { ApiError } from '../errors.ts';
import { getClientIp, rateLimitKey } from './client-ip.ts';

interface Bucket {
  count: number;
  resetAt: number;
}

export interface RateLimiter {
  middleware: MiddlewareHandler;
  /** Drop all counters (tests). */
  reset(): void;
  stop(): void;
}

/**
 * Fixed-window, per-IP, in-memory rate limiter. Good enough for a single
 * container; counters reset on restart. IPv6 clients are counted per /64
 * (see rateLimitKey).
 */
export function createRateLimiter(options: {
  limit: number;
  windowMs: number;
  trustedProxyHops: number;
  maxKeys?: number;
}): RateLimiter {
  const buckets = new Map<string, Bucket>();
  const maxKeys = options.maxKeys ?? 50_000;

  const sweep = () => {
    const now = Date.now();
    for (const [key, bucket] of buckets) if (bucket.resetAt <= now) buckets.delete(key);
  };
  const timer = setInterval(sweep, Math.max(options.windowMs, 10_000));
  timer.unref();

  const middleware: MiddlewareHandler = async (c, next) => {
    const now = Date.now();
    const key = rateLimitKey(getClientIp(c, options.trustedProxyHops));
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      if (buckets.size >= maxKeys) sweep();
      bucket = { count: 0, resetAt: now + options.windowMs };
      buckets.set(key, bucket);
    }
    bucket.count += 1;
    if (bucket.count > options.limit) {
      const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      throw new ApiError(429, 'rate_limited', 'Too many requests, try again later', {
        'Retry-After': String(retryAfter),
      });
    }
    await next();
  };

  return {
    middleware,
    reset: () => buckets.clear(),
    stop: () => clearInterval(timer),
  };
}
