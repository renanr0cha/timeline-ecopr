import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

import { api, ApiError, sessionStore } from '../../src/lib/api';
import {
  accountDeletedNotice,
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

// In-memory stand-in for the Keychain / Keystore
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
const secureStore = jest.mocked(SecureStore);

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
  mockSecureData.clear();
  jest.clearAllMocks();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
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
      body: { email: 'a@example.test', password: 'password-1', locale: 'en' },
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
      body: { email: 'a@example.test', locale: 'en' },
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
    expect(mockSecureData.size).toBe(0);
    expect(await AsyncStorage.getItem('auth.token')).toBeNull();
  });

  it('deletes the account and clears the session', async () => {
    await sessionStore.set(session);
    fetchMock.mockReturnValue(respond(204));
    // The login screen opens as the session clears: the notice is already set
    let pendingWhenCleared: boolean | null = null;
    const unsubscribe = sessionStore.subscribe((s) => {
      if (!s) pendingWhenCleared = accountDeletedNotice.pending();
    });
    await deleteAccount();
    unsubscribe();
    expect(lastCall()).toMatchObject({ url: 'https://api.example.test/v1/me', method: 'DELETE' });
    expect(sessionStore.get()).toBeNull();
    expect(pendingWhenCleared).toBe(true);
    // Shown once
    accountDeletedNotice.clear();
    expect(accountDeletedNotice.pending()).toBe(false);
  });

  it('keeps the session when account deletion fails, and says nothing was deleted', async () => {
    await sessionStore.set(session);
    fetchMock.mockReturnValue(respond(500, { error: { code: 'internal_error', message: 'x' } }));
    await expect(deleteAccount()).rejects.toBeInstanceOf(ApiError);
    expect(sessionStore.get()).toEqual(session);
    expect(accountDeletedNotice.pending()).toBe(false);
  });

  it('a plain sign-out shows no deletion notice', async () => {
    await sessionStore.set(session);
    fetchMock.mockReturnValue(respond(204));
    await signOut();
    expect(accountDeletedNotice.pending()).toBe(false);
  });
});

