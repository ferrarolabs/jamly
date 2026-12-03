#!/usr/bin/env node
/**
 * `npm run as-user -- <spec or folder under e2e/>…`
 *
 * Starts the jamly web app, signs in as the test account and runs the specs
 * with a signed-in `page` (e2e/fixtures.ts). The web server stops when the
 * specs end, pass or fail, and the exit code is Playwright's.
 *
 * Everything it can check before starting, it checks first and names what
 * failed: a missing variable (never its value), a spec outside e2e/, a taken
 * port. ADR-0009 says why it works against the live project and what keeps
 * that safe.
 */
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const E2E = path.join(ROOT, 'e2e');
const TMP = path.join(E2E, 'tmp');
const AUTH_DIR = path.join(TMP, '.auth');
const SERVER_LOG = path.join(TMP, 'server.log');
const PORT = 8081;
const REQUIRED = [
  'EXPO_PUBLIC_SUPABASE_URL',
  'EXPO_PUBLIC_SUPABASE_ANON_KEY',
  'JAMLY_TEST_EMAIL',
  'JAMLY_TEST_PASSWORD',
];
/**
 * All the run passes on besides REQUIRED: where to find node and the browser,
 * and how to reach the network from a cloud session (its proxy and CA, which
 * hold no secret). A spec is plain Node, so anything in its environment is in
 * reach of whoever wrote it: the user pass's specs are written by an agent
 * (use-as-user skill), so the session's tokens (GitHub, cloud) stay out.
 */
const PASSED_ON = [
  'PATH',
  'HOME',
  'TMPDIR',
  'TERM',
  'PLAYWRIGHT_BROWSERS_PATH',
  'HTTPS_PROXY',
  'https_proxy',
  'NO_PROXY',
  'no_proxy',
  'NODE_EXTRA_CA_CERTS',
  'SSL_CERT_FILE',
];

/** The child's environment: REQUIRED, PASSED_ON and the run's own two values. */
function childEnv(env, port, startedAt) {
  const out = {};
  for (const name of [...REQUIRED, ...PASSED_ON]) {
    if (env[name] !== undefined) out[name] = env[name];
  }
  out.JAMLY_AS_USER_PORT = String(port);
  out.JAMLY_AS_USER_STARTED_AT = String(startedAt);
  return out;
}

function stop(message) {
  console.error(`as-user: ${message}`);
  process.exit(2);
}

/**
 * The client appends `/auth/v1` and `/rest/v1` itself, so the URL must be the
 * bare project URL. Copying the REST URL from the dashboard is an easy slip,
 * and it only shows later as "Something went wrong signing in".
 */
function checkProjectUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    stop('EXPO_PUBLIC_SUPABASE_URL is not a URL');
  }
  if (
    url.protocol !== 'https:' ||
    (url.pathname !== '/' && url.pathname !== '') ||
    url.search
  ) {
    stop(
      `EXPO_PUBLIC_SUPABASE_URL must be the project URL, https://<ref>.supabase.co, ` +
        `with nothing after the host (it has "${url.pathname}${url.search}")`,
    );
  }
}

/** Each argument must exist and resolve inside e2e/, symlinks and `..` included. */
function resolveSpecs(args) {
  if (args.length === 0) stop('name at least one spec or folder under e2e/');
  const e2eReal = fs.realpathSync(E2E);
  return args.map((arg) => {
    let real;
    try {
      real = fs.realpathSync(path.resolve(arg));
    } catch {
      stop(`no such spec: ${arg}`);
    }
    if (real !== e2eReal && !real.startsWith(e2eReal + path.sep)) {
      stop(`only specs under e2e/ are accepted: ${arg}`);
    }
    return real;
  });
}

function portIsFree(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.once('listening', () => server.close(() => resolve(true)));
    server.listen(port);
  });
}

function tail(file, lines) {
  try {
    return fs
      .readFileSync(file, 'utf8')
      .replace(/\u001b\[[0-9;]*m/g, '')
      .trimEnd()
      .split('\n')
      .slice(-lines)
      .join('\n');
  } catch {
    return null;
  }
}

async function main() {
  // The same .env files Expo reads, so a value set for `npm start` works here.
  require('@expo/env').loadProjectEnv(ROOT, { silent: true });

  const missing = REQUIRED.filter((name) => !process.env[name]);
  if (missing.length > 0) stop(`missing environment variable(s): ${missing.join(', ')}`);
  checkProjectUrl(process.env.EXPO_PUBLIC_SUPABASE_URL);

  const specs = resolveSpecs(process.argv.slice(2));

  if (!(await portIsFree(PORT))) {
    stop(`port ${PORT} is taken: stop whatever is serving on it, then run again`);
  }

  fs.mkdirSync(TMP, { recursive: true });
  const startedAt = Date.now();
  const child = spawn(
    path.join(ROOT, 'node_modules', '.bin', 'playwright'),
    ['test', '--config', path.join(E2E, 'playwright.config.ts'), ...specs],
    {
      cwd: ROOT,
      stdio: 'inherit',
      env: childEnv(process.env, PORT, startedAt),
    },
  );

  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => child.kill(signal));
  }

  child.on('exit', (code, signal) => {
    // The saved session is a live token: it never outlives the run.
    fs.rmSync(AUTH_DIR, { recursive: true, force: true });
    const exitCode = code ?? (signal ? 1 : 0);
    // The log helps only when the app never built; a failed spec or sign-in
    // already said what failed.
    const log = exitCode !== 0 ? tail(SERVER_LOG, 15) : null;
    if (log && !/Web Bundled/.test(log)) {
      console.error(
        `\nas-user: the app did not build. Last lines of ${path.relative(ROOT, SERVER_LOG)}:\n${log}`,
      );
    }
    console.log(
      `as-user: done in ${Math.round((Date.now() - startedAt) / 1000)} s, exit ${exitCode}`,
    );
    process.exit(exitCode);
  });
}

if (require.main === module) main();

module.exports = { childEnv, REQUIRED, PASSED_ON };
