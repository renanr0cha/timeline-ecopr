import { formatAppVersion, nativeBuildNumber } from '../../src/utils/app-version';

jest.mock('expo-constants', () => ({ __esModule: true, default: {} }));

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