describe('session storage', () => {
  const legacyKeys = ['auth.token', 'auth.user'];
  const saveLegacy = () =>
    AsyncStorage.multiSet([
      ['auth.token', session.token],
      ['auth.user', JSON.stringify(session.user)],
    ]);
  const fresh = () => sessionStore.setTransient(null as never);
  // Most tests start from an app that has run before on this install
  beforeEach(async () => {
    await AsyncStorage.setItem('app.hasLaunched', '1');
  });

  it('saves the session in secure storage only, readable after first unlock', async () => {
    await sessionStore.set(session);

    expect(secureStore.setItemAsync).toHaveBeenCalledWith('auth.session', JSON.stringify(session), {
      keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
    });
    expect(await AsyncStorage.getAllKeys()).toEqual(['app.hasLaunched']);
  });

  it('restores the session from secure storage', async () => {
    mockSecureData.set('auth.session', JSON.stringify(session));
    const seen: unknown[] = [];
    const unsubscribe = sessionStore.subscribe((s) => seen.push(s));

    await expect(sessionStore.restore()).resolves.toEqual(session);
    expect(sessionStore.get()).toEqual(session);
    expect(seen).toEqual([session]);
    unsubscribe();
  });

  it('moves a session saved by an older version into secure storage', async () => {
    await saveLegacy();

    await expect(sessionStore.restore()).resolves.toEqual(session);
    expect(JSON.parse(mockSecureData.get('auth.session')!)).toEqual(session);
    expect(await AsyncStorage.multiGet(legacyKeys)).toEqual([
      ['auth.token', null],
      ['auth.user', null],
    ]);

    // The next start reads the secure copy
    fresh();
    await expect(sessionStore.restore()).resolves.toEqual(session);
  });

  it('prefers the secure copy over a legacy one', async () => {
    const newer = { token: 'tok-2', user: { id: 'u2', email: 'b@example.test' } };
    mockSecureData.set('auth.session', JSON.stringify(newer));
    await saveLegacy();

    await expect(sessionStore.restore()).resolves.toEqual(newer);
  });

  it('keeps the legacy copy and the session when the migration cannot write', async () => {
    await saveLegacy();
    secureStore.setItemAsync.mockRejectedValueOnce(new Error('keystore unavailable'));

    await expect(sessionStore.restore()).resolves.toEqual(session);
    expect(mockSecureData.size).toBe(0);
    expect(await AsyncStorage.getItem('auth.token')).toBe(session.token);
  });

  it('discards an unreadable legacy session', async () => {
    await AsyncStorage.multiSet([
      ['auth.token', 'tok-1'],
      ['auth.user', '{not json'],
    ]);

    await expect(sessionStore.restore()).resolves.toBeNull();
    expect(await AsyncStorage.getAllKeys()).toEqual(['app.hasLaunched']);
    expect(mockSecureData.size).toBe(0);
  });

  it('clear removes both the secure and the legacy copy', async () => {
    await sessionStore.set(session);
    await saveLegacy();

    await sessionStore.clear();

    expect(mockSecureData.size).toBe(0);
    expect(await AsyncStorage.getAllKeys()).toEqual(['app.hasLaunched']);
    fresh();
    await expect(sessionStore.restore()).resolves.toBeNull();
  });

  it('signs out without throwing when the secure copy cannot be deleted', async () => {
    await sessionStore.set(session);
    secureStore.deleteItemAsync.mockRejectedValueOnce(new Error('keystore unavailable'));

    await expect(sessionStore.clear()).resolves.toBeUndefined();
    expect(sessionStore.get()).toBeNull();
  });

  it('leaves the user signed out when secure storage cannot be read', async () => {
    mockSecureData.set('auth.session', JSON.stringify(session));
    secureStore.getItemAsync.mockRejectedValueOnce(new Error('keystore unavailable'));
    const seen: unknown[] = [];
    const unsubscribe = sessionStore.subscribe((s) => seen.push(s));

    await expect(sessionStore.restore()).resolves.toBeNull();
    expect(sessionStore.get()).toBeNull();
    expect(seen).toEqual([null]);
    unsubscribe();
  });

  it('leaves the user signed out when the saved session is corrupt', async () => {
    mockSecureData.set('auth.session', '{"token":');
    await expect(sessionStore.restore()).resolves.toBeNull();

    mockSecureData.set('auth.session', JSON.stringify({ token: 'tok-1' }));
    await expect(sessionStore.restore()).resolves.toBeNull();
  });

  it('keeps the session in memory when it cannot be saved, without keeping an older one', async () => {
    const older = { token: 'tok-0', user: { id: 'u0', email: 'z@example.test' } };
    mockSecureData.set('auth.session', JSON.stringify(older));
    secureStore.setItemAsync.mockRejectedValueOnce(new Error('keystore unavailable'));
    const seen: unknown[] = [];
    const unsubscribe = sessionStore.subscribe((s) => seen.push(s));

    await expect(sessionStore.set(session)).resolves.toBeUndefined();
    expect(sessionStore.get()).toEqual(session);
    expect(seen).toEqual([session]);
    // The next start asks to sign in again rather than restoring the older account
    expect(mockSecureData.size).toBe(0);
    unsubscribe();
  });

  it('a sign-out right after a sign-in is not undone by the slower write', async () => {
    let finishWrite: () => void = () => {};
    secureStore.setItemAsync.mockImplementationOnce(
      (key, value) =>
        new Promise<void>((resolve) => {
          finishWrite = () => {
            mockSecureData.set(key, value);
            resolve();
          };
        })
    );

    const signingIn = sessionStore.set(session);
    const signingOut = sessionStore.clear();
    // Let both operations reach storage before the write completes
    await Promise.resolve();
    finishWrite();
    await Promise.all([signingIn, signingOut]);

    expect(mockSecureData.size).toBe(0);
  });

  describe('first launch of an install', () => {
    beforeEach(async () => {
      await AsyncStorage.removeItem('app.hasLaunched');
    });

    it('a reinstall does not restore the Keychain session of the previous install', async () => {
      // The iOS Keychain keeps items after the app is deleted; AsyncStorage does not
      mockSecureData.set('auth.session', JSON.stringify(session));

      await expect(sessionStore.restore()).resolves.toBeNull();
      expect(mockSecureData.size).toBe(0);
      expect(await AsyncStorage.getItem('app.hasLaunched')).toBe('1');

      // Later launches keep a session signed in on this install
      await sessionStore.set(session);
      fresh();
      await expect(sessionStore.restore()).resolves.toEqual(session);
    });

    it('an upgrade from a version with the legacy keys keeps the session', async () => {
      await saveLegacy();

      await expect(sessionStore.restore()).resolves.toEqual(session);
      expect(JSON.parse(mockSecureData.get('auth.session')!)).toEqual(session);
      expect(await AsyncStorage.getItem('app.hasLaunched')).toBe('1');
    });

    it('an upgrade keeps a secure session that sits next to legacy keys', async () => {
      const newer = { token: 'tok-2', user: { id: 'u2', email: 'b@example.test' } };
      mockSecureData.set('auth.session', JSON.stringify(newer));
      await saveLegacy();

      await expect(sessionStore.restore()).resolves.toEqual(newer);
    });

    it('starts signed out and retries next launch when the old session cannot be deleted', async () => {
      mockSecureData.set('auth.session', JSON.stringify(session));
      secureStore.deleteItemAsync.mockRejectedValueOnce(new Error('keychain unavailable'));

      await expect(sessionStore.restore()).resolves.toBeNull();
      expect(await AsyncStorage.getItem('app.hasLaunched')).toBeNull();

      fresh();
      await expect(sessionStore.restore()).resolves.toBeNull();
      expect(mockSecureData.size).toBe(0);
    });

    it('keeps the Keychain session when AsyncStorage cannot be read', async () => {
      mockSecureData.set('auth.session', JSON.stringify(session));
      jest.spyOn(AsyncStorage, 'getItem').mockRejectedValueOnce(new Error('storage unavailable'));

      await expect(sessionStore.restore()).resolves.toEqual(session);
      expect(secureStore.deleteItemAsync).not.toHaveBeenCalled();
      expect(mockSecureData.has('auth.session')).toBe(true);
    });

    it('keeps the Keychain session when reading the legacy keys fails', async () => {
      mockSecureData.set('auth.session', JSON.stringify(session));
      jest.spyOn(AsyncStorage, 'multiGet').mockRejectedValueOnce(new Error('storage unavailable'));

      await expect(sessionStore.restore()).resolves.toEqual(session);
      expect(secureStore.deleteItemAsync).not.toHaveBeenCalled();
    });

    it('keeps the Keychain session when the launch flag cannot be written', async () => {
      mockSecureData.set('auth.session', JSON.stringify(session));
      jest.spyOn(AsyncStorage, 'setItem').mockRejectedValueOnce(new Error('disk full'));

      await expect(sessionStore.restore()).resolves.toEqual(session);
      expect(secureStore.deleteItemAsync).not.toHaveBeenCalled();
      expect(mockSecureData.has('auth.session')).toBe(true);
    });
  });

  it('a sign-in during restore() is not overwritten by what restore() read', async () => {
    let finishRead: () => void = () => {};
    secureStore.getItemAsync.mockImplementationOnce(
      () =>
        new Promise<string | null>((resolve) => {
          finishRead = () => resolve(null);
        })
    );

    const restoring = sessionStore.restore();
    const signingIn = sessionStore.set(session);
    // Let the read reach storage, then finish it with "nothing saved"
    for (let i = 0; i < 5; i++) await Promise.resolve();
    finishRead();
    await Promise.all([restoring, signingIn]);

    expect(sessionStore.get()).toEqual(session);
    expect(JSON.parse(mockSecureData.get('auth.session')!)).toEqual(session);
  });

  it('a sign-out during restore() is not undone by the session restore() read', async () => {
    mockSecureData.set('auth.session', JSON.stringify(session));

    const restoring = sessionStore.restore();
    const signingOut = sessionStore.clear();
    await Promise.all([restoring, signingOut]);

    expect(sessionStore.get()).toBeNull();
    expect(mockSecureData.size).toBe(0);
  });

  it('a mock (transient) session is never written', async () => {
    sessionStore.setTransient(session);

    expect(sessionStore.get()).toEqual(session);
    expect(secureStore.setItemAsync).not.toHaveBeenCalled();
    expect(await AsyncStorage.getAllKeys()).toEqual(['app.hasLaunched']);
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
