const { AndroidConfig, withAndroidStyles } = require('expo/config-plugins');

/**
 * Dark Back / Home / Recents buttons on Android. The app is always light and
 * draws behind the navigation bar, where the default white buttons are
 * invisible.
 */
module.exports = (config) =>
  withAndroidStyles(config, (mod) => {
    mod.modResults = AndroidConfig.Styles.assignStylesValue(mod.modResults, {
      add: true,
      parent: AndroidConfig.Styles.getAppThemeGroup(),
      name: 'android:windowLightNavigationBar',
      value: 'true',
      targetApi: '27',
    });
    return mod;
  });
