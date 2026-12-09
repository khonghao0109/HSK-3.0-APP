// https://docs.expo.dev/guides/using-eslint/ (flat config)
const { defineConfig, globalIgnores } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  globalIgnores(['dist/*', 'src/api/backend-generated-types.ts']),
  expoConfig,
  {
    // R19: no logging in the app at all; auth payloads must never reach a log.
    files: ['src/**/*.{ts,tsx}'],
    rules: { 'no-console': 'error' },
  },
  {
    // Node-side tests in plain JS (R19 config, build script); Jest globals are provided by the runner.
    files: ['src/__tests__/*.test.js'],
    languageOptions: {
      globals: {
        __dirname: 'readonly',
        describe: 'readonly',
        it: 'readonly',
        expect: 'readonly',
        beforeAll: 'readonly',
        beforeEach: 'readonly',
        afterEach: 'readonly',
      },
    },
  },
]);
