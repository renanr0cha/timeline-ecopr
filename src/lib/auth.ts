import { getLanguage } from '../i18n/core';
import { api, Session, sessionStore } from './api';
import { emailVerification } from './email-verification';

/**
 * Account actions. Each one throws ApiError on failure; `error.code`
 * identifies the case (describeApiError turns it into a message in the app's
 * language). Sign-up and the code requests send the app's language
 * (`locale`), so the server writes its emails in it.
 */

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 200;

/**
 * Create an account and sign in. The server emails a confirmation code; the
 * app then opens the "Confirm your email" screen (which can be skipped).
 */
export const signUpWithEmail = async (email: string, password: string): Promise<void> => {
  const session = await api<Session>('/v1/auth/signup', {
    method: 'POST',
    body: { email, password, locale: getLanguage() },
    anonymous: true,
  });
  // Before the session is stored: storing it opens the app, which then
  // starts on the confirmation screen
  emailVerification.noteSignedUp(session.user);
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
    body: { email, locale: getLanguage() },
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

/** Set by deleteAccount, for the one-time notice on the login screen */
let accountJustDeleted = false;

/**
 * Permanently delete the signed-in user's account and all their data. The
 * login screen that opens next says once that it was deleted.
 */
export const deleteAccount = async (): Promise<void> => {
  await api('/v1/me', { method: 'DELETE' });
  // Before the session is cleared: clearing it opens the login screen
  accountJustDeleted = true;
  await sessionStore.clear();
};

/** The account deletion notice: shown by the next login screen only. */
export const accountDeletedNotice = {
  pending: (): boolean => accountJustDeleted,
  clear: (): void => {
    accountJustDeleted = false;
  },
};
