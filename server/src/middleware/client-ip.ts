import { getConnInfo } from '@hono/node-server/conninfo';
import type { Context } from 'hono';

/**
 * Client IP for rate limiting.
 *
 * Behind Coolify's Traefik the socket peer is the proxy, and the proxy appends
 * the real client address to X-Forwarded-For. With `trustedProxyHops` proxies
 * in front, the client is the entry that many places from the right; entries
 * further left are client-supplied and can be spoofed, so they are ignored.
 * With 0 hops X-Forwarded-For is ignored entirely.
 */
export function getClientIp(c: Context, trustedProxyHops: number): string {
  if (trustedProxyHops > 0) {
    const header = c.req.header('x-forwarded-for');
    if (header) {
      const parts = header
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean);
      if (parts.length > 0) {
        return parts[Math.max(0, parts.length - trustedProxyHops)];
      }
    }
  }
  try {
    return getConnInfo(c).remote.address ?? 'unknown';
  } catch {
    return 'unknown';
  }
}
