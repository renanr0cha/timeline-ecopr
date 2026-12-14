import { isIP } from 'node:net';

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

/** The 8 groups of an IPv6 address as numbers, or null if it is not one. */
function ipv6Groups(address: string): number[] | null {
  if (isIP(address) !== 6) return null;
  let text = address.toLowerCase();
  // An embedded IPv4 address at the end (::ffff:1.2.3.4, 64:ff9b::1.2.3.4) is two groups
  const v4 = /(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(text);
  if (v4) {
    const [a, b, c, d] = v4.slice(1).map(Number);
    text = text.slice(0, v4.index) + `${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const [head, tail] = text.includes('::') ? text.split('::') : [text, undefined];
  const headGroups = head ? head.split(':') : [];
  const tailGroups = tail ? tail.split(':') : [];
  const missing = 8 - headGroups.length - tailGroups.length;
  const groups = [...headGroups, ...Array<string>(tail === undefined ? 0 : missing).fill('0'), ...tailGroups];
  return groups.length === 8 ? groups.map((group) => parseInt(group, 16)) : null;
}

/**
 * The rate-limit key for a client address. An IPv6 client usually holds a
 * whole /64 (one home or phone network) and can pick any address in it, so
 * IPv6 addresses are keyed by their /64 prefix. IPv4 addresses, IPv4-mapped
 * IPv6 addresses (::ffff:1.2.3.4) and anything that is not an IP address are
 * keyed as they are (IPv4-mapped ones as the IPv4 address).
 */
export function rateLimitKey(address: string): string {
  // Drop brackets and a zone ("[fe80::1%eth0]")
  const bare = address.replace(/^\[(.*)\]$/, '$1').replace(/%.*$/, '');
  const groups = ipv6Groups(bare);
  if (!groups) return address;
  if (groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff) {
    return [groups[6] >> 8, groups[6] & 0xff, groups[7] >> 8, groups[7] & 0xff].join('.');
  }
  return `${groups
    .slice(0, 4)
    .map((g) => g.toString(16))
    .join(':')}::/64`;
}
