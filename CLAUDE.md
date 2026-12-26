@.claude/kit-rules.md

# Jamly — project context

Jamly is a mobile app (iOS, Android, tablet; web later) for musicians and bands.
Solo, part-time project. Currently building **v0.1 — the band loop**, Epic A
(getting the band in): sign-in and bands (create, invite by link, join by code) exist.

## Read these before doing anything substantial

| Question                      | Document                                                           |
| ----------------------------- | ------------------------------------------------------------------ |
| What are we building and why? | [docs/business/01-vision.md](docs/business/01-vision.md)           |
| What is in scope right now?   | [docs/product/11-mvp-scope.md](docs/product/11-mvp-scope.md)       |
| What are the nouns?           | [docs/product/13-domain-model.md](docs/product/13-domain-model.md) |
| How is it built?              | [docs/tech/30-architecture.md](docs/tech/30-architecture.md)       |
| Code rules                    | [docs/tech/33-conventions.md](docs/tech/33-conventions.md)         |
| Why is it like this?          | [docs/tech/adr/](docs/tech/adr/README.md)                          |

`docs/README.md` is the index.

## The five things most likely to be got wrong

1. **Scope.** The vision covers six pillars; v0.1 builds ONE — the rehearsal-to-gig
   loop. New feature ideas go into `docs/product/10-feature-inventory.md`, never
   straight into the code. Scope collapse is the project's number-one risk.
2. **Screens never import the Supabase client.** All data access goes through
   `src/features/<feature>/api/`. No exceptions.
3. **No public chart library, ever.** All user content is band-private. This is a
   legal position with real precedent behind it — see
   [ADR-0007](docs/tech/adr/0007-copyright-user-generated-charts-only.md). If asked to
   add cross-band chart sharing, the answer is no.
4. **Design for the passive band member**, not the band leader. Any feature that helps
   the leader but adds friction for the drummer is a net negative.
5. **Musicians' words, not software words.** Setlist, chart, repertoire, gig, load-in.
   Never playlist, document, booking, task, item.

## Stack

Expo SDK 57 (RN 0.86, React 19.2) · TypeScript strict · Expo Router · Zustand ·
TanStack Query · Supabase (Postgres + Auth + Realtime + Storage, RLS as the security
boundary) · expo-sqlite for the offline cache.

Full list and rationale: [docs/tech/31-stack.md](docs/tech/31-stack.md). **Do not add a
dependency that isn't justified there.**

## Layout

```
app/          Expo Router routes — thin, composition only
src/
  components/ shared UI kit
  features/   vertical slices: auth, band, repertoire, events, setlist, me
  lib/        supabase client, entitlements, utils
  theme/      design tokens — no literal hex or magic numbers in styles
  types/      domain types mirroring 13-domain-model.md
```

**Backend:** Supabase Cloud only — no local stack, no Docker, no WSL (D27). Tables
arrive with the feature that needs them (D28); the original full schema sits in
git at `88b39e7` to crib from a table at a time. So far: **`profiles`** and
**`bands`**, in `supabase/migrations/`. Elia applies them with `npx supabase link` then
`npx supabase db push` — never by editing the schema in the dashboard, and never by an
agent (see below).

**Current state of the app:** behind an auth gate. `app/(auth)/sign-in.tsx` is all an
unauthenticated device can reach. `app/index.tsx` is BandHome: your band and its
roster (your own row edits what you play in that band), or create/join if you have none. `app/band/` creates a band and shares the
invite; `app/join/[code].tsx` is the invite link's landing route. Sign-in is email +
password with sign-up disabled — accounts are created by hand in the dashboard
(ADR-0008).

## Commands

```
npm start           # Expo dev server
npm run typecheck   # tsc --noEmit
npm run lint
npm run format:check   # prettier --check; `npm run format` fixes
npm test            # jest, then the kit's own tests (scripts/test-kit.js)
npm run as-user -- <spec under e2e/>   # web app, signed in as the test account (ADR-0009)
```

## Working as an agent

These hold whenever you work on your own, for example in a cloud session started from
an issue.

