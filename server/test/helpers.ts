import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';

import { serve } from '@hono/node-server';
import pg from 'pg';

import { createApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { createPool, type Pool } from '../src/db.ts';
import { silentLogger } from '../src/logger.ts';
import type { EmailVerificationMessage, Mailer, PasswordResetMessage } from '../src/mail.ts';
import { migrate } from '../src/migrate.ts';

export const FIXTURE_PATH = new URL('./fixtures/flpt-trimmed.json', import.meta.url);
export const fixtureBytes = () => new Uint8Array(readFileSync(FIXTURE_PATH));
/** The real data-ptime-non-country-en.json downloaded 2026-12-13 (lastupdated "December 9, 2026"). */
export const PTIME_FIXTURE_PATH = new URL('./fixtures/ptime-non-country.json', import.meta.url);
export const ptimeFixtureBytes = () => new Uint8Array(readFileSync(PTIME_FIXTURE_PATH));

function adminUrl(): string {
  const url = process.env.TEST_ADMIN_DATABASE_URL;
  if (!url) throw new Error('TEST_ADMIN_DATABASE_URL is not set; run the tests with `npm test`');
  return url;
}

export interface TestDb {
  url: string;
  pool: Pool;
  drop(): Promise<void>;
}

/** A fresh, migrated database for one test file. */
export async function createTestDb(): Promise<TestDb> {
  const name = `t_${randomBytes(6).toString('hex')}`;
  const admin = new pg.Client({ connectionString: adminUrl() });
  await admin.connect();
  await admin.query(`create database ${name}`);
  await admin.end();
  const u = new URL(adminUrl());
  u.pathname = `/${name}`;
  const url = u.toString();
  await migrate(url, silentLogger);
  const pool = createPool(url, { max: 4 });
  return {
    url,
    pool,
    async drop() {
      await pool.end();
      const c = new pg.Client({ connectionString: adminUrl() });
      await c.connect();
      await c.query(`drop database if exists ${name} with (force)`);
      await c.end();
    },
  };
}

/** Collects messages of one kind; `next` waits for one that has not arrived yet. */
class Outbox<M> {
  sent: M[] = [];
  private waiters: Array<(m: M) => void> = [];

  push(message: M) {
    this.sent.push(message);
    const w = this.waiters.shift();
    w?.(message);
  }

  next(from: number, timeoutMs: number): Promise<M> {
    if (this.sent.length > from) return Promise.resolve(this.sent[from]);
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('no email sent')), timeoutMs);
      this.waiters.push((m) => {
        clearTimeout(t);
        resolve(m);
      });
    });
  }
}

/**
 * Password reset and email confirmation messages are kept apart, so a
 * confirmation code sent in the background after a signup never shows up
 * where a test waits for a reset code.
 */
export class CapturingMailer implements Mailer {
  private resets = new Outbox<PasswordResetMessage>();
  private verifications = new Outbox<EmailVerificationMessage>();

  /** Password reset messages, oldest first. */
  get sent(): PasswordResetMessage[] {
    return this.resets.sent;
  }

  /** Email confirmation messages, oldest first. */
  get verificationsSent(): EmailVerificationMessage[] {
    return this.verifications.sent;
  }

  async sendPasswordResetCode(message: PasswordResetMessage): Promise<void> {
    this.resets.push(message);
  }

  async sendEmailVerificationCode(message: EmailVerificationMessage): Promise<void> {
    this.verifications.push(message);
  }

  /** Resolves with the next reset message (or one already sent after index `from`). */
  next(from = this.sent.length, timeoutMs = 3000): Promise<PasswordResetMessage> {
    return this.resets.next(from, timeoutMs);
  }

  /** Resolves with the next confirmation message (or one already sent after index `from`). */
  nextVerification(from = this.verificationsSent.length, timeoutMs = 3000): Promise<EmailVerificationMessage> {
    return this.verifications.next(from, timeoutMs);
  }
}

export interface ApiResponse<T = any> {
  status: number;
  body: T;
  headers: Headers;
}

export interface TestServer {
  baseUrl: string;
  db: TestDb;
  mailer: CapturingMailer;
  api<T = any>(
    method: string,
    path: string,
    options?: { token?: string; body?: unknown; rawBody?: string; headers?: Record<string, string> }
  ): Promise<ApiResponse<T>>;
  /** Sign up a fresh user; returns token and user. */
  signup(
    email?: string,
    password?: string
  ): Promise<{ token: string; user: { id: string; email: string; email_verified: boolean } }>;
  /** Sign up a fresh user and confirm their email directly in the database. */
  signupVerified(email?: string, password?: string): ReturnType<TestServer['signup']>;
  resetRateLimit(): void;
  close(): Promise<void>;
}

export async function startTestServer(env: Record<string, string> = {}): Promise<TestServer> {
  const db = await createTestDb();
  const config = loadConfig({
    DATABASE_URL: db.url,
    NODE_ENV: 'test',
    INGEST_ENABLED: 'false',
    AUTH_RATE_LIMIT_PER_MINUTE: '100000',
    ...env,
  });
  const mailer = new CapturingMailer();
  const created = createApp({ pool: db.pool, config, logger: silentLogger, mailer });
  const server = await new Promise<ReturnType<typeof serve>>((resolve) => {
    const s = serve({ fetch: created.app.fetch, port: 0, hostname: '127.0.0.1' }, () => resolve(s));
  });
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  const api: TestServer['api'] = async (method, path, options = {}) => {
    const headers: Record<string, string> = { ...(options.headers ?? {}) };
    if (options.token) headers.authorization = `Bearer ${options.token}`;
    let body: string | undefined;
    if (options.rawBody !== undefined) {
      body = options.rawBody;
      headers['content-type'] ??= 'application/json';
    } else if (options.body !== undefined) {
      body = JSON.stringify(options.body);
      headers['content-type'] = 'application/json';
    }
    const res = await fetch(baseUrl + path, { method, headers, body });
    const text = await res.text();
    let parsed: unknown = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = text;
      }
    }
    return { status: res.status, body: parsed as any, headers: res.headers };
  };

  let counter = 0;
  const signup: TestServer['signup'] = async (email, password = 'correct horse battery') => {
    const address = email ?? `user${++counter}-${randomBytes(4).toString('hex')}@example.com`;
    const res = await api('POST', '/v1/auth/signup', { body: { email: address, password } });
    if (res.status !== 201) throw new Error(`signup failed: ${res.status} ${JSON.stringify(res.body)}`);
    return res.body;
  };

  const signupVerified: TestServer['signupVerified'] = async (email, password) => {
    const result = await signup(email, password);
    await db.pool.query('update users set email_verified_at = now() where id = $1', [result.user.id]);
    return { ...result, user: { ...result.user, email_verified: true } };
  };

  return {
    baseUrl,
    db,
    mailer,
    api,
    signup,
    signupVerified,
    resetRateLimit: () => created.authRateLimiter.reset(),
    async close() {
      created.close();
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
        (server as import('node:http').Server).closeAllConnections?.();
      });
      await db.drop();
    },
  };
}

/** 'YYYY-MM-DD' for today (UTC) shifted by `days`. */
export function utcDate(days = 0): string {
  const now = new Date();
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + days));
  return d.toISOString().slice(0, 10);
}

/** First day of the UTC month `monthsAgo` months back, plus `dayOffset` days. */
export function monthStart(monthsAgo: number, dayOffset = 0): string {
  const now = new Date();
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthsAgo, 1 + dayOffset));
  return d.toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
