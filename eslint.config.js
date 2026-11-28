const expoConfig = require('eslint-config-expo/flat');
const prettierRecommended = require('eslint-plugin-prettier/recommended');
const { defineConfig } = require('eslint/config');

module.exports = defineConfig([
  expoConfig,
  prettierRecommended,
  {
    ignores: ['dist/*', '.expo/*', 'ios/*', 'android/*', 'server/*', 'node_modules/*'],
  },
  {
    // Dev-only code may load mock modules with require() inside `if (__DEV__)`
    // so that release bundles drop them.
    rules: {
      '@typescript-eslint/no-require-imports': 'off',
      // `useRef(new Animated.Value(0)).current` is React Native's standard
      // Animated pattern; this rule (written for the React Compiler) flags
      // every use of it.
      'react-hooks/refs': 'off',
    },
  },
  {
    // Demo and mock screens are never bundled in release builds; they are
    // kept working, not held to the React Compiler rules.
    files: ['src/dev/**'],
    rules: {
      'react-hooks/error-boundaries': 'off',
      'react-hooks/purity': 'off',
      'react-hooks/immutability': 'off',
      'react-hooks/static-components': 'off',
      'react-hooks/set-state-in-effect': 'off',
      'react-hooks/exhaustive-deps': 'off',
    },
  },
]);
