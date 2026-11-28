import AsyncStorage from '@react-native-async-storage/async-storage';

import { mockMode } from '../dev/dev-tools';
import { env } from './env';

const TOKEN_KEY = 'auth.token';
const USER_KEY = 'auth.user';
const REQUEST_TIMEOUT_MS = 15_000;

export interface SessionUser {
  id: string;
  email: string;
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

  constructor(code: string, message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    Object.setPrototypeOf(this, ApiError.prototype);
  }
}

/* -------------------------------------------------------------------------- */
/* Session store                                                               */
/* -------------------------------------------------------------------------- */

let currentSession: Session | null = null;
const listeners = new Set<(session: Session | null) => void>();

const notify = () => listeners.forEach((listener) => listener(currentSession));

export const sessionStore = {
  get(): Session | null {
    return currentSession;
  },

  /** Load the saved session at start-up. */
  async restore(): Promise<Session | null> {
    try {
      const [[, token], [, user]] = await AsyncStorage.multiGet([TOKEN_KEY, USER_KEY]);
      currentSession = token && user ? { token, user: JSON.parse(user) } : null;
    } catch {
      currentSession = null;
    }
    notify();
    return currentSession;
  },

  async set(session: Session): Promise<void> {
    currentSession = session;
    await AsyncStorage.multiSet([
      [TOKEN_KEY, session.token],
      [USER_KEY, JSON.stringify(session.user)],
    ]);
    notify();
  },

  /** Keep a session in memory only (development mock sign-in). */
  setTransient(session: Session): void {
    currentSession = session;
    notify();
  },

  async clear(): Promise<void> {
    currentSession = null;
    // Development mock data never carries over to the next sign-in
    mockMode.set(false);
    await AsyncStorage.multiRemove([TOKEN_KEY, USER_KEY]);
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
    throw new ApiError(
      payload?.error?.code ?? 'internal_error',
      payload?.error?.message ?? 'Something went wrong. Please try again.',
      response.status
    );
  }

  return payload as T;
}