- **One issue, one branch, one PR.** Branch `<type>/<issue>-<slug>`, e.g.
  `feat/12-setlist-order`, cut from `dev`. Open the PR against `dev`; never merge it,
  and never push to `dev`, `staging` or `main` (they flow dev → staging → main, and
  promoting between them is Elia's). Always push with the branch named:
  `git push -u origin <your-branch>`. A bare `git push`, `git push origin` or
  `... HEAD` is denied, because it can't be told apart from a push to `dev`.
- **Stage is the handshake** ([42-project-board](docs/process/42-project-board.md)).
  `Stage` is an org issue field. Find work with the GitHub MCP `list_issues` and
  `field_filters: [{field_name: "Stage", value: "Ready"}]`; GitHub search can't filter
  on it. An empty list means nothing is `Ready`. Set it with `issue_write` and
  `issue_fields: [{field_name: "Stage", field_option_name: "Working"}]`. Start only
  on `Ready`; set `Working` when you start. If you stop for any reason other than
  done, set `Asking` and say in a comment what Elia must do. When the PR is complete
  and green, set `In validation`, and say in the PR what Elia should check on a
  device. Never set `Ready`: that one is Elia's.
- **After any change to the deny rules, run the probe** from agent-kit and paste its
  output in the PR: `node scripts/probe/probe-deny-rules.js ../jamly
scripts/probe/push-to-protected-branches.json` (from an agent-kit checkout).
- **Never touch the live Supabase project.** No `supabase db push`, `config push`,
  `link`, or anything else that writes to the cloud. Write the migration file under
  `supabase/migrations/` and say in the PR that it needs applying; Elia applies it.
  The cloud session holds only the publishable key and a test account, to run the app
  as a user (`npm run as-user`, D61); no secret key, no CLI token.
- **No EAS builds or submissions.** Those are Elia's, from his machine.
- **Recover before you stop.** When something fails, read the real error, try the
  alternatives (another tool, endpoint or source) and fix what's reversible. Set
  `Asking` only for what only Elia can do, and say what you tried, the alternative
  you prepared and your recommendation — never just "it doesn't work"
  ([agent-kit ADR 0010](https://github.com/ferrarolabs/agent-kit/blob/main/docs/decisions/0010-agents-recover-before-they-escalate.md)).
- **Plan on the issue, PR only when complete**
  ([agent-kit work flow](https://github.com/ferrarolabs/agent-kit/blob/main/docs/guides/work-flow.md),
  [agent-kit ADR 0023](https://github.com/ferrarolabs/agent-kit/blob/main/docs/decisions/0023-plan-on-the-issue-pr-only-when-complete.md)).
  Post the plan as a comment on the issue before any code, set `Asking` and stop.
  Resume when Elia sets `Ready` again, and do what his last comment says. Every
  change of plan is a new comment. Open the PR only when every "Done when" is met and
  you've used the result as a user would; no "Elia's steps" in it. Using it as a user
  is the **user pass**, the last step before the PR: a separate agent that read only
  the issue uses the change in the running app, and you fix or ask
  ([use-as-user skill](.claude/skills/use-as-user/SKILL.md), which also says which
  changes skip it).
- **The PR proves every ID of its issue.** Its `## Requirements met` table, columns
  `ID | Evidence | Result`, has one row per ID of the issue (`FR1`, `NFR1`, `R1`, `D1`),
  `owner` rows first, and the `Requirements` check is green
  ([D64](docs/process/41-decision-log.md), [agent-kit work flow §2.7](https://github.com/ferrarolabs/agent-kit/blob/main/docs/guides/work-flow.md#27-the-pr)).
  Result is `pass`, `fail`, or `owner` only for a line that says `Verified by: owner`.
  The issue body is trusted only once Elia sets `Ready`; never edit it to make the
  check pass.
- **Product questions stop you: ask on the issue, not in a PR.** If the issue doesn't
  settle a product choice (scope, wording, who sees what), or only Elia can unblock
  it, don't guess: comment on the issue with the problem and the one thing Elia must
  do, set `Asking`, and stop. No partial PR. Ideas you have along the way go to
  `docs/product/10-feature-inventory.md`, not into the code.
- **The kit follows this repo.** jamly is agent-kit's pilot. When a harness PR
  (`area:harness`) merges here, open the PR in agent-kit that ports its generic part
  ([agent-kit ADR 0014](https://github.com/ferrarolabs/agent-kit/blob/main/docs/decisions/0014-kit-aligned-at-every-harness-merge.md)).
- **Expo docs:** read the v57 docs (see `AGENTS.md`). APIs changed; memory is wrong.
- **Pick the model by the work, always by full id.** Haiku for atomic, defined work;
  Sonnet for complex but defined work; Opus for coordination and planning. Never an
  alias ([agent-kit model policy](https://github.com/ferrarolabs/agent-kit/blob/main/docs/guides/model-policy.md)).

## Project rules

- **The owner:** EliaFerraro (Elia).
- **The default branch:** `dev`. Branches only Elia promotes: `dev`, `staging`, `main`; they
  flow dev → staging → main.
- **Irreversible commands** you never run: anything that writes to the live Supabase
  project (`supabase db push`, `db reset`, `config push`, `link`), and EAS builds or
  submissions. Write the change as a file and say in the PR that it needs applying. They
  are also denied in `.claude/settings.json`.
- **Decisions are recorded in `docs/tech/adr/` and the decision log**, not in
  `docs/decisions/` (see "Recording decisions").

## Definition of done

Full list in [33-conventions](docs/tech/33-conventions.md#definition-of-done). Who holds
each line:

- Typecheck, lint, format, tests pass:
  `npm run typecheck && npm run lint && npm run format:check && npm test` _(you,
  before saying done; CI on the PR)_
- New logic has a test where a test is meaningful _(you)_
- Used as a user (the `use-as-user` skill), or skipped with a reason _(you, the
  building agent)_
- Decisions written to the decision log or an ADR, contradicted docs updated in the
  same PR _(you write them; Elia checks in review)_
- Works on iOS **and** Android, read paths work offline, legible in the dark _(Elia, on
  real devices — a cloud session can't check these, so don't claim them; list in the
  PR what he should try)_

## Recording decisions

Significant technical decisions → a new ADR in `docs/tech/adr/` (never edit an existing
one; supersede it). Everything smaller → `docs/process/41-decision-log.md`. A decision
that isn't written down is lost by the next session.
