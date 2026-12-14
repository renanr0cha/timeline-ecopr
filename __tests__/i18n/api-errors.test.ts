import { ApiError } from '../../src/lib/api';
import { describeApiError } from '../../src/lib/api-errors';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
}));

const error = (code: string) => new ApiError(code, 'English developer text from the server', 400);

describe('describeApiError', () => {
  it.each([
    ['network_error', 'Impossible de joindre le serveur. Vérifiez votre connexion et réessayez.'],
    ['rate_limited', 'Trop de tentatives. Veuillez réessayer plus tard.'],
    ['unauthorized', 'Votre session a pris fin. Veuillez vous reconnecter.'],
    ['invalid_credentials', 'Adresse courriel ou mot de passe incorrect.'],
    [
      'email_taken',
      'Un compte existe déjà avec cette adresse courriel. Essayez de vous connecter.',
    ],
    ['some_new_code', 'Une erreur s’est produite. Veuillez réessayer.'],
  ])('%s in French', (code, expected) => {
    expect(describeApiError(error(code), 'fr')).toBe(expected);
  });

  it('never shows the server message, in either language', () => {
    for (const language of ['en', 'fr'] as const) {
      for (const code of ['network_error', 'validation_error', 'not_found', 'unknown']) {
        expect(describeApiError(error(code), language)).not.toMatch(/developer text/);
      }
      expect(describeApiError(new Error('boom'), language)).not.toMatch(/boom/);
    }
    expect(describeApiError(error('invalid_credentials'), 'en')).toBe(
      'Incorrect email or password.'
    );
  });
});
