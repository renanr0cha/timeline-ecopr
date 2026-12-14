import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

import { mockMode } from '../dev/dev-tools';
import { env } from './env';
import { logger } from './logger';

/** Keychain (iOS) / Keystore-encrypted (Android) entry holding the whole session as JSON */
const SESSION_KEY = 'auth.session';
/**
 * Readable once the device has been unlocked after a restart (so a launch in the
 * background still finds it), and never restored onto another device from a backup.
 */
const SECURE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};
/** Where versions before secure storage kept the session, unencrypted */
const LEGACY_TOKEN_KEY = 'auth.token';
const LEGACY_USER_KEY = 'auth.user';
/**
 * Set in AsyncStorage once the app has started on this install. AsyncStorage
 * is deleted when the app is uninstalled, but the iOS Keychain is not, so a
 * missing flag next to a Keychain session means a reinstall: that session
 * belongs to the previous install and is discarded.
 */
export const LAUNCHED_KEY = 'app.hasLaunched';
const REQUEST_TIMEOUT_MS = 15_000;

export interface SessionUser {
  id: string;
  email: string;
  /**
   * Whether the user has confirmed their email address. Missing in sessions
   * saved by older versions and from servers that predate email confirmation
   * (then unknown, see lib/email-verification).
   */
  email_verified?: boolean;
}

export interface Session {
  token: string;
  user: SessionUser;
}

/** Error returned by the API, or raised when it cannot be reached. */
export class ApiError extends Error {
  /** Machine-readable code, e.g. `invalid_credentials`, `duplicate_entry`, `network_error` */
  code: string;
  /** HTTP status, or 0 when the request never got a response */
  status: number;
  /** Seconds from the Retry-After header of a 429, when the server sent one */
  retryAfter?: number;

  constructor(code: string, message: string, status: number, retryAfter?: number) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    if (retryAfter !== undefined) this.retryAfter = retryAfter;
    Object.setPrototypeOf(this, ApiError.prototype);
  }
}

/* -------------------------------------------------------------------------- */
/* Session store                                                               */
/* -------------------------------------------------------------------------- */

let currentSession: Session | null = null;
/**
 * Bumped by every sign-in, sign-out and transient session, so a restore()
 * that finishes after one of them does not overwrite the newer session with
 * what it read from storage earlier.
 */
let sessionVersion = 0;
const listeners = new Set<(session: Session | null) => void>();

const notify = () => listeners.forEach((listener) => listener(currentSession));

// Storage operations run one at a time, in call order, so a slow write from an
// earlier sign-in cannot land after a later sign-out and bring the session back
let storageQueue: Promise<unknown> = Promise.resolve();
function queued<T>(operation: () => Promise<T>): Promise<T> {
  const result = storageQueue.then(operation, operation);
  storageQueue = result.catch(() => undefined);
  return result;
}

/** The parsed session, or null if the stored value is not a valid session. */
function parseSession(token: unknown, user: unknown): Session | null {
  if (typeof token !== 'string' || !token || !user || typeof user !== 'object') return null;
  const { id, email, email_verified } = user as Partial<SessionUser>;
  if (typeof id !== 'string' || typeof email !== 'string') return null;
  return {
    token,
    user: typeof email_verified === 'boolean' ? { id, email, email_verified } : { id, email },
  };
}

/**
 * Move a session saved by an older version (unencrypted, in AsyncStorage) into
 * secure storage. The old copy is deleted only once the new one is written, so
 * a failed write leaves it in place for the next launch to try again.
 */
async function migrateLegacySession(): Promise<Session | null> {
  const [[, token], [, user]] = await AsyncStorage.multiGet([LEGACY_TOKEN_KEY, LEGACY_USER_KEY]);
  if (token == null && user == null) return null;

  let session: Session | null = null;
  try {
    session = parseSession(token, user ? JSON.parse(user) : null);
  } catch {
    // Unreadable legacy value: discarded below
  }

  if (session) {
    try {
      await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(session), SECURE_OPTIONS);
    } catch (error) {
      logger.warn('Could not move the saved session to secure storage', { error });
      return session;
    }
  }
  await AsyncStorage.multiRemove([LEGACY_TOKEN_KEY, LEGACY_USER_KEY]).catch(() => undefined);
  return session;
}

/**
 * On the first launch of an install, delete any secure session: on iOS it
 * survives uninstalling the app and would sign a reinstall straight back into
 * the previous account.
 *
 * Only a successful AsyncStorage read that finds neither the launched flag
 * nor the legacy keys counts as a new install (legacy keys mean an upgrade
 * from a version without the flag). If AsyncStorage fails (a read throws, or
 * the flag cannot be written), nothing is deleted: a failing store is no
 * evidence of a reinstall, and without the flag every later launch would look
 * like a first one and delete the session the user signs in with now. The
 * flag is written before the delete for the same reason.
 *
 * Returns false when a leftover session could not be deleted (the caller then
 * starts signed out and the next launch tries again).
 */
async function forgetPreviousInstall(): Promise<boolean> {
  let newInstall: boolean;
  try {
    if ((await AsyncStorage.getItem(LAUNCHED_KEY)) != null) return true;
    const [[, token], [, user]] = await AsyncStorage.multiGet([LEGACY_TOKEN_KEY, LEGACY_USER_KEY]);
    newInstall = token == null && user == null;
  } catch (error) {
    logger.warn('Could not read the launch flag; keeping the saved session', { error });
    return true;
  }

  try {
    await AsyncStorage.setItem(LAUNCHED_KEY, '1');
  } catch (error) {
    logger.warn('Could not record the first launch; keeping the saved session', { error });
    return true;
  }

  if (newInstall) {
    try {
      await SecureStore.deleteItemAsync(SESSION_KEY, SECURE_OPTIONS);
    } catch (error) {
      logger.warn('Could not delete a session left by a previous install', { error });
      // Let the next launch try again
      await AsyncStorage.removeItem(LAUNCHED_KEY).catch(() => undefined);
      return false;
    }
  }
  return true;
}

