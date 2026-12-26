# Learn — run the app as a user in a cloud session

> What the PR for [issue 43](https://github.com/ferrarolabs/jamly/issues/43) built, why it is shaped this way, and the concepts worth knowing. The decision is [ADR-0009](../tech/adr/0009-playwright-for-agent-user-passes.md).

## The feature in one paragraph

`npm run as-user -- e2e/example.spec.ts` starts jamly's web build, waits until the app (not just the HTML) is on screen, signs in through the sign-in screen as the test account, and runs a Playwright spec with an already signed-in `page`. When the spec ends, pass or fail, the web server stops and the exit code is the spec's. Anything it can check first (a missing variable, a wrong URL, a spec outside `e2e/`, a taken port) stops it before it starts, with a message that names the problem.

## How the code is layered

```
scripts/as-user.js        pre-flight checks, owns the port and start time, runs Playwright, cleans up
└─ e2e/playwright.config.ts   webServer (start/stop Expo), viewport, output → e2e/tmp/
   ├─ e2e/global-setup.ts     signs in once, saves the session, logs the band count
   └─ e2e/*.spec.ts           your spec
      └─ e2e/fixtures.ts      test, expect, useViewport, expectBandHome
         e2e/viewports.ts     the viewports of .claude/use-as-user.json, validated
         e2e/names.ts         uniqueName('band') → agent-20261129T111923042-band
         e2e/paths.ts         port, URLs, budgets, where output goes
```

Each piece has one job. The two pure modules, `viewports.ts` and `names.ts`, are the only ones with unit tests (`e2e/__tests__/`); the rest is checked by running it.

## Concepts worth knowing

### Playwright's `webServer`

Playwright can start the app for you and stop it after:

```ts
webServer: {
  command: `exec node_modules/.bin/expo start --web --port ${PORT} > "${SERVER_LOG}" 2>&1`,
  url: BASE_URL,
  timeout: LOAD_BUDGET_MS,
  reuseExistingServer: false,
},
```

It polls `url` until it answers, and kills the process at the end, even when tests fail. That replaced a hand-written spawn/kill loop the plan's refuters flagged as duplicate. Two details:

- `exec` makes the shell _become_ Expo, so the process Playwright kills is Expo itself and not a shell that leaves Expo orphaned.
- `reuseExistingServer: false` means a server already on the port is an error, never silently "someone else's app". `as-user.js` checks the port before that, so the message is plain.

### The server answers before the app exists

Metro serves `index.html` in milliseconds, but the JavaScript bundle is built on the first request for it. So "the server is up" is not "the app is up". `global-setup.ts` waits for the **Sign in button**, within what is left of the 120 s budget:

```ts
const signIn = page.getByRole('button', { name: 'Sign in', exact: true });
await signIn.waitFor({ timeout: LOAD_BUDGET_MS - (Date.now() - STARTED_AT) });
```

### Global setup and `storageState`

Signing in for every test would be slow and would hammer the auth rate limit. Instead `globalSetup` signs in once and saves the browser's cookies and `localStorage` with `context.storageState({ path })`. The config sets `use.storageState` to that file, so every test's `page` starts signed in. On the web, the Supabase session lives in `localStorage` under `jamly-auth-session` (`src/lib/secureStorage.ts`), which is why this works.

The file holds a live token, so `as-user.js` deletes it on exit.

### Telling a failed sign-in from a slow one

The sign-in screen shows its errors as text, not in a known element. The setup takes a snapshot of the visible lines _before_ pressing Sign in, then polls: any new line, once "Signing in…" is gone, is the error.

```ts
lastNew = now.filter((l) => !before.has(l) && l !== 'Signing in…');
```

That gave `sign-in failed: That email and password don't match. Check both and try again.` for a wrong password, without the setup knowing any of the screen's messages.

### Query by role and name

`getByRole('textbox', { name: 'Password' })` finds the field by what a screen reader announces. `getByLabel('Password')` also matched the "Show password" button in PR 17's pass. Roles and names are also what react-native-web derives from `accessibilityRole` and `accessibilityLabel`, so good accessibility on a component is what makes it testable.

### Unique names instead of a reset

RLS gives a user no way to delete a band, so a spec can't clean up. `uniqueName('band')` returns `agent-<UTC yyyymmddThhmmssSSS>-band`, and two calls in the same millisecond step forward 1 ms, so names never collide. A spec checks only rows with its own name.

### A second `tsconfig.json`

The e2e code needs Node (`node:fs`, `__dirname`, `process.env[name]`). Adding Node's types to the root config would let app code compile against globals a phone doesn't have. So `e2e/tsconfig.json` extends the root and adds `"types": ["node", "jest"]`, the root excludes `e2e`, and `npm run typecheck` runs both (D62).

## Decisions

- [ADR-0009](../tech/adr/0009-playwright-for-agent-user-passes.md): Playwright on the web build, live project, no reset.
- D61: cloud sessions may sign in to the live project as the test account (refines D42, closes [issue 24](https://github.com/ferrarolabs/jamly/issues/24)).
- D62: `e2e/` has its own `tsconfig.json`.

## Alternatives rejected

Maestro (no simulator in a cloud session), ad hoc browsing (what PR 17 did), Cypress (heavier, no gain), API sign-in (skips the screen a user meets), a separate test project now (needs the CLI; [issue 25](https://github.com/ferrarolabs/jamly/issues/25)). The reasons are in the ADR.

## What running it found

- **The environment's `EXPO_PUBLIC_SUPABASE_URL` was the REST URL** (`…/rest/v1/`), not the project URL. The client appends `/auth/v1` itself, so sign-in failed with the generic "Something went wrong signing in". `as-user.js` now refuses a URL with a path and says why.
- **Wide screens:** BandHome's cards stretch across the whole width, 3840 px on a TV. Noted in the feature inventory's parking lot, not fixed here.
- Timings in this session: about 8 s to serve on a cold Metro cache, 2–3 s warm; sign-in about 1 s; six viewport tests 12 s in all.
- Expo logs an error installing React Native DevTools as root. It's harmless: the web build doesn't use it.

## Where to look

- `scripts/as-user.js`: the entry point.
- `e2e/global-setup.ts`: sign-in and its failure messages.
- `e2e/fixtures.ts`: what a spec gets.
- `e2e/example.spec.ts`: a whole spec, one test per viewport.
