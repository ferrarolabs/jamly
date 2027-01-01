const expoConfig = require('eslint-config-expo/flat');

const { kitFiles } = require('./scripts/kit-files');

module.exports = [
  ...expoConfig,
  {
    ignores: [
      'node_modules/**',
      '.expo/**',
      'dist/**',
      'coverage/**',
      'e2e/tmp/**',
      // The kit's files are checked in agent-kit, like prettier and jest skip them (D65).
      ...kitFiles(),
    ],
  },
  {
    // Node scripts run outside the app: CommonJS, with Node's globals.
    files: ['scripts/**/*.js'],
    languageOptions: {
      sourceType: 'commonjs',
      globals: {
        __dirname: 'readonly',
        console: 'readonly',
        module: 'writable',
        process: 'readonly',
        require: 'readonly',
      },
    },
  },
];
