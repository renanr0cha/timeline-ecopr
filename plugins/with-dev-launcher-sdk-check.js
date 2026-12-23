const { withPodfile } = require('expo/config-plugins');

const MARKER = '# pr-timeline: expo-dev-launcher SDK check';

const SNIPPET = `
    ${MARKER}
    toolbar = File.join(installer.sandbox.pod_dir('expo-dev-launcher').to_s, 'ios/SwiftUI/Navigation/DevLauncherToolbar.swift')
    if File.exist?(toolbar)
      source = File.read(toolbar)
      fixed = source.sub('#if os(iOS) && compiler(>=6.4)', '#if canImport(SwiftUICore, _version: 8.0.85) && os(iOS)')
      File.write(toolbar, fixed) if fixed != source
    end
`;

/**
 * Lets expo-dev-launcher 58.1.1 compile with the iOS 27.0 SDK (Xcode 27.0).
 *
 * It calls `axisBehavior`, which only exists in the iOS 27.1 SDK, behind a
 * compiler version check that Xcode 27.0 also passes. Release builds fail too:
 * the pod is always linked. On `pod install`, this swaps in the SDK check that
 * expo-dev-menu already uses.
 *
 * Remove it once Expo ships a fix. It does nothing when the line is gone.
 */
module.exports = (config) =>
  withPodfile(config, (mod) => {
    const { contents } = mod.modResults;
    if (contents.includes(MARKER)) return mod;

    const anchor = /post_install do \|installer\|\n/;
    if (!anchor.test(contents)) {
      throw new Error('with-dev-launcher-sdk-check: no post_install block in the Podfile');
    }
    mod.modResults.contents = contents.replace(anchor, (match) => `${match}${SNIPPET}`);
    return mod;
  });
