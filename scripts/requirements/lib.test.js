/** @jest-environment node */
const { describe, it, expect } = require('@jest/globals');

const lib = require('./lib');

const REPO = 'ferrarolabs/jamly';
const NOW = new Date('2026-12-05T10:00:00Z');

const issueBody = (lines) =>
  `## Problem\nSomething.\n\n## Functional requirements\n${lines.join('\n')}\n`;
const table = (rows) =>
  `## Summary\nDone.\n\n## Requirements met\n\n| ID | Evidence | Result |\n|---|---|---|\n${rows.join('\n')}\n`;
const issue = (lines, extra = {}) => ({
  number: 50,
  state: 'open',
  type: { name: 'Task' },
  body: issueBody(lines),
  ...extra,
});
const pr = (rows, extra = {}) => ({
  number: 60,
  user: { login: 'claude', type: 'User' },
  head: { ref: 'feat/50-thing', sha: 'a'.repeat(40) },
  body: `Closes #50\n\n${table(rows)}`,
  ...extra,
});
const run = (lines, rows, cutoff = 48) =>
  lib.verdict({ pr: pr(rows), issue: issue(lines), cutoff, now: NOW });

const R1 =
  '- **R1** · Given a band When I save Then it shows · Verified by: test — saves.test.ts';
const R2 =
  '- **R2** · Given a phone When offline Then it reads · Verified by: owner — on a device';

describe('R1: every ID has one row with pass or owner and evidence', () => {
  it('passes', () => {
    const v = run(
      [R1, R2],
      ['| R1 | saves.test.ts | pass |', '| R2 | iPhone, offline | owner |'],
    );
    expect(v.conclusion).toBe('success');
    expect(v.title).toBe('pass · 2 IDs · 1 owner · 0 dropped');
  });

  it('matches IDs and results in any case, with bold stripped', () => {
    const v = run(
      [R1, R2],
      ['| **r1** | saves.test.ts | **PASS** |', '| r2 | iPhone | Owner |'],
    );
    expect(v.conclusion).toBe('success');
  });
});

describe('R2: each kind of missing or wrong row fails, naming the ID with an example', () => {
  const cases = [
    [
      'no row',
      ['| R2 | iPhone | owner |'],
      /\*\*R1\*\* has no row\. Row: \(none\)\. Example: `\| R1 \|/,
    ],
    [
      'two rows',
      ['| R1 | a | pass |', '| R1 | b | pass |', '| R2 | x | owner |'],
      /\*\*R1\*\* has 2 rows\. Row: `\| R1 \| b \| pass \|`/,
    ],
    [
      'an unknown row',
      ['| R1 | a | pass |', '| R2 | x | owner |', '| R9 | c | pass |'],
      /a row names `R9`, which is not an ID of the issue/,
    ],
    [
      'a fail row',
      ['| R1 | broke | fail |', '| R2 | x | owner |'],
      /\*\*R1\*\* is marked fail\. Row: `\| R1 \| broke \| fail \|`/,
    ],
    [
      'empty evidence',
      ['| R1 |  | pass |', '| R2 | x | owner |'],
      /\*\*R1\*\* has no evidence/,
    ],
    [
      'a dash as evidence',
      ['| R1 | — | pass |', '| R2 | x | owner |'],
      /\*\*R1\*\* has no evidence/,
    ],
    [
      'an unknown result',
      ['| R1 | a | done |', '| R2 | x | owner |'],
      /\*\*R1\*\* needs Result pass, owner or fail/,
    ],
  ];
  it.each(cases)('%s', (_name, rows, line) => {
    const v = run([R1, R2], rows);
    expect(v.conclusion).toBe('failure');
    expect(v.summary).toMatch(line);
  });

  it('ignores a row for a dropped ID', () => {
    const v = run(
      [R1, '- ~~R2~~ dropped: not needed'],
      ['| R1 | a | pass |', '| R2 | gone | pass |'],
    );
    expect(v.conclusion).toBe('success');
    expect(v.title).toBe('pass · 1 IDs · 0 owner · 1 dropped');
    expect(v.summary).toMatch(/^Yours to check: none\n\nDropped: R2\n/);
  });

  it('fails a PR with no Requirements met table', () => {
    const v = lib.verdict({
      pr: pr([], { body: 'Closes #50\n\nNo table.' }),
      issue: issue([R1]),
      cutoff: 48,
      now: NOW,
    });
    expect(v.summary).toMatch(/no `## Requirements met` table/);
  });
});

