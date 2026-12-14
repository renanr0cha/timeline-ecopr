import AsyncStorage from '@react-native-async-storage/async-storage';

import { mockMode } from '../../src/dev/dev-tools';
import { ApiError, sessionStore } from '../../src/lib/api';
import { signInWithEmail, signUpWithEmail } from '../../src/lib/auth';
import {
  cleanCodeInput,
  describeVerificationError,
  emailVerification,
  EmailVerificationState,
  formatWait,
  hasRecentCode,
  isCompleteCode,
  resendWaitSeconds,
  sharingWaitsForConfirmation,
  shouldAutoSubmitCode,
  shouldShowHomeNotice,
  statusFromUser,
} from '../../src/lib/email-verification';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

const mockSecureData = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY',
  getItemAsync: jest.fn(async (key: string) => mockSecureData.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => {
    mockSecureData.set(key, value);
  }),
  deleteItemAsync: jest.fn(async (key: string) => {
    mockSecureData.delete(key);
  }),
}));

jest.mock('../../src/lib/env', () => ({
  env: { apiUrl: 'https://api.example.test', privacyPolicyUrl: '' },
  isApiConfigured: true,
}));

const unverified = { id: 'u1', email: 'a@example.test', email_verified: false };
const signupSession = { token: 'tok-1', user: unverified };

const respond = (status: number, body?: unknown, headers: Record<string, string> = {}) =>
  Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name: string) => headers[name] ?? null },
    json: () => (body === undefined ? Promise.reject(new Error('no body')) : Promise.resolve(body)),
  } as unknown as Response);

const fetchMock = jest.fn();
const calls = () =>
  fetchMock.mock.calls.map(([url, init]) => ({
    url: (url as string).replace('https://api.example.test', ''),
    method: init.method,
    auth: init.headers.Authorization,
    body: init.body && JSON.parse(init.body),
  }));

beforeEach(async () => {
  fetchMock.mockReset();
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  await sessionStore.clear();
  await AsyncStorage.clear();
  mockSecureData.clear();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  mockMode.set(false);
  jest.restoreAllMocks();
});

const state = (patch: Partial<EmailVerificationState> = {}): EmailVerificationState => ({
  userId: 'u1',
  status: 'unverified',
  promptAfterSignup: false,
  noticeDismissed: false,
  resendAvailableAt: 0,
  codeSentAt: 0,
  ...patch,
});

