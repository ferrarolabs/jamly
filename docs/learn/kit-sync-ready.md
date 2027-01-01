# Learn — ready for agent-kit's sync

> What the PR for [issue 59](https://github.com/ferrarolabs/jamly/issues/59) built, and the concepts worth knowing. The decisions are D65 to D67 in the [decision log](../process/41-decision-log.md).

## The feature in one paragraph

agent-kit keeps its agents, skills, checks and rules equal in every repo through a PR its bot opens. This PR makes jamly able to take that PR: the formatter and jest leave the kit's files alone, `npm test` runs the kit's own tests, and the values that are only jamly's (viewports, commands, the red list) are already in jamly's own files, so the bot doesn't overwrite them.

## How the code is layered

```
.claude/kit-sync.lock      written by the bot, in the same PR as the files: { kit, files, settings }
└─ scripts/kit-files.js    the only reader: a list of paths, or an error
   ├─ scripts/format.js    prettier on everything but those paths (npm run format, format:check)
   ├─ jest.config.js       jest skips the kit's *.test.js
   ├─ eslint.config.js     the linter skips them all (added with issue 70)
   └─ scripts/test-kit.js  runs them with node --test (npm's posttest)
```

## Concepts, and why they are here

### One source of truth, read and not copied

The first idea was a few lines in `.prettierignore` and in jest's config. It worked, and would have broken at the next kit file: three lists to keep equal to a fourth in another repo. The bot already writes the exact list in its lock, in the same commit as the files. Reading it means there is nothing to keep in step.

### Fail loudly when a guard loses its input

```js
if (error.code === 'ENOENT') return [];
throw error;
```

"No file" and "a file I can't read" look alike and mean opposite things. The first is a repo before its first sync. The second is a bug. If both returned an empty list, a change of format in agent-kit would stop the kit's tests here, and CI would stay green.

### `jest.config.js` instead of a `package.json` block

JSON can't compute anything. As soon as a setting depends on a file, the config has to be code.

### `posttest`

npm runs `post<name>` after a script that passed. So `npm test` runs jest, then the kit's tests, and `npm test -- some/file` still hands its argument to jest and to nothing else. With `jest && node …` the argument would have gone to the second command.

### A branch name proves nothing

The `Requirements` check lets the bot's PR through without an issue. Any fork can have a branch called `kit-sync`, so the rule asks for four facts: the App's login, the type `Bot`, the branch, and that the branch is in this repo.

## Alternatives rejected

- **Ignore whole folders** (`.claude/skills/`): jamly has files of its own there, and they would go unchecked.
- **Reformat the kit's files here:** the bot puts them back at the next run.
- **Port the kit's tests to jest:** two copies of every test.

## What running it found

- Without this PR: prettier rejected 31 of the kit's files and jest failed 6 of its test files.
- With it, and the kit applied to a copy: everything passes, and jest runs the same jamly suites as before.

- The first version forgot the linter. It passed by luck: no kit file broke a rule yet. On 2026-12-30 one did, and every sync PR was red until [issue 70](https://github.com/ferrarolabs/jamly/issues/70). When a rule is "our tools leave these files alone", list the tools and test each one, not only those that fail today.

## Where to look

- `scripts/kit-files.js` and its test: start here.
- `scripts/requirements/lib.js`, `isKitSync`.
- `e2e/fail-request.ts`: how a user-pass spec makes one request fail.
