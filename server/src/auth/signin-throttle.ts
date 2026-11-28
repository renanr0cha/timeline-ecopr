/**
 * Per-account sign-in throttle (in addition to the per-IP limit).
 *
 * After `maxFailures` failed sign-ins for the same email within `windowMs`
 * (counted from the first failure), further attempts for that email are
 * rejected until the window passes, whether or not the account exists, so the
 * throttle is not an enumeration oracle. A successful sign-in before the
 * limit clears the counter. In memory, keyed by sha256 of the normalised
 * email, with a bounded number of keys.
 */
import { sha256Hex } from './crypto.ts';

interface Entry {
  failures: number;
  windowEndsAt: number;
}

export interface SigninThrottle {
  /** Seconds until the email may try again, or 0 if it may try now. */
  blockedFor(email: string): number;
  recordFailure(email: string): void;
  recordSuccess(email: string): void;
  reset(): void;
  readonly size: number;
}

export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function createSigninThrottle(
  options: {
    maxFailures?: number;
    windowMs?: number;
    maxKeys?: number;
    now?: () => number;
  } = {}
): SigninThrottle {
  const maxFailures = options.maxFailures ?? 10;
  const windowMs = options.windowMs ?? 15 * 60_000;
  const maxKeys = options.maxKeys ?? 100_000;
  const now = options.now ?? Date.now;
  const entries = new Map<string, Entry>();
  const keyOf = (email: string) => sha256Hex(`signin:${normaliseEmail(email)}`);

  const sweep = () => {
    const t = now();
    for (const [key, entry] of entries) if (entry.windowEndsAt <= t) entries.delete(key);
  };

  return {
    blockedFor(email) {
      const key = keyOf(email);
      const entry = entries.get(key);
      if (!entry) return 0;
      const t = now();
      if (entry.windowEndsAt <= t) {
        entries.delete(key);
        return 0;
      }
      return entry.failures >= maxFailures ? Math.max(1, Math.ceil((entry.windowEndsAt - t) / 1000)) : 0;
    },
    recordFailure(email) {
      const key = keyOf(email);
      const t = now();
      const entry = entries.get(key);
      if (entry && entry.windowEndsAt > t) {
        entry.failures += 1;
        return;
      }
      if (entries.size >= maxKeys) {
        sweep();
        // Still full: evict the oldest key (Map keeps insertion order).
        while (entries.size >= maxKeys) entries.delete(entries.keys().next().value!);
      }
      entries.set(key, { failures: 1, windowEndsAt: t + windowMs });
    },
    recordSuccess(email) {
      entries.delete(keyOf(email));
    },
    reset() {
      entries.clear();
    },
    get size() {
      return entries.size;
    },
  };
}