async function readSession(): Promise<Session | null> {
  if (!(await forgetPreviousInstall())) return null;
  const stored = await SecureStore.getItemAsync(SESSION_KEY, SECURE_OPTIONS);
  if (stored == null) return migrateLegacySession();
  try {
    const { token, user } = JSON.parse(stored);
    return parseSession(token, user);
  } catch {
    return null;
  }
}

export const sessionStore = {
  get(): Session | null {
    return currentSession;
  },

  /**
   * Load the saved session at start-up. Any storage failure means signed out.
   * A sign-in or sign-out made while this is reading wins over what it read.
   */
  async restore(): Promise<Session | null> {
    const startedAt = sessionVersion;
    let restored: Session | null;
    try {
      restored = await queued(readSession);
    } catch (error) {
      logger.warn('Could not read the saved session', { error });
      restored = null;
    }
    if (sessionVersion !== startedAt) return currentSession;
    currentSession = restored;
    notify();
    return currentSession;
  },

  /**
   * Sign in. If the session cannot be saved, it still holds until the app is
   * closed; the next launch then asks the user to sign in again.
   */
  async set(session: Session): Promise<void> {
    sessionVersion++;
    currentSession = session;
    await queued(async () => {
      try {
        await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(session), SECURE_OPTIONS);
      } catch (error) {
        logger.warn('Could not save the session', { error });
        // Never leave an older session behind to be restored at the next launch
        await SecureStore.deleteItemAsync(SESSION_KEY, SECURE_OPTIONS).catch(() => undefined);
      }
      // A legacy copy left by a failed migration belongs to an older sign-in
      await AsyncStorage.multiRemove([LEGACY_TOKEN_KEY, LEGACY_USER_KEY]).catch(() => undefined);
      // This session belongs to this install: the next launch must not discard it
      await AsyncStorage.setItem(LAUNCHED_KEY, '1').catch(() => undefined);
    });
    notify();
  },

  /** Keep a session in memory only (development mock sign-in). */
  setTransient(session: Session): void {
    sessionVersion++;
    currentSession = session;
    notify();
  },

  /** Sign out. Always succeeds in memory; deleting the saved copies is best effort. */
  async clear(): Promise<void> {
    sessionVersion++;
    currentSession = null;
    // Development mock data never carries over to the next sign-in
    mockMode.set(false);
    await queued(() =>
      Promise.all([
        SecureStore.deleteItemAsync(SESSION_KEY, SECURE_OPTIONS).catch((error) =>
          logger.warn('Could not delete the saved session', { error })
        ),
        AsyncStorage.multiRemove([LEGACY_TOKEN_KEY, LEGACY_USER_KEY]).catch(() => undefined),
      ])
    );
    notify();
  },

  subscribe(listener: (session: Session | null) => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

/* -------------------------------------------------------------------------- */
/* Requests                                                                    */
/* -------------------------------------------------------------------------- */

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | undefined | null>;
  /** Send the request without the session token (sign-in, sign-up, reset) */
  anonymous?: boolean;
}

/**
 * Call the API. Resolves with the parsed JSON body (undefined for 204).
 * Throws ApiError for every failure, including network errors and timeouts.
 * A 401 on an authenticated request clears the session, which returns the
 * user to the login screen.
 */
export async function api<T = unknown>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, query, anonymous = false } = options;

  const params = Object.entries(query ?? {}).filter(([, value]) => value != null && value !== '');
  const search = params.length
    ? `?${params.map(([key, value]) => `${key}=${encodeURIComponent(value as string)}`).join('&')}`
    : '';

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  // The token this request is sent with; the session may change before it returns
  const sentToken = !anonymous ? (currentSession?.token ?? null) : null;
  if (sentToken) headers.Authorization = `Bearer ${sentToken}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let response: Response;
  let payload: any = null;
  try {
    response = await fetch(`${env.apiUrl}${path}${search}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    // Read the body inside the timeout too: a response that sends headers and
    // then stalls must not leave the screen loading forever
    if (response.status !== 204) {
      try {
        payload = await response.json();
      } catch (error) {
        if (controller.signal.aborted) throw error;
        // Non-JSON body (e.g. a proxy error page); handled below by status
      }
    }
  } catch {
    // The message is for logs; screens show describeApiError(error), by code
    throw new ApiError(
      'network_error',
      'Could not reach the server. Check your connection and try again.',
      0
    );
  } finally {
    clearTimeout(timeout);
  }

  if (response.status === 204) return undefined as T;

  if (!response.ok) {
    // Only sign out if the rejected token is still the current one: a slow
    // request from an earlier session must not end a newer session
    if (response.status === 401 && sentToken && currentSession?.token === sentToken) {
      await sessionStore.clear();
    }
    const retryAfter = Number(response.headers?.get?.('Retry-After') ?? NaN);
    throw new ApiError(
      payload?.error?.code ?? 'internal_error',
      payload?.error?.message ?? 'Something went wrong. Please try again.',
      response.status,
      Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined
    );
  }

  return payload as T;
}