describe('R3: owner only on a Verified by: owner line', () => {
  it('fails an owner row on a test line', () => {
    const v = run([R1], ['| R1 | trust me | owner |']);
    expect(v.summary).toMatch(
      /\*\*R1\*\* is owner, but its issue line does not say Verified by: owner/,
    );
  });

  it('fails an owner row on a D line with no Verified by, and passes one that says owner', () => {
    const body = (d) => `## Done when\n${d}\n`;
    const check = (d) =>
      lib.verdict({
        pr: pr(['| D1 | after the merge | owner |']),
        issue: { ...issue([]), body: body(d) },
        cutoff: 48,
        now: NOW,
      });
    expect(check('- **D1** · The check runs on a real PR').conclusion).toBe('failure');
    const ok = check(
      '- **D1** · The check runs on a real PR · Verified by: owner — after the merge',
    );
    expect(ok.conclusion).toBe('success');
    expect(ok.summary).toMatch(/^Yours to check: D1$/m);
  });
});

describe('R4: what the PR is checked against', () => {
  const target = (extra) => lib.prTarget(pr([], extra), REPO);

  it('takes the one linked issue when the branch names it', () => {
    expect(target({})).toEqual({ issue: 50 });
  });

  it.each([
    ['no linked issue', { body: 'Nothing here' }, 'fail · no linked issue'],
    ['two linked issues', { body: 'Closes #50, fixes #51' }, 'fail · links 2 issues'],
    [
      'a branch with another number',
      { head: { ref: 'feat/51-thing' } },
      'fail · branch does not match <type>/50-<slug>',
    ],
    [
      'a branch with no number',
      { head: { ref: 'claude/upbeat-carson' } },
      'fail · branch does not match <type>/50-<slug>',
    ],
  ])('%s fails', (_name, extra, title) => {
    const v = target(extra).verdict;
    expect(v.conclusion).toBe('failure');
    expect(v.title).toBe(title);
    expect(v.summary).toMatch(/\n\nFix: /);
  });

  it('skips dependabot[bot] as neutral, and checks a user called dependabot', () => {
    expect(
      target({ user: { login: 'dependabot[bot]', type: 'Bot' }, body: '' }).verdict.conclusion,
    ).toBe('neutral');
    expect(
      target({ user: { login: 'dependabot', type: 'User' }, body: '' }).verdict.conclusion,
    ).toBe('failure');
  });

  describe("the kit sync's PR", () => {
    const sync = (extra = {}) =>
      target({
        user: { login: 'ferrarolabs-agent[bot]', type: 'Bot' },
        head: { ref: 'kit-sync', repo: { full_name: 'ferrarolabs/jamly' } },
        base: { ref: 'dev', repo: { full_name: 'ferrarolabs/jamly' } },
        body: '',
        ...extra,
      }).verdict;

    it('is neutral', () => {
      expect(sync()).toMatchObject({ conclusion: 'neutral', title: 'skipped · kit sync' });
    });

    it.each([
      ['another bot', { user: { login: 'other[bot]', type: 'Bot' } }],
      ['a user with that login', { user: { login: 'ferrarolabs-agent[bot]', type: 'User' } }],
      [
        'another branch',
        { head: { ref: 'kit-sync-2', repo: { full_name: 'ferrarolabs/jamly' } } },
      ],
      ['a fork', { head: { ref: 'kit-sync', repo: { full_name: 'someone/jamly' } } }],
      ['a deleted fork', { head: { ref: 'kit-sync', repo: null } }],
    ])('from %s is checked like any other', (_name, extra) => {
      expect(sync(extra).conclusion).toBe('failure');
    });
  });

  it('fails a closed issue, and a number that is a pull request', () => {
    const closed = lib.verdict({
      pr: pr([]),
      issue: issue([R1], { state: 'closed' }),
      cutoff: 48,
      now: NOW,
    });
    expect(closed.title).toBe('fail · issue #50 is closed');
    const isPr = lib.verdict({
      pr: pr([]),
      issue: issue([R1], { pull_request: {} }),
      cutoff: 48,
      now: NOW,
    });
    expect(isPr.title).toBe('fail · #50 is a pull request, not an issue');
  });
});

