import { api, Session, sessionStore } from './api';

/**
 * Account actions. Each one throws ApiError on failure; `error.message` is
 * safe to show to the user and `error.code` identifies the case.
 */

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 200;

/** Create an account and sign in. */
export const signUpWithEmail = async (email: string, password: string): Promise<void> => {
  const session = await api<Session>('/v1/auth/signup', {
    method: 'POST',
    body: { email, password },
    anonymous: true,
  });
  await sessionStore.set(session);
};

export const signInWithEmail = async (email: string, password: string): Promise<void> => {
  const session = await api<Session>('/v1/auth/signin', {
    method: 'POST',
    body: { email, password },
    anonymous: true,
  });
  await sessionStore.set(session);
};

/** Sign out. The local session is cleared even if the server cannot be reached. */
export const signOut = async (): Promise<void> => {
  try {
    await api('/v1/auth/signout', { method: 'POST' });
  } catch {
    // The token is discarded locally either way
  }
  await sessionStore.clear();
};

/** Email a 6-digit reset code. Succeeds whether or not the address has an account. */
export const requestPasswordReset = async (email: string): Promise<void> => {
  await api('/v1/auth/password-reset/request', {
    method: 'POST',
    body: { email },
    anonymous: true,
  });
};

/** Set a new password using the emailed code, and sign in. */
export const confirmPasswordReset = async (
  email: string,
  code: string,
  password: string
): Promise<void> => {
  const session = await api<Session>('/v1/auth/password-reset/confirm', {
    method: 'POST',
    body: { email, code, password },
    anonymous: true,
  });
  await sessionStore.set(session);
};

/** Permanently delete the signed-in user's account and all their data. */
export const deleteAccount = async (): Promise<void> => {
  await api('/v1/me', { method: 'DELETE' });
  await sessionStore.clear();
};
