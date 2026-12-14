import { useSyncExternalStore } from 'react';

import { mockMode, useMockMode } from '../dev/dev-tools';
import { getLanguage, Language, t } from '../i18n';
import { api, ApiError, sessionStore, SessionUser } from './api';
import { describeApiError } from './api-errors';

/**
 * Email confirmation: what the app knows about the signed-in user's email,
 * and the actions of the "Confirm your email" screen.
 *
 * Confirming is never required to use the app. It makes sure password reset
 * codes reach the user, and the server only counts confirmed accounts in
 * community statistics.
 *
 * The status is kept in memory for the signed-in user and saved with the
 * session, so the next launch starts from the last known value; GET /v1/me
 * refreshes it. Servers that predate email confirmation do not send it: the
 * status is then "unknown" and nothing is shown.
 *
 * Development mock data: the mock user counts as confirmed and nothing here
 * touches the network.
 */

export type EmailVerificationStatus = 'verified' | 'unverified' | 'unknown';

export interface EmailVerificationState {
  /** The user this state belongs to; it resets when another user signs in */
  userId: string | null;
  status: EmailVerificationStatus;
  /** Set by sign-up: the app opens the confirmation screen once */
  promptAfterSignup: boolean;
  /** The Home notice was dismissed; shown again after the app restarts */
  noticeDismissed: boolean;
  /** Time (ms since epoch) before which "Send a new code" stays disabled */
  resendAvailableAt: number;
  /**
   * When this app last had a code emailed to this user (sign-up or a request
   * that succeeded), in ms since epoch; 0 if it has not since it started.
   * The confirmation screen only says "We sent a code" after one was sent.
   */
  codeSentAt: number;
}

/** Matches the server: one code per minute per account */
export const RESEND_COOLDOWN_SECONDS = 60;
/** Matches the server: a code is valid this long */
export const CODE_VALID_MINUTES = 15;
export const CODE_LENGTH = 6;

/* -------------------------------------------------------------------------- */
/* Pure helpers                                                                */
/* -------------------------------------------------------------------------- */

export function statusFromUser(
  user: Partial<SessionUser> | null | undefined
): EmailVerificationStatus {
  if (user?.email_verified === true) return 'verified';
  if (user?.email_verified === false) return 'unverified';
  return 'unknown';
}

/** Whole seconds until a new code can be requested (0 = now). */
export function resendWaitSeconds(resendAvailableAt: number, now: number): number {
  return Math.max(0, Math.ceil((resendAvailableAt - now) / 1000));
}

/** "0:45" under two minutes, then "12 min", then "3 h" (rounded up). */
export function formatWait(seconds: number): string {
  if (seconds < 120) {
    const s = Math.max(0, Math.ceil(seconds));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }
  if (seconds < 2 * 3600) return `${Math.ceil(seconds / 60)} min`;
  return `${Math.ceil(seconds / 3600)} h`;
}

/** Digits only, at most 6: tolerates a pasted "123 456" or "123-456". */
export function cleanCodeInput(text: string): string {
  return text.replace(/\D/g, '').slice(0, CODE_LENGTH);
}

export function isCompleteCode(code: string): boolean {
  return new RegExp(`^\\d{${CODE_LENGTH}}$`).test(code);
}

/**
 * Submit on its own when the field becomes a complete code (typed, pasted or
 * filled in by iOS): the number pad has no return key. Only on the change
 * that completes it, so a code that was refused is not sent again until it is
 * edited.
 */
export function shouldAutoSubmitCode(previous: string, next: string): boolean {
  return isCompleteCode(next) && next !== previous;
}

/** The Home notice: only for an unconfirmed email, until dismissed. */
export function shouldShowHomeNotice(state: EmailVerificationState, mock: boolean): boolean {
  return !mock && state.status === 'unverified' && !state.noticeDismissed;
}

/** The note next to the sharing choice: a yes that does not count yet. */
export function sharingWaitsForConfirmation(
  statsOptIn: boolean | null,
  status: EmailVerificationStatus
): boolean {
  return statsOptIn === true && status === 'unverified';
}

export const sharingNeedsConfirmation = (language: Language = getLanguage()): string =>
  t('confirm.sharingNeedsConfirmation', undefined, language);

/** True while a code this app had sent is still valid, so "We sent a code" is true. */
export function hasRecentCode(state: EmailVerificationState, now: number): boolean {
  return state.codeSentAt > 0 && now - state.codeSentAt < CODE_VALID_MINUTES * 60_000;
}

/** Which call failed: asking for a code, or checking one. */
export type VerificationAction = 'request' | 'confirm';

/**
 * Wording for the errors of the confirmation screen, from the error's code
 * (never the server's English message) and the call that failed: a 429 on
 * "send a code" is the per-account limit on new codes, a 429 on "confirm" is
 * the limit on attempts.
 */