describe('R5: the parser', () => {
  it('finds IDs with or without a bullet or bold, any case, under ## and ###', () => {
    const body = [
      '## Requirements',
      '- **R1** · bold with a dash · Verified by: test — a',
      '* R2 · star, no bold · Verified by: test — b',
      '**R3** · bold, no bullet · Verified by: test — c',
      'r4: lower case · Verified by: test — d',
      '### Done when',
      '- **D1** · a done line',
    ].join('\n');
    expect(lib.issueIds(body).map((x) => x.id)).toEqual(['R1', 'R2', 'R3', 'R4', 'D1']);
  });

  it('reads CRLF line ends', () => {
    const body = issueBody([R1, R2]).replace(/\n/g, '\r\n');
    expect(lib.issueIds(body).map((x) => [x.id, x.kinds])).toEqual([
      ['R1', ['test']],
      ['R2', ['owner']],
    ]);
    const v = lib.verdict({
      pr: pr(['| R1 | a | pass |', '| R2 | b | owner |'], {
        body: `Closes #50\r\n\r\n${table(['| R1 | a | pass |', '| R2 | b | owner |']).replace(/\n/g, '\r\n')}`,
      }),
      issue: { ...issue([]), body },
      cutoff: 48,
      now: NOW,
    });
    expect(v.conclusion).toBe('success');
  });

  it('ignores lines before any heading, prose that starts with an ID, and code fences', () => {
    const body = [
      '- **R9** · before any heading',
      '## Done when',
      'D1 and D2 come after the merge, so this is prose.',
      '```text',
      '- **D7** · an example inside a fence',
      '```',
      '- **D1** · the real one',
    ].join('\n');
    expect(lib.issueIds(body).map((x) => x.id)).toEqual(['D1']);
  });

  it('reads a struck ID as dropped', () => {
    expect(
      lib.issueIds('## Requirements\n- ~~R3~~ dropped: no\n- **~~R4~~** dropped: no'),
    ).toMatchObject([
      { id: 'R3', dropped: true },
      { id: 'R4', dropped: true },
    ]);
  });

  it('fails a line still holding the skeleton as "not written"', () => {
    const v = run(
      ['- **R1** · Given … When … Then … · Verified by: test — …'],
      ['| R1 | a | pass |'],
    );
    expect(v.summary).toMatch(/\*\*R1\*\* not written: replace the skeleton in the issue\./);
    expect(v.summary).toMatch(/Fix: the issue line must be corrected by Elia\./);
  });

  it('fails a partly filled line: a bare … or the literal test|e2e|owner', () => {
    expect(lib.isSkeleton('Given a band When … Then it shows · Verified by: test — x')).toBe(
      true,
    );
    expect(
      lib.isSkeleton(
        'Given a band When I save Then it shows · Verified by: test|e2e|owner — x',
      ),
    ).toBe(true);
    expect(
      lib.isSkeleton(
        'The form prefills `- **FR1** · Given … · Verified by: test|e2e|owner — …` · Verified by: test — t',
      ),
    ).toBe(false);
  });

  it('drops an NFR line left exactly as the form wrote it, and says so', () => {
    const nfr = `- **NFR1** · ${lib.NFR_SKELETON}`;
    const v = run([R1, nfr], ['| R1 | a | pass |']);
    expect(v.conclusion).toBe('success');
    expect(v.title).toBe('pass · 1 IDs · 0 owner · 1 dropped');
    expect(v.summary).toMatch(/^Dropped: NFR1 \(left as skeleton\)$/m);
  });

  it('fails an FR, NFR or R line whose Verified by is missing or names no kind', () => {
    const v = run(
      [
        '- **R1** · Given a When b Then c',
        '- **R2** · Given a When b Then c · Verified by: manually',
      ],
      ['| R1 | a | pass |', '| R2 | b | pass |'],
    );
    expect(v.summary).toMatch(/\*\*R1\*\*: Verified by must start with test, e2e or owner/);
    expect(v.summary).toMatch(/\*\*R2\*\*: Verified by must start with test, e2e or owner/);
  });
});

