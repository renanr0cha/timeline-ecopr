import { registerRootComponent } from 'expo';

import 'expo-dev-client';
import { initCrashReporting, wrapRootComponent } from './src/lib/crash-reporting';

// Start crash reporting (release builds with a Sentry DSN only) before the app's
// own modules load, so errors thrown while they load are reported too
initCrashReporting();
const App = require('./App').default;

// Register the main component
registerRootComponent(wrapRootComponent(App));
