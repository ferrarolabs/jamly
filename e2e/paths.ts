import path from 'node:path';

/**
 * Where a user pass writes, and the port it serves on.
 *
 * The port and the start time are owned by `scripts/as-user.js`, which checks
 * the port is free before anything starts and hands both down through the
 * environment. Running Playwright any other way is not supported.
 */
function fromRunner(name: string, value: string | undefined): number {
  if (!value)
    throw new Error(`${name} is not set: run specs with \`npm run as-user -- <spec>\``);
  return Number(value);
}

export const PORT = fromRunner('JAMLY_AS_USER_PORT', process.env.JAMLY_AS_USER_PORT);
export const STARTED_AT = fromRunner(
  'JAMLY_AS_USER_STARTED_AT',
  process.env.JAMLY_AS_USER_STARTED_AT,
);
export const BASE_URL = `http://localhost:${PORT}`;

/** Everything a run produces lands here, and git ignores it. */
export const TMP_DIR = path.join(__dirname, 'tmp');
export const AUTH_STATE = path.join(TMP_DIR, '.auth', 'state.json');
export const SERVER_LOG = path.join(TMP_DIR, 'server.log');

/** The whole budget for the app to load, from the start of the run. */
export const LOAD_BUDGET_MS = 120_000;
/** How long sign-in may take, once the button is pressed. */
export const SIGN_IN_MS = 30_000;
