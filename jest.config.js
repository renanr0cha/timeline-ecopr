const expoPreset = require('jest-expo/jest-preset');

module.exports = {
  preset: 'jest-expo',
  testPathIgnorePatterns: ['/node_modules/', '/android/', '/ios/', '/server/'],
  // jest-expo's list, with every @sentry package (the crash-reporting tests run
  // the SDK's real touch boundary, which imports the ESM-only @sentry/core)
  transformIgnorePatterns: expoPreset.transformIgnorePatterns.map((pattern) =>
    pattern.replace('|@sentry/react-native|', '|@sentry/|')
  ),
};
