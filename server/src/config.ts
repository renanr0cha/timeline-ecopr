import { z } from 'zod';

import type { CloudflareMailConfig } from './cloudflare-mail.ts';

const booleanFromEnv = (defaultValue: boolean) =>
  z
    .string()
    .trim()
    .toLowerCase()
    .optional()
    .transform((value, ctx) => {
      if (value === undefined || value === '') return defaultValue;
      if (['true', '1', 'yes', 'on'].includes(value)) return true;
      if (['false', '0', 'no', 'off'].includes(value)) return false;
      ctx.addIssue({ code: 'custom', message: 'must be true or false' });
      return z.NEVER;
    });

const optionalString = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value === undefined || value === '' ? undefined : value));

const intFromEnv = (defaultValue: number, min: number, max: number) =>
  z
    .string()
    .trim()
    .optional()
    .transform((value, ctx) => {
      if (value === undefined || value === '') return defaultValue;
      const n = Number(value);
      if (!Number.isInteger(n) || n < min || n > max) {
        ctx.addIssue({ code: 'custom', message: `must be an integer between ${min} and ${max}` });
        return z.NEVER;
      }
      return n;
    });

const EnvSchema = z
  .object({
    DATABASE_URL: z
      .string({ error: 'is required' })
      .trim()
      .min(1, 'is required')
      .refine((v) => /^postgres(ql)?:\/\//.test(v), 'must be a postgres:// or postgresql:// URL'),
    PORT: intFromEnv(3000, 1, 65535),
    NODE_ENV: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v === undefined || v === '' ? 'development' : v)),
    SMTP_URL: optionalString.refine(
      (v) => v === undefined || /^smtps?:\/\//.test(v),
      'must be an smtp:// or smtps:// URL'
    ),
    CLOUDFLARE_ACCOUNT_ID: optionalString,
    CLOUDFLARE_EMAIL_TOKEN: optionalString,
    MAIL_FROM: optionalString,
    CORS_ORIGIN: optionalString,
    INGEST_ENABLED: booleanFromEnv(true),
    TRUSTED_PROXY_HOPS: intFromEnv(1, 0, 10),
    AUTH_RATE_LIMIT_PER_MINUTE: intFromEnv(10, 1, 100_000),
    STATS_MIN_ACCOUNT_AGE_DAYS: intFromEnv(7, 0, 3650),
    LOG_LEVEL: z
      .enum(['debug', 'info', 'warn', 'error'])
      .optional()
      .transform((v) => v ?? 'info'),
  })
  .superRefine((env, ctx) => {
    if (env.SMTP_URL && !env.MAIL_FROM) {
      ctx.addIssue({ code: 'custom', path: ['MAIL_FROM'], message: 'is required when SMTP_URL is set' });
    }
    const cloudflare = ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_EMAIL_TOKEN', 'MAIL_FROM'] as const;
    if (env.CLOUDFLARE_ACCOUNT_ID || env.CLOUDFLARE_EMAIL_TOKEN) {
      for (const name of cloudflare.filter((n) => !env[n])) {
        ctx.addIssue({ code: 'custom', path: [name], message: 'is required to send with Cloudflare' });
      }
    }
  });

export interface Config {
  databaseUrl: string;
  port: number;
  nodeEnv: string;
  isProduction: boolean;
  /** Cloudflare Email Sending; used instead of `smtpUrl` when set. */
  cloudflareMail: CloudflareMailConfig | undefined;
  smtpUrl: string | undefined;
  mailFrom: string | undefined;
  /** Allowed CORS origins; empty = no CORS headers. "*" allows any origin. */
  corsOrigins: string[];
  ingestEnabled: boolean;
  /** Number of reverse proxies in front of the app that append to X-Forwarded-For. */
  trustedProxyHops: number;
  authRateLimitPerMinute: number;
  /** Accounts younger than this are left out of community statistics (0 = no minimum). */
  statsMinAccountAgeDays: number;
  logLevel: 'debug' | 'info' | 'warn' | 'error';
}

export class ConfigError extends Error {}

/** Validate the environment. Throws ConfigError listing every problem (names only, never values). */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join('.') || 'env'} ${i.message}`);
    throw new ConfigError(`Invalid configuration: ${problems.join('; ')}`);
  }
  const e = parsed.data;
  return {
    databaseUrl: e.DATABASE_URL,
    port: e.PORT,
    nodeEnv: e.NODE_ENV,
    isProduction: e.NODE_ENV === 'production',
    cloudflareMail:
      e.CLOUDFLARE_ACCOUNT_ID && e.CLOUDFLARE_EMAIL_TOKEN
        ? { accountId: e.CLOUDFLARE_ACCOUNT_ID, token: e.CLOUDFLARE_EMAIL_TOKEN }
        : undefined,
    smtpUrl: e.SMTP_URL,
    mailFrom: e.MAIL_FROM,
    corsOrigins: e.CORS_ORIGIN
      ? e.CORS_ORIGIN.split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [],
    ingestEnabled: e.INGEST_ENABLED,
    trustedProxyHops: e.TRUSTED_PROXY_HOPS,
    authRateLimitPerMinute: e.AUTH_RATE_LIMIT_PER_MINUTE,
    statsMinAccountAgeDays: e.STATS_MIN_ACCOUNT_AGE_DAYS,
    logLevel: e.LOG_LEVEL,
  };
}
