/**
 * One-line JSON logs on stdout/stderr. Never pass emails, tokens, passwords or
 * reset codes in `fields` (the only exception is the non-production
 * "email not configured" fallback in mail.ts).
 */
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export type LogFields = Record<string, unknown>;

export interface Logger {
  debug(msg: string, fields?: LogFields): void;
  info(msg: string, fields?: LogFields): void;
  warn(msg: string, fields?: LogFields): void;
  error(msg: string, fields?: LogFields): void;
}

const ORDER: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };

function serializeError(error: unknown): unknown {
  if (error instanceof Error) {
    const out: Record<string, unknown> = { name: error.name, message: error.message };
    const code = (error as { code?: unknown }).code;
    if (code !== undefined) out.code = code;
    if (error.stack) out.stack = error.stack.split('\n').slice(0, 6).join('\n');
    return out;
  }
  return String(error);
}

export function createLogger(minLevel: LogLevel = 'info'): Logger {
  const min = ORDER[minLevel];
  const write = (level: LogLevel, msg: string, fields?: LogFields) => {
    if (ORDER[level] < min) return;
    const entry: Record<string, unknown> = { ts: new Date().toISOString(), level, msg };
    if (fields) {
      for (const [key, value] of Object.entries(fields)) {
        entry[key] = key === 'err' || value instanceof Error ? serializeError(value) : value;
      }
    }
    const line = JSON.stringify(entry) + '\n';
    if (level === 'error' || level === 'warn') process.stderr.write(line);
    else process.stdout.write(line);
  };
  return {
    debug: (msg, fields) => write('debug', msg, fields),
    info: (msg, fields) => write('info', msg, fields),
    warn: (msg, fields) => write('warn', msg, fields),
    error: (msg, fields) => write('error', msg, fields),
  };
}

/** A logger that drops everything (tests). */
export const silentLogger: Logger = {
  debug() {},
  info() {},
  warn() {},
  error() {},
};
