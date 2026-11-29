import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';

import { AUTH_STATE, BASE_URL, LOAD_BUDGET_MS, PORT, SERVER_LOG, TMP_DIR } from './paths';
import { primaryViewport } from './viewports';

/**
 * The user pass: one web build, one signed-in session, the specs you name.
 * Run it with `npm run as-user -- <spec>` (scripts/as-user.js), never bare.
 * ADR-0009 says why it looks like this.
 */
export default defineConfig({
  testDir: '.',
  testMatch: '**/*.spec.ts',
  outputDir: path.join(TMP_DIR, 'results'),
  // One run at a time, against one live project: no parallel sign-ins.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: 'list',
  globalSetup: require.resolve('./global-setup'),
  use: {
    ...devices['Desktop Chrome'],
    baseURL: BASE_URL,
    viewport: { width: primaryViewport.width, height: primaryViewport.height },
    deviceScaleFactor: 1,
    storageState: AUTH_STATE,
    // Nothing that could hold the test account's email lands outside e2e/tmp/.
    trace: 'off',
    video: 'off',
    screenshot: 'off',
  },
  webServer: {
    // `exec` so the process Playwright stops is Expo itself, not a shell.
    command: `exec node_modules/.bin/expo start --web --port ${PORT} > "${SERVER_LOG}" 2>&1`,
    cwd: path.join(__dirname, '..'),
    url: BASE_URL,
    timeout: LOAD_BUDGET_MS,
    // A taken port is a failure, never someone else's server (R5).
    reuseExistingServer: false,
    env: { CI: '1', BROWSER: 'none' },
  },
});
