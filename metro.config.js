const { getSentryExpoConfig } = require('@sentry/react-native/metro');
const { withNativeWind } = require('nativewind/metro');

// Expo's default configuration, with Sentry's serializer so each bundle and its
// source map share a Debug ID (used to match crash reports to source maps)
const config = getSentryExpoConfig(__dirname);

// Export the config with NativeWind support
module.exports = withNativeWind(config, {
  input: './global.css',
});