describe('Verified by: the kinds before the first " — ", with free text after', () => {
  // Real lines, verbatim from the issue that asked for this check (ferrarolabs/agent-kit#215).
  const real = {
    'R2 (a qualifier)': ['test, one per case', ['test']],
    'R7 (two kinds)': [
      'test of the routing functions (`#9` vs `#93`, keywords in any case, `owner/repo#9` of another repo ignored, queue branch names parsed, a malformed one failing); e2e — the proof in D1',
      ['test', 'e2e'],
    ],
    'R8 (a dash and how)': [
      'test — a workflow test fails on each breach, seen red once',
      ['test'],
    ],
    'NFR1 (two kinds, the second after the dash)': [
      'test of the error paths; e2e — the times in D1',
      ['test', 'e2e'],
    ],
  };
  it.each(Object.entries(real))('%s', (_name, [value, kinds]) => {
    expect(lib.verifiedBy(`Given a When b Then c · Verified by: ${value}`).kinds).toEqual(
      kinds,
    );
    expect(lib.isSkeleton(`Given a When b Then c · Verified by: ${value}`)).toBe(false);
  });

  it('R10 quotes the whole skeleton in a code span and is still a written line', () => {
    const r10 =
      '`feature.yml` has Functional requirements (required), each prefilled through `value:` with a skeleton such as `- **FR1** · Given … When … Then … · Verified by: test|e2e|owner — …`. · Verified by: test — a fixture from each form parses to its IDs.';
    expect(lib.isSkeleton(r10)).toBe(false);
    expect(lib.verifiedBy(r10).kinds).toEqual(['test']);
  });

  it('names no kind for "manually", or for a kind that is not first', () => {
    expect(lib.verifiedBy('x · Verified by: manually').kinds).toEqual([]);
    expect(lib.verifiedBy('x · Verified by: by hand; test').kinds).toEqual([]);
    expect(lib.verifiedBy('x, no verified by')).toBeNull();
  });
});

describe('R6: the cutoff, and a Feature without FR', () => {
  const noIds = (number, cutoff) =>
    lib.verdict({
      pr: pr([]),
      issue: { number, state: 'open', body: '## Problem\nNo IDs.' },
      cutoff,
      now: NOW,
    });

  it('passes an issue with no IDs below the cutoff, and fails one at it (cutoff 60: 59 passes, 60 fails)', () => {
    expect(noIds(59, 60)).toMatchObject({
      conclusion: 'success',
      title: 'pass · issue has no IDs, not gated',
    });
    expect(noIds(60, 60)).toMatchObject({
      conclusion: 'failure',
      title: 'fail · issue has no IDs',
    });
  });

  it('fails a Feature issue with no FR line', () => {
    const v = lib.verdict({
      pr: pr(['| D1 | a | pass |']),
      issue: { ...issue([]), type: { name: 'Feature' }, body: '## Done when\n- **D1** · done' },
      cutoff: 48,
      now: NOW,
    });
    expect(v.summary).toMatch(/the issue is a Feature with no FR line/);
  });
});

describe('R7: routing', () => {
  it('reads closing keywords in any case, each number once, #9 never as #93', () => {
    expect(lib.linkedIssues('CLOSES #9 and closes #9, then Fixed #93', REPO)).toEqual([9, 93]);
    expect(lib.linkedIssues('resolves: #9', REPO)).toEqual([9]);
    expect(lib.linkedIssues('Closes #93', REPO)).toEqual([93]);
  });

  it('ignores another repo and plain mentions', () => {
    expect(
      lib.linkedIssues(
        'Closes ferrarolabs/agent-kit#9. See #10. Closes ferrarolabs/jamly#11',
        REPO,
      ),
    ).toEqual([11]);
    expect(lib.linkedIssues('unclosed #9', REPO)).toEqual([]);
  });

  it('reads the issue number from the branch', () => {
    expect(lib.branchIssue('feat/215-requirements-check')).toBe(215);
    expect(lib.branchIssue('feat/requirements')).toBeNull();
    expect(lib.branchIssue('feat/0-x')).toBeNull();
  });

  it('parses a queue branch of dev, and fails a malformed one', () => {
    expect(lib.parseQueueBranch(`gh-readonly-queue/dev/pr-12-${'b'.repeat(40)}`, 'dev')).toBe(
      12,
    );
    expect(() =>
      lib.parseQueueBranch(`gh-readonly-queue/main/pr-12-${'b'.repeat(40)}`, 'dev'),
    ).toThrow(/not a merge queue branch/);
    expect(() => lib.parseQueueBranch('gh-readonly-queue/dev/pr-12-xyz', 'dev')).toThrow();
  });

  it('reads a group from the merge chain, failing closed when it does not explain itself', () => {
    const c = (n) => ({ sha: `${n}`.repeat(7), message: `Merge pull request #${n} from x/y` });
    expect(lib.groupPrs([c(3), c(2)], 3)).toEqual([2, 3]);
    expect(() => lib.groupPrs([], 3)).toThrow(/no merge commit/);
    expect(() => lib.groupPrs([c(2)], 3)).toThrow(/another PR/);
    expect(() => lib.groupPrs([{ sha: 'x', message: 'a squash' }], 3)).toThrow(
      /not a PR merge commit/,
    );
    expect(() => lib.groupPrs([1, 2, 3, 4, 5, 6].map(c), 1)).toThrow(/more than 5/);
  });

  it('fails a group when one PR fails, and lets a neutral member pass', () => {
    const v = (conclusion, title) => ({ conclusion, title, summary: '' });
    const bad = lib.groupVerdict([
      { pr: 1, verdict: v('success', 'pass') },
      { pr: 2, verdict: v('failure', 'fail · 1 IDs') },
    ]);
    expect(bad.conclusion).toBe('failure');
    expect(bad.title).toBe('fail · #2 fail · 1 IDs (1 of 2)');
    const ok = lib.groupVerdict([
      { pr: 1, verdict: v('success', 'pass') },
      { pr: 2, verdict: v('neutral', 'skipped · dependabot') },
    ]);
    expect(ok.conclusion).toBe('success');
  });
});

