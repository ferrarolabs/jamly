# 0009 — Playwright on the web build for agent user passes

**Status:** Accepted
**Date:** 2026-11-29

## Context

Before an agent opens a PR it must use the feature as a user would ([agent-kit #92](https://github.com/ferrarolabs/agent-kit/issues/92)). Agents work in cloud sessions: Linux containers with no iOS or Android simulator, but with a Chromium. The first such pass ([PR 17](https://github.com/ferrarolabs/jamly/pull/17)) was rebuilt by hand: start the web build, sign in, drive the browser ad hoc. Every pass would pay that again, and each would do it slightly differently.

Jamly ships a web build already (`expo start --web`, `react-native-web`). There is no local Supabase stack (D27), and Elia decided on 2026-11-25 that agents may test against the live project until real users arrive ([agent-kit ADR 0016](https://github.com/ferrarolabs/agent-kit/blob/main/docs/decisions/0016-cloud-sessions-test-against-the-live-backend-until-real-users.md), D61).

## Decision

**`npm run as-user -- <spec under e2e/>` starts the web build, signs in once through the sign-in screen as the test account, and runs Playwright specs with that signed-in `page`.** `@playwright/test` is a dev dependency, pinned exactly to the version whose Chromium the cloud session ships, because the Playwright download host is not on the allowlist.

- `scripts/as-user.js` checks before anything starts: the four variables (`EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `JAMLY_TEST_EMAIL`, `JAMLY_TEST_PASSWORD`), that the URL is the bare project URL, that each spec resolves inside `e2e/`, and that port 8081 is free. It passes Playwright's exit code through and deletes the saved session on exit.
- `e2e/playwright.config.ts` owns the server lifecycle (`webServer`, never reusing a server it did not start). `e2e/global-setup.ts` signs in and names what failed. Specs import `test`, `expect`, `useViewport` and `expectBandHome` from `e2e/fixtures.ts`.
- `e2e/viewports.json` declares the screen sizes, from a 390×844 phone (primary) to a 3840×2160 TV.
- **No reset.** RLS gives a user no way to delete a band, and the last leader can't leave one. A spec that creates data names it `uniqueName('<what>')`, `agent-<UTC timestamp>-<what>`, and checks only its own rows. Leftovers stay.
- Throwaway specs live in `e2e/tmp/`, with all output (screenshots, server log, saved session). Git, TypeScript, ESLint and Jest ignore it. Traces, videos and failure screenshots are off, so nothing holding the test email lands anywhere else.
- CI does not run it: CI has no Supabase values, and a user pass is a pre-PR step, not a gate.

### Boundaries, honestly

- **RLS on the test account is the real boundary.** The session holds the publishable key and one ordinary account; whatever that account may do, a spec may do.
- **"Through the app only" is a prompt rule**, not an enforced one. The one direct read is the band count the setup logs, made as the test account.
- **The network allowlist limits where data can go:** jamly's own project host, not `*.supabase.co`.

## Alternatives considered

- **Maestro on a simulator.** The right tool for native flows, and it stays in [31-stack](../31-stack.md) for them. A cloud session has no simulator ([agent-kit #94](https://github.com/ferrarolabs/agent-kit/issues/94)).
- **Driving the browser ad hoc each time** (what PR 17 did). No shared sign-in, no viewports, no clean stop; every pass reinvents it.
- **Cypress.** Heavier, its own runner and browser download, and no gain over Playwright for one signed-in page at several sizes.
- **Signing in through the API and injecting the session.** Faster, but skips the sign-in screen, which is the first thing a real user meets.
- **A separate test project, reseeded every run.** The right end state, but it needs the Supabase CLI and a second project: [issue 25](https://github.com/ferrarolabs/jamly/issues/25).

## Consequences

### Positive

- A user pass is one command; a spec is a few lines.
- Failures say what failed: a missing variable by name, a wrong URL, a taken port, the sign-in screen's own message.
- Every screen can be looked at on six sizes in seconds.

### Negative / accepted costs

- The web build is not iOS or Android. Native-only behaviour (keystore, deep links, keyboard) is still Elia's on a device.
- Agent data accumulates on the live project.
- The Playwright pin must move with the session's Chromium.

### Revisit when

- The test account is in more than **50 `agent-*` bands** (the setup logs the count every run), or the **first real user** signs up: move to a separate test project ([issue 25](https://github.com/ferrarolabs/jamly/issues/25)).
- Cloud sessions gain simulators: add the native adapter.
