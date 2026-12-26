const { kitTests } = require('./scripts/kit-files');

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

module.exports = {
  preset: 'jest-expo',
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@sentry/react-native|native-base|react-native-svg)',
  ],
  testPathIgnorePatterns: [
    '/node_modules/',
    '/e2e/tmp/',
    '/e2e/.*\\.spec\\.ts$',
    // The kit's tests are written for `node --test`: scripts/test-kit.js runs them.
    // No <rootDir>: it isn't escaped on Windows, and would miss a worktree inside the checkout.
    ...kitTests().map((file) => `/${escape(file)}$`),
  ],
};