describe('pure helpers', () => {
  it('reads the status from the user, unknown when the server does not send it', () => {
    expect(statusFromUser({ email_verified: true })).toBe('verified');
    expect(statusFromUser({ email_verified: false })).toBe('unverified');
    expect(statusFromUser({ id: 'u1', email: 'a@example.test' })).toBe('unknown');
    expect(statusFromUser(null)).toBe('unknown');
  });

  it('counts down the resend cooldown in whole seconds', () => {
    expect(resendWaitSeconds(0, 1_000)).toBe(0);
    expect(resendWaitSeconds(61_000, 1_000)).toBe(60);
    expect(resendWaitSeconds(61_000, 60_500)).toBe(1);
    expect(resendWaitSeconds(61_000, 61_000)).toBe(0);
  });

  it('formats waits', () => {
    expect(formatWait(45)).toBe('0:45');
    expect(formatWait(60)).toBe('1:00');
    expect(formatWait(119)).toBe('1:59');
    expect(formatWait(600)).toBe('10 min');
    expect(formatWait(3599)).toBe('60 min');
    expect(formatWait(22 * 3600 - 10)).toBe('22 h');
  });

  it('cleans pasted codes and checks their length', () => {
    expect(cleanCodeInput(' 123 456 ')).toBe('123456');
    expect(cleanCodeInput('123-4567')).toBe('123456');
    expect(isCompleteCode('012345')).toBe(true);
    expect(isCompleteCode('12345')).toBe(false);
    expect(isCompleteCode('12345a')).toBe(false);
  });

  it('submits on its own only on the change that completes the code', () => {
    expect(shouldAutoSubmitCode('12345', '123456')).toBe(true);
    // Pasted or filled in by iOS in one go
    expect(shouldAutoSubmitCode('', '123456')).toBe(true);
    expect(shouldAutoSubmitCode('1234', '12345')).toBe(false);
    // Unchanged after a refused code (e.g. a re-render): not sent again
    expect(shouldAutoSubmitCode('123456', '123456')).toBe(false);
    // Edited to another complete code: sent
    expect(shouldAutoSubmitCode('123456', '123457')).toBe(true);
  });

  it('shows the Home notice only for an unconfirmed email, until dismissed, never with mock data', () => {
    expect(shouldShowHomeNotice(state(), false)).toBe(true);
    expect(shouldShowHomeNotice(state({ noticeDismissed: true }), false)).toBe(false);
    expect(shouldShowHomeNotice(state({ status: 'verified' }), false)).toBe(false);
    expect(shouldShowHomeNotice(state({ status: 'unknown' }), false)).toBe(false);
    expect(shouldShowHomeNotice(state(), true)).toBe(false);
  });

  it('notes the sharing choice only for a yes with an unconfirmed email', () => {
    expect(sharingWaitsForConfirmation(true, 'unverified')).toBe(true);
    expect(sharingWaitsForConfirmation(false, 'unverified')).toBe(false);
    expect(sharingWaitsForConfirmation(null, 'unverified')).toBe(false);
    expect(sharingWaitsForConfirmation(true, 'verified')).toBe(false);
    expect(sharingWaitsForConfirmation(true, 'unknown')).toBe(false);
  });

  it('only says a code was sent when this app sent one in the last 15 minutes', () => {
    // An account from before email confirmation was never sent a code
    expect(hasRecentCode(state(), 5_000_000)).toBe(false);
    expect(hasRecentCode(state({ codeSentAt: 1_000_000 }), 1_000_000 + 14 * 60_000)).toBe(true);
    expect(hasRecentCode(state({ codeSentAt: 1_000_000 }), 1_000_000 + 15 * 60_000)).toBe(false);
  });

  it('describes each server error', () => {
    const err = (code: string, retryAfter?: number) =>
      new ApiError(code, 'server text', 400, retryAfter);
    expect(describeVerificationError(err('invalid_code'), 'confirm')).toMatch(/not correct/);
    expect(describeVerificationError(err('code_expired'), 'confirm')).toMatch(/expired/);
    expect(describeVerificationError(err('too_many_attempts'), 'confirm')).toMatch(
      /Too many incorrect codes/
    );
    expect(describeVerificationError(err('rate_limited', 45), 'request')).toBe(
      'You have asked for several codes. You can ask for another in 0:45.'
    );
    expect(describeVerificationError(err('rate_limited'), 'request')).toMatch(/try again later/);
    // Other codes get the app's own wording; the server's English text is never shown
    expect(describeVerificationError(err('network_error'), 'request')).toMatch(
      /Could not reach the server/
    );
    expect(describeVerificationError(err('some_new_code'), 'confirm')).toMatch(
      /Something went wrong/
    );
    expect(describeVerificationError(new Error('x'), 'confirm')).toMatch(/Something went wrong/);
  });

  it('a 429 on confirm is about attempts, not about asking for codes', () => {
    const limited = (retryAfter?: number) =>
      new ApiError('rate_limited', 'server text', 429, retryAfter);
    expect(describeVerificationError(limited(45), 'confirm')).toBe(
      'Too many attempts. Try again in 0:45.'
    );
    expect(describeVerificationError(limited(45), 'confirm', 'fr')).toBe(
      'Trop de tentatives. Réessayez dans 0:45.'
    );
    expect(describeVerificationError(limited(600), 'confirm')).toBe(
      'Too many attempts. Try again in 10 min.'
    );
    for (const language of ['en', 'fr'] as const) {
      expect(describeVerificationError(limited(45), 'confirm', language)).not.toBe(
        describeVerificationError(limited(45), 'request', language)
      );
    }
    expect(describeVerificationError(limited(45), 'confirm')).not.toMatch(/several codes/);
    expect(describeVerificationError(limited(), 'confirm')).toMatch(/try again later/);
  });

  it('describes each server error in French', () => {
    const err = (code: string, retryAfter?: number) =>
      new ApiError(code, 'server text', 400, retryAfter);
    expect(describeVerificationError(err('invalid_code'), 'confirm', 'fr')).toBe(
      'Ce code n’est pas le bon. Vérifiez le courriel et réessayez.'
    );
    expect(describeVerificationError(err('code_expired'), 'confirm', 'fr')).toMatch(/a expiré/);
    expect(describeVerificationError(err('rate_limited', 45), 'request', 'fr')).toBe(
      'Vous avez demandé plusieurs codes. Vous pourrez en demander un autre dans 0:45.'
    );
    expect(describeVerificationError(err('network_error'), 'request', 'fr')).toMatch(
      /Impossible de joindre/
    );
    expect(describeVerificationError(new Error('x'), 'confirm', 'fr')).toMatch(
      /Une erreur s’est produite/
    );
  });
});

