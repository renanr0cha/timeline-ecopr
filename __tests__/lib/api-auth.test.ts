import AsyncStorage from '@react-native-async-storage/async-storage';

import { api, ApiError, sessionStore } from '../../src/lib/api';
import {
  confirmPasswordReset,
  deleteAccount,
  requestPasswordReset,
  signInWithEmail,
  signOut,
  signUpWithEmail,
} from '../../src/lib/auth';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

jest.mock('../../src/lib/env', () => ({
  env: { apiUrl: 'https://api.example.test', privacyPolicyUrl: '' },
  isApiConfigured: true,
}));

const session = { token: 'tok-1', user: { id: 'u1', email: 'a@example.test' } };

const respond = (status: number, body?: unknown) =>
  Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    json: () => (body === undefined ? Promise.reject(new Error('no body')) : Promise.resolve(body)),
  } as Response);

const fetchMock = jest.fn();

beforeEach(async () => {
  fetchMock.mockReset();
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  await sessionStore.clear();
  await AsyncStorage.clear();
});

const lastCall = () => {
  const [url, init] = fetchMock.mock.calls[fetchMock.mock.calls.length - 1];
  return {
    url,
    method: init.method,
    headers: init.headers,
    body: init.body && JSON.parse(init.body),
  };
};

describe('auth requests', () => {
  it('signs up, stores the session and persists it', async () => {
    fetchMock.mockReturnValue(respond(201, session));
    await signUpWithEmail('a@example.test', 'password-1');

    expect(lastCall()).toMatchObject({
      url: 'https://api.example.test/v1/auth/signup',
      method: 'POST',
      body: { email: 'a@example.test', password: 'password-1' },
    });
    expect(lastCall().headers.Authorization).toBeUndefined();
    expect(sessionStore.get()).toEqual(session);

    // A fresh start restores it from storage
    sessionStore.setTransient(null as never);
    await expect(sessionStore.restore()).resolves.toEqual(session);
  });

  it('signs in and sends the token on later requests', async () => {
    fetchMock.mockReturnValueOnce(respond(200, session));
    await signInWithEmail('a@example.test', 'password-1');
    expect(lastCall().url).toBe('https://api.example.test/v1/auth/signin');

    fetchMock.mockReturnValueOnce(respond(200, { entries: [] }));
    await api('/v1/timeline');
    expect(lastCall().headers.Authorization).toBe('Bearer tok-1');
  });

  it('surfaces the server error code on bad credentials and keeps no session', async () => {
    fetchMock.mockReturnValue(
      respond(401, { error: { code: 'invalid_credentials', message: 'nope' } })
    );
    await expect(signInWithEmail('a@example.test', 'wrong')).rejects.toMatchObject({
      code: 'invalid_credentials',
      status: 401,
    });
    expect(sessionStore.get()).toBeNull();
  });

  it('requests a reset code, then confirms it and signs in', async () => {
    fetchMock.mockReturnValueOnce(respond(204));
    await requestPasswordReset('a@example.test');
    expect(lastCall()).toMatchObject({
      url: 'https://api.example.test/v1/auth/password-reset/request',
      body: { email: 'a@example.test' },
    });

    fetchMock.mockReturnValueOnce(respond(200, session));
    await confirmPasswordReset('a@example.test', '123456', 'new-password-1');
    expect(lastCall()).toMatchObject({
      url: 'https://api.example.test/v1/auth/password-reset/confirm',
      body: { email: 'a@example.test', code: '123456', password: 'new-password-1' },
    });
    expect(sessionStore.get()).toEqual(session);
  });

  it('clears the session on sign-out even when the server is unreachable', async () => {
    await sessionStore.set(session);
    fetchMock.mockRejectedValue(new TypeError('Network request failed'));
    await signOut();
    expect(sessionStore.get()).toBeNull();
    expect(await AsyncStorage.getItem('auth.token')).toBeNull();
  });

  it('deletes the account and clears the session', async () => {
    await sessionStore.set(session);
    fetchMock.mockReturnValue(respond(204));
    await deleteAccount();
    expect(lastCall()).toMatchObject({ url: 'https://api.example.test/v1/me', method: 'DELETE' });
    expect(sessionStore.get()).toBeNull();
  });

  it('keeps the session when account deletion fails', async () => {
    await sessionStore.set(session);
    fetchMock.mockReturnValue(respond(500, { error: { code: 'internal_error', message: 'x' } }));
    await expect(deleteAccount()).rejects.toBeInstanceOf(ApiError);
    expect(sessionStore.get()).toEqual(session);
  });
});

describe('api()', () => {
  it('signs the user out when the server rejects their token', async () => {
    await sessionStore.set(session);
    const seen: unknown[] = [];
    const unsubscribe = sessionStore.subscribe((s) => seen.push(s));

    fetchMock.mockReturnValue(
      respond(401, { error: { code: 'unauthorized', message: 'expired' } })
    );
    await expect(api('/v1/timeline')).rejects.toMatchObject({ code: 'unauthorized' });

    expect(sessionStore.get()).toBeNull();
    expect(seen).toEqual([null]);
    unsubscribe();
  });

  it('reports network failures as network_error', async () => {
    fetchMock.mockRejectedValue(new TypeError('Network request failed'));
    await expect(api('/v1/timeline')).rejects.toMatchObject({ code: 'network_error', status: 0 });
  });

  it('builds query strings, skipping empty values', async () => {
    fetchMock.mockReturnValue(respond(200, { stats: [] }));
    await api('/v1/stats/community', { query: { transition: 'aor-p2', program: undefined } });
    expect(lastCall().url).toBe('https://api.example.test/v1/stats/community?transition=aor-p2');
  });

  it('handles a non-JSON error body', async () => {
    fetchMock.mockReturnValue(respond(502));
    await expect(api('/v1/timeline')).rejects.toMatchObject({
      code: 'internal_error',
      status: 502,
    });
  });
});

describe('audit regressions', () => {
  it('a late 401 from an old session does not sign out a newer session', async () => {
    await sessionStore.set(session);

    let finishOld: (r: Response) => void = () => {};
    fetchMock.mockReturnValueOnce(new Promise<Response>((resolve) => (finishOld = resolve)));
    const oldRequest = api('/v1/timeline');

    const newer = { token: 'tok-2', user: { id: 'u2', email: 'b@example.test' } };
    await sessionStore.set(newer);

    finishOld(await respond(401, { error: { code: 'unauthorized', message: 'expired' } }));
    await expect(oldRequest).rejects.toMatchObject({ code: 'unauthorized' });
    expect(sessionStore.get()).toEqual(newer);
  });
});
