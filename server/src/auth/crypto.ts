/**
 * Password hashing (scrypt, node:crypto only), opaque session tokens and
 * reset codes.
 *
 * Stored hash format: scrypt$<N>$<r>$<p>$<salt base64url>$<key base64url>
 * Parameters are stored per hash so they can be raised later without breaking
 * existing passwords.
 */
import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';

// N=2^15, r=8 -> 32 MiB per hash (128 * N * r). A deliberate compromise for a
// small shared VPS; auth routes are rate limited.
const N = 2 ** 15;
const R = 8;
const P = 1;
const KEY_LENGTH = 32;
const SALT_LENGTH = 16;
const MAX_MEM = 64 * 1024 * 1024;

function scryptAsync(
  password: string,
  salt: Buffer,
  keylen: number,
  params: { N: number; r: number; p: number }
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password.normalize('NFKC'), salt, keylen, { ...params, maxmem: MAX_MEM }, (err, key) =>
      err ? reject(err) : resolve(key)
    );
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_LENGTH);
  const key = await scryptAsync(password, salt, KEY_LENGTH, { N, r: R, p: P });
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64url')}$${key.toString('base64url')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, n, r, p, saltText, keyText] = parts;
  const params = { N: Number(n), r: Number(r), p: Number(p) };
  if (!Number.isInteger(params.N) || !Number.isInteger(params.r) || !Number.isInteger(params.p)) {
    return false;
  }
  const expected = Buffer.from(keyText, 'base64url');
  if (expected.length === 0) return false;
  const actual = await scryptAsync(password, Buffer.from(saltText, 'base64url'), expected.length, params);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

let dummyHash: Promise<string> | undefined;

/**
 * A real hash of a random password, computed once. Sign-in verifies against it
 * when the email is unknown so both paths cost one scrypt.
 */
export function getDummyHash(): Promise<string> {
  dummyHash ??= hashPassword(randomBytes(16).toString('hex'));
  return dummyHash;
}

export function sha256Hex(input: string | Buffer): string {
  return createHash('sha256').update(input).digest('hex');
}

/** 32 random bytes, base64url (43 chars). */
export function generateSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

/** Uniformly random 6-digit numeric code, "000000".."999999" (reset and email confirmation codes). */
export function generateResetCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, '0');
}

/** Reset codes are bound to the user so equal codes hash differently per user. */
export function hashResetCode(userId: string, code: string): string {
  return sha256Hex(`password-reset:${userId}:${code}`);
}

/**
 * Email confirmation codes are bound to the user and to the address they were
 * sent to (lower-cased, as the column is case-insensitive), and use their own
 * prefix so a reset code can never be accepted as a confirmation code.
 */
export function hashEmailVerificationCode(userId: string, email: string, code: string): string {
  return sha256Hex(`email-verification:${userId}:${email.toLowerCase()}:${code}`);
}

export function safeEqualHex(a: string, b: string): boolean {
  const x = Buffer.from(a, 'hex');
  const y = Buffer.from(b, 'hex');
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}
