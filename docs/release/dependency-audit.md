# Dependency audit (22 December 2026)

- **Server** (`server/`): 0 findings.
- **App, shipped dependencies** (`npm audit --omit=dev`): 21 findings (12 high, 9 moderate).
- **App, with development tools** (`npm audit`): 41 findings (16 high, 25 moderate).

These come from five packages; the rest are packages that depend on them. `npm audit fix` was run
and fixes none of them: every fix needs a major version outside the range that the parent package
accepts, or a downgrade of Expo, Sentry or react-native-svg. No override was forced, because it
would put untested major versions into the native build.

| Package | Severity | Used by | Why it can wait |
| --- | --- | --- | --- |
| `plist` < 5.0.1 | high (all 12 shipped "high") | Expo's config tools, through `xcode` > `simple-plist` | Runs only on the build machine, on this project's own files; not in the app |
| `parse5` < 8.1.1 | high (4, development only) | `jsdom`, for tests | Parses only test content |
| `css-what` < 8.1.0 | moderate | `react-native-svg` > `css-select` | In the app, but it parses CSS inside SVG files; the app draws SVG from its own components and loads none |
| `minimatch`, `glob` | moderate | Expo, Sentry's build plugin, Jest, ESLint | File matching on the build machine, with this project's own patterns |

Check again at each Expo SDK upgrade, which is what will bring the fixes in:
`npx expo install --check`, then `npm audit --omit=dev`.