describe('R9: title, summary and escaping', () => {
  it('lists owner IDs first, then a row per ID, then the issue and when it was read', () => {
    const v = run([R1, R2], ['| R1 | saves.test.ts | pass |', '| R2 | iPhone | owner |']);
    const lines = v.summary.split('\n');
    expect(lines[0]).toBe('Yours to check: R2');
    expect(v.summary).toMatch(/\| R1 \| `pass` \| `saves.test.ts` \|/);
    expect(lines[lines.length - 1]).toBe('Issue #50, read 2026-12-05T10:00:00.000Z.');
  });

  it('shows a backtick, a pipe, a Markdown link and a bare URL as text', () => {
    const evil = 'a ` b \\| [click](https://evil.example) https://evil.example';
    const v = run([R1], [`| R1 | ${evil} | pass |`]);
    const row = v.summary.split('\n').find((l) => l.startsWith('| R1 |'));
    // A two-backtick fence, padded, around text whose pipes are escaped: GFM renders one code span.
    expect(row).toBe(
      '| R1 | `pass` | `` a ` b \\\\| [click](https://evil.example) https://evil.example `` |',
    );
    // Splitting on unescaped pipes, as GFM does, gives exactly four cells: nothing leaks out of the span.
    expect(row.split(/(?<!\\)\|/).length).toBe(5);
  });

  it('caps a quoted cell at 200 characters', () => {
    expect(lib.span('x'.repeat(500)).length).toBeLessThan(lib.MAX_CELL + 10);
  });

  it('caps rows and failures, and keeps the summary under 65,535 characters', () => {
    const lines = Array.from(
      { length: 60 },
      (_, i) => `- **R${i + 1}** · Given a When b Then c · Verified by: test — t`,
    );
    const long = 'y'.repeat(300);
    const rows = [
      ...Array.from({ length: 60 }, (_, i) => `| R${i + 1} | ${long} | fail |`),
      ...Array.from({ length: 20 }, () => `| R1 | ${long} | fail |`),
    ];
    const v = run(lines, rows);
    expect(v.summary).toMatch(/- and \d+ more failures/);
    expect(v.summary).toMatch(/\| and 10 more \| \| \|/);
    expect(v.summary.length).toBeLessThan(65535);
  });

  it('cuts a summary past 60,000 characters as a last resort, at a line end', () => {
    const text = `${'z'.repeat(100)}\n`.repeat(1000);
    const out = lib.capSummary(text);
    expect(out.length).toBeLessThanOrEqual(lib.MAX_SUMMARY + 20);
    expect(out.endsWith('\n\nsummary truncated')).toBe(true);
    expect(lib.capSummary('short')).toBe('short');
  });

  it('gives every error an action line', () => {
    expect(lib.errorVerdict('timed out').summary).toMatch(
      /\n\nNot caused by the PR: re-run the Requirements workflow/,
    );
  });
});
