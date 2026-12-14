import {
  downloadedUpdateId,
  formatAppVersion,
  nativeBuildNumber,
  withUpdateId,
} from '../../src/utils/app-version';

jest.mock('expo-constants', () => ({ __esModule: true, default: {} }));
jest.mock('expo-updates', () => ({ isEnabled: false, isEmbeddedLaunch: true, updateId: null }));

describe('formatAppVersion', () => {
  it('shows the native build number next to the version when there is one', () => {
    expect(formatAppVersion('1.0.0', '12')).toBe('Version 1.0.0 (12)');
    expect(formatAppVersion('1.0.0', 7)).toBe('Version 1.0.0 (7)');
  });

  it('shows the version only when the build reports no build number', () => {
    expect(formatAppVersion('1.0.0', null)).toBe('Version 1.0.0');
    expect(formatAppVersion('1.0.0', undefined)).toBe('Version 1.0.0');
    expect(formatAppVersion('1.0.0', ' ')).toBe('Version 1.0.0');
  });

  it('shows nothing without a version', () => {
    expect(formatAppVersion(undefined, '12')).toBeNull();
    expect(formatAppVersion('', null)).toBeNull();
  });
});

describe('nativeBuildNumber', () => {
  it("uses iOS's CFBundleVersion", () => {
    expect(nativeBuildNumber({ ios: { buildNumber: '12' } })).toBe('12');
    expect(nativeBuildNumber({ ios: { buildNumber: null } })).toBeNull(); // Expo Go
  });

  it("never uses Android's deprecated app.json versionCode (remote version source)", () => {
    const android = { android: { versionCode: 1 } };
    expect(nativeBuildNumber(android)).toBeNull();
    expect(formatAppVersion('1.0.0', nativeBuildNumber(android))).toBe('Version 1.0.0');
    expect(nativeBuildNumber(null)).toBeNull();
  });
});

describe('downloadedUpdateId', () => {
  const UPDATE_ID = '0F3C1A2B-4D5E-4F60-8A71-92B3C4D5E6F7';

  it('gives the first 8 characters of a downloaded update', () => {
    expect(
      downloadedUpdateId({ isEnabled: true, isEmbeddedLaunch: false, updateId: UPDATE_ID })
    ).toBe('0f3c1a2b');
  });

  it('gives nothing when the bundle embedded in the binary is running', () => {
    expect(
      downloadedUpdateId({ isEnabled: true, isEmbeddedLaunch: true, updateId: UPDATE_ID })
    ).toBeNull();
  });

  it('gives nothing when expo-updates is off (development builds) or reports no ID', () => {
    expect(
      downloadedUpdateId({ isEnabled: false, isEmbeddedLaunch: false, updateId: UPDATE_ID })
    ).toBeNull();
    expect(
      downloadedUpdateId({ isEnabled: true, isEmbeddedLaunch: false, updateId: null })
    ).toBeNull();
    expect(
      downloadedUpdateId({ isEnabled: true, isEmbeddedLaunch: false, updateId: ' ' })
    ).toBeNull();
    expect(downloadedUpdateId({ isEnabled: true, updateId: UPDATE_ID })).toBeNull();
    expect(downloadedUpdateId(null)).toBeNull();
  });
});

describe('withUpdateId', () => {
  it('appends the update ID to the version line, in both languages', () => {
    expect(withUpdateId('Version 1.0.0 (12)', '0f3c1a2b', 'en')).toBe(
      'Version 1.0.0 (12) · update 0f3c1a2b'
    );
    expect(withUpdateId('Version 1.0.0 (12)', '0f3c1a2b', 'fr')).toBe(
      'Version 1.0.0 (12) · mise à jour 0f3c1a2b'
    );
  });

  it('leaves the line alone without a downloaded update', () => {
    expect(withUpdateId('Version 1.0.0', null, 'en')).toBe('Version 1.0.0');
    expect(withUpdateId(null, '0f3c1a2b', 'en')).toBeNull();
  });
});