export function describeVerificationError(
  error: unknown,
  action: VerificationAction,
  language: Language = getLanguage()
): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'invalid_code':
        return t('confirm.error.invalidCode', undefined, language);
      case 'code_expired':
        return t('confirm.error.expired', undefined, language);
      case 'too_many_attempts':
        return t('confirm.error.tooManyAttempts', undefined, language);
      case 'rate_limited':
        if (error.retryAfter) {
          return t(
            action === 'confirm'
              ? 'confirm.error.tooManyAttemptsWait'
              : 'confirm.error.rateLimitedWait',
            { wait: formatWait(error.retryAfter) },
            language
          );
        }
        break;
    }
  }
  return describeApiError(error, language);
}

/* -------------------------------------------------------------------------- */
/* Store                                                                       */
/* -------------------------------------------------------------------------- */

const initialState = (user: SessionUser | null | undefined): EmailVerificationState => ({
  userId: user?.id ?? null,
  status: statusFromUser(user),
  promptAfterSignup: false,
  noticeDismissed: false,
  resendAvailableAt: 0,
  codeSentAt: 0,
});

let state: EmailVerificationState = initialState(sessionStore.get()?.user);
const listeners = new Set<() => void>();

function update(patch: Partial<EmailVerificationState>) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

// Follow sign-in, sign-out and restore: another user starts from scratch,
// the same user takes the value the server last returned.
sessionStore.subscribe((session) => {
  const userId = session?.user.id ?? null;
  if (userId !== state.userId) {
    state = initialState(session?.user);
    listeners.forEach((listener) => listener());
  } else if (session && typeof session.user.email_verified === 'boolean') {
    const status = statusFromUser(session.user);
    if (status !== state.status) update({ status });
  }
});

const isMock = () => __DEV__ && mockMode.enabled;

/** Save a new status with the session, so the next launch starts from it. */
async function setStatus(status: 'verified' | 'unverified') {
  const userId = state.userId;
  update({ status, ...(status === 'verified' ? { promptAfterSignup: false } : {}) });
  const session = sessionStore.get();
  if (!session || session.user.id !== userId) return;
  if (session.user.email_verified === (status === 'verified')) return;
  await sessionStore.set({
    ...session,
    user: { ...session.user, email_verified: status === 'verified' },
  });
}

export const emailVerification = {
  get(): EmailVerificationState {
    return state;
  },

  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },

  /**
   * Called by sign-up before the session is stored: the server has just
   * emailed a code, so the app opens the confirmation screen and starts the
   * resend cooldown. Servers without email confirmation return no status,
   * and then nothing is shown.
   */
  noteSignedUp(user: SessionUser, now = Date.now()): void {
    const status = statusFromUser(user);
    state = {
      ...initialState(user),
      promptAfterSignup: status === 'unverified',
      resendAvailableAt: status === 'unverified' ? now + RESEND_COOLDOWN_SECONDS * 1000 : 0,
      codeSentAt: status === 'unverified' ? now : 0,
    };
    listeners.forEach((listener) => listener());
  },

  /** The confirmation screen has been shown after sign-up. */
  clearSignupPrompt(): void {
    if (state.promptAfterSignup) update({ promptAfterSignup: false });
  },

  /** Hide the Home notice until the app restarts. */
  dismissNotice(): void {
    update({ noticeDismissed: true });
  },

  /** Ask the server whether the email is confirmed (GET /v1/me). */
  async refresh(): Promise<EmailVerificationStatus> {
    if (isMock() || !sessionStore.get()) return isMock() ? 'verified' : state.status;
    const { user } = await api<{ user: SessionUser }>('/v1/me');
    if (user.id !== state.userId) return state.status;
    const status = statusFromUser(user);
    if (status !== 'unknown') await setStatus(status);
    return status;
  },

  /**
   * Email a new code. A 429 (cooldown or the hourly/daily cap) sets the
   * cooldown to what the server says and is thrown again.
   */
  async requestCode(now = Date.now()): Promise<void> {
    if (isMock()) return;
    try {
      await api('/v1/auth/email-verification/request', {
        method: 'POST',
        // The email is written in the app's language
        body: { locale: getLanguage() },
      });
    } catch (error) {
      if (error instanceof ApiError && error.code === 'rate_limited' && error.retryAfter) {
        update({ resendAvailableAt: now + error.retryAfter * 1000 });
      }
      throw error;
    }
    update({ resendAvailableAt: now + RESEND_COOLDOWN_SECONDS * 1000, codeSentAt: now });
  },

  /** Check the emailed code; on success the email counts as confirmed. */
  async confirm(code: string): Promise<void> {
    if (isMock()) return;
    const { user } = await api<{ user: SessionUser }>('/v1/auth/email-verification/confirm', {
      method: 'POST',
      body: { code },
    });
    if (user?.email_verified !== false) await setStatus('verified');
  },
};

/**
 * React hook: the current state. With development mock data on, the user
 * counts as confirmed.
 */
export function useEmailVerification(): EmailVerificationState {
  const current = useSyncExternalStore(
    emailVerification.subscribe,
    emailVerification.get,
    emailVerification.get
  );
  const mock = useMockMode();
  return mock ? { ...current, status: 'verified', promptAfterSignup: false } : current;
}
