/**
 * The app's Expo config is in app.json. This file only adjusts the Sentry
 * config plugin from the build environment.
 *
 * Source maps and iOS debug symbols are uploaded to Sentry during release
 * builds only when SENTRY_AUTH_TOKEN, SENTRY_ORG and SENTRY_PROJECT are all
 * set (EAS environment variables). Otherwise the plugin's `disableAutoUpload`
 * is set, which skips the upload steps. That matters on iOS: without an org,
 * sentry-cli stops before it runs the JavaScript bundler, so a build that only
 * ignored the upload error would ship without its JavaScript bundle.
 */
const SENTRY_PLUGIN = '@sentry/react-native/expo';

const canUploadToSentry = ['SENTRY_AUTH_TOKEN', 'SENTRY_ORG', 'SENTRY_PROJECT'].every((name) =>
  Boolean(process.env[name])
);

module.exports = ({ config }) => ({
  ...config,
  plugins: (config.plugins ?? []).map((plugin) => {
    const name = Array.isArray(plugin) ? plugin[0] : plugin;
    if (name !== SENTRY_PLUGIN) return plugin;
    const options = Array.isArray(plugin) ? plugin[1] : {};
    return [
      SENTRY_PLUGIN,
      {
        ...options,
        // Slugs from the environment (undefined locally, which the plugin
        // accepts without its "missing config" warning)
        organization: process.env.SENTRY_ORG,
        project: process.env.SENTRY_PROJECT,
        disableAutoUpload: !canUploadToSentry,
      },
    ];
  }),
});