describe('after sign-up and sign-in', () => {
  it('sign-up with an unconfirmed email asks for the code and starts the cooldown', async () => {
    fetchMock.mockReturnValue(respond(201, signupSession));
    const before = Date.now();
    await signUpWithEmail('a@example.test', 'password-1');
    const s = emailVerification.get();
    expect(s).toMatchObject({ userId: 'u1', status: 'unverified', promptAfterSignup: true });
    expect(s.resendAvailableAt).toBeGreaterThanOrEqual(before + 60_000);
    expect(s.resendAvailableAt).toBeLessThanOrEqual(Date.now() + 60_000);
    // A code was emailed: the screen may say so
    expect(hasRecentCode(s, Date.now())).toBe(true);

    emailVerification.clearSignupPrompt();
    expect(emailVerification.get().promptAfterSignup).toBe(false);
  });

  it('signing in sends no code: the screen opened from Settings does not say one was sent', async () => {
    fetchMock.mockReturnValueOnce(respond(200, signupSession));
    await signInWithEmail('a@example.test', 'password-1');
    expect(emailVerification.get()).toMatchObject({ status: 'unverified', codeSentAt: 0 });
    expect(hasRecentCode(emailVerification.get(), Date.now())).toBe(false);
  });

  it('a server without email confirmation shows nothing', async () => {
    fetchMock.mockReturnValue(
      respond(201, { token: 'tok-1', user: { id: 'u1', email: 'a@example.test' } })
    );
    await signUpWithEmail('a@example.test', 'password-1');
    expect(emailVerification.get()).toMatchObject({ status: 'unknown', promptAfterSignup: false });
  });

  it('sign-in takes the status from the server; another user starts afresh', async () => {
    fetchMock.mockReturnValueOnce(respond(200, signupSession));
    await signInWithEmail('a@example.test', 'password-1');
    emailVerification.dismissNotice();
    expect(emailVerification.get()).toMatchObject({ status: 'unverified', noticeDismissed: true });

    fetchMock.mockReturnValueOnce(
      respond(200, {
        token: 'tok-2',
        user: { id: 'u2', email: 'b@example.test', email_verified: true },
      })
    );
    await signInWithEmail('b@example.test', 'password-1');
    expect(emailVerification.get()).toMatchObject({
      userId: 'u2',
      status: 'verified',
      noticeDismissed: false,
    });

    await sessionStore.clear();
    expect(emailVerification.get()).toMatchObject({ userId: null, status: 'unknown' });
  });
});

describe('actions', () => {
  beforeEach(async () => {
    await sessionStore.set(signupSession);
  });

  it('confirms the code, then remembers it with the saved session', async () => {
    fetchMock.mockReturnValueOnce(respond(200, { user: { ...unverified, email_verified: true } }));
    await emailVerification.confirm('123456');
    expect(calls()).toEqual([
      {
        url: '/v1/auth/email-verification/confirm',
        method: 'POST',
        auth: 'Bearer tok-1',
        body: { code: '123456' },
      },
    ]);
    expect(emailVerification.get().status).toBe('verified');
    expect(JSON.parse(mockSecureData.get('auth.session')!).user.email_verified).toBe(true);
  });

  it('a wrong code leaves the status unchanged and surfaces the code', async () => {
    fetchMock.mockReturnValueOnce(respond(400, { error: { code: 'invalid_code', message: 'x' } }));
    await expect(emailVerification.confirm('000000')).rejects.toMatchObject({
      code: 'invalid_code',
    });
    expect(emailVerification.get().status).toBe('unverified');
  });

  it('requests a new code and starts the cooldown; a 429 uses the server wait', async () => {
    fetchMock.mockReturnValueOnce(respond(204));
    await emailVerification.requestCode(1_000_000);
    expect(calls()[0]).toMatchObject({
      url: '/v1/auth/email-verification/request',
      method: 'POST',
      // The server writes the email in the app's language
      body: { locale: 'en' },
    });
    expect(emailVerification.get().resendAvailableAt).toBe(1_060_000);
    expect(emailVerification.get().codeSentAt).toBe(1_000_000);

    fetchMock.mockReturnValueOnce(
      respond(429, { error: { code: 'rate_limited', message: 'x' } }, { 'Retry-After': '3500' })
    );
    await expect(emailVerification.requestCode(2_000_000)).rejects.toMatchObject({
      code: 'rate_limited',
      retryAfter: 3500,
    });
    expect(emailVerification.get().resendAvailableAt).toBe(2_000_000 + 3_500_000);
    // Nothing was sent by that request
    expect(emailVerification.get().codeSentAt).toBe(1_000_000);
  });

  it('a refused first request (429) does not count as a code sent', async () => {
    fetchMock.mockReturnValueOnce(
      respond(429, { error: { code: 'rate_limited', message: 'x' } }, { 'Retry-After': '40' })
    );
    await expect(emailVerification.requestCode(1_000_000)).rejects.toMatchObject({
      code: 'rate_limited',
    });
    expect(emailVerification.get()).toMatchObject({ codeSentAt: 0, resendAvailableAt: 1_040_000 });
    expect(hasRecentCode(emailVerification.get(), 1_000_000)).toBe(false);
  });

  it('a failed request (offline) does not count as a code sent either', async () => {
    fetchMock.mockReturnValueOnce(Promise.reject(new TypeError('Network request failed')));
    await expect(emailVerification.requestCode(1_000_000)).rejects.toBeDefined();
    expect(emailVerification.get().codeSentAt).toBe(0);
  });

  it('refreshes from GET /v1/me; an old server leaves the status as it was', async () => {
    fetchMock.mockReturnValueOnce(respond(200, { user: { ...unverified, email_verified: true } }));
    await expect(emailVerification.refresh()).resolves.toBe('verified');
    expect(calls()[0]).toMatchObject({ url: '/v1/me', method: 'GET' });
    expect(emailVerification.get().status).toBe('verified');

    fetchMock.mockReturnValueOnce(respond(200, { user: { id: 'u1', email: 'a@example.test' } }));
    await expect(emailVerification.refresh()).resolves.toBe('unknown');
    expect(emailVerification.get().status).toBe('verified');
  });

  it('with mock data on: no network, counted as confirmed', async () => {
    mockMode.set(true);
    await expect(emailVerification.refresh()).resolves.toBe('verified');
    await emailVerification.requestCode();
    await emailVerification.confirm('123456');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
