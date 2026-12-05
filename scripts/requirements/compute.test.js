/** @jest-environment node */
const { describe, it, expect } = require('@jest/globals');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { compute, main } = require('./compute');
const { ApiError } = require('./api');

const REPO = 'ferrarolabs/jamly';
const SHA = (c) => c.repeat(40);
const ISSUE = {
  number: 50,
  state: 'open',
  type: { name: 'Task' },
  updated_at: '2026-12-05T09:59:00Z',
  body: '## Requirements\n- **R1** · Given a When b Then c · Verified by: test — t',
};
const PR = (n, extra = {}) => ({
  number: n,
  user: { login: 'claude', type: 'User' },
  base: { ref: 'dev' },
  head: { ref: 'feat/50-x', sha: SHA(String(n % 10)) },
  updated_at: '2026-12-05T09:58:00Z',
  body: 'Closes #50\n\n## Requirements met\n| ID | Evidence | Result |\n|---|---|---|\n| R1 | t | pass |',
  ...extra,
});

// A fake read: answers by path prefix, records each call.
function fakeRead(routes) {
  const calls = [];
  const read = async (p) => {
    calls.push(p);
    for (const [prefix, answer] of routes) {
      if (p.startsWith(prefix)) return typeof answer === 'function' ? answer(p) : answer;
    }
    throw new ApiError(`HTTP 404: GET ${p.split('?')[0]}`);
  };
  return { read, calls };
}

const base = {
  repo: REPO,
  defaultBranch: 'dev',
  cutoff: 48,
  now: () => 1000,
  deadlineAt: 61000,
};

describe('pull_request_target', () => {
  it('gives one verdict on the head SHA, started when the PR changed', async () => {
    const { read, calls } = fakeRead([[`repos/${REPO}/issues/50`, ISSUE]]);
    const out = await compute({
      ...base,
      read,
      eventName: 'pull_request_target',
      event: { pull_request: PR(7) },
    });
    expect(out.verdicts).toEqual([
      expect.objectContaining({
        sha: SHA('7'),
        startedAt: PR(7).updated_at,
        conclusion: 'success',
      }),
    ]);
    expect(calls).toEqual([`repos/${REPO}/issues/50`]);
  });

  it('fails before any call when the event has no head SHA', async () => {
    const { read, calls } = fakeRead([]);
    const event = { pull_request: { ...PR(7), head: { ref: 'feat/50-x' } } };
    await expect(
      compute({ ...base, read, eventName: 'pull_request_target', event }),
    ).rejects.toThrow('no head SHA');
    expect(calls).toEqual([]);
  });

  it('turns an API error into a fail verdict with a fixed reason, so one check is still posted', async () => {
    const { read } = fakeRead([]);
    const out = await compute({
      ...base,
      read,
      eventName: 'pull_request_target',
      event: { pull_request: PR(7) },
    });
    expect(out.verdicts).toHaveLength(1);
    expect(out.verdicts[0]).toMatchObject({
      conclusion: 'failure',
      title: `fail · HTTP 404: GET repos/${REPO}/issues/50`,
    });
    expect(out.verdicts[0].summary).toMatch(/Not caused by the PR/);
  });

  it('never shows the text of an unexpected error', async () => {
    const read = async () => {
      throw new Error('secret detail from somewhere');
    };
    const out = await compute({
      ...base,
      read,
      eventName: 'pull_request_target',
      event: { pull_request: PR(7) },
    });
    expect(out.verdicts[0].title).toBe('fail · internal error');
    expect(JSON.stringify(out)).not.toContain('secret detail');
  });

  it('marks the PR "timed out" once the deadline has passed', async () => {
    const { read, calls } = fakeRead([[`repos/${REPO}/issues/50`, ISSUE]]);
    const out = await compute({
      ...base,
      now: () => 70000,
      read,
      eventName: 'pull_request_target',
      event: { pull_request: PR(7) },
    });
    expect(out.verdicts[0].title).toBe('fail · timed out');
    expect(calls).toEqual([]);
  });

  it('posts nothing for a PR into another branch', async () => {
    const { read } = fakeRead([]);
    const out = await compute({
      ...base,
      read,
      eventName: 'pull_request_target',
      event: { pull_request: PR(7, { base: { ref: 'main' } }) },
    });
    expect(out.verdicts).toEqual([]);
  });
});

describe('issues: edited', () => {
  const edited = { action: 'edited', changes: { body: { from: 'old' } }, issue: { ...ISSUE } };

  it('rechecks each open PR into dev that closes the issue, reading the issue once', async () => {
    const pulls = [PR(1), PR(2), PR(3, { body: 'Closes #93' }), PR(4, { body: 'Closes #5' })];
    const { read, calls } = fakeRead([
      [`repos/${REPO}/pulls?state=open&base=dev`, pulls],
      [`repos/${REPO}/issues/50`, ISSUE],
    ]);
    const out = await compute({ ...base, read, eventName: 'issues', event: edited });
    expect(out.verdicts.map((v) => v.sha)).toEqual([SHA('1'), SHA('2')]);
    expect(out.verdicts[0].startedAt).toBe(ISSUE.updated_at);
    expect(calls.filter((c) => c.includes('/issues/50'))).toHaveLength(1);
  });

  it('caps the recheck at 20 PRs and names the ones left out', async () => {
    const pulls = Array.from({ length: 21 }, (_, i) => PR(i + 1));
    const { read } = fakeRead([
      [`repos/${REPO}/pulls?state=open&base=dev`, pulls],
      [`repos/${REPO}/issues/50`, ISSUE],
    ]);
    const out = await compute({ ...base, read, eventName: 'issues', event: edited });
    expect(out.verdicts).toHaveLength(20);
    expect(out.notes).toEqual(['more than 20 PRs close #50; not rechecked: #21']);
  });

  it('does nothing for an edit to the title only, or to a closed issue', async () => {
    const { read, calls } = fakeRead([]);
    expect(
      (
        await compute({
          ...base,
          read,
          eventName: 'issues',
          event: { ...edited, changes: { title: {} } },
        })
      ).verdicts,
    ).toEqual([]);
    const closed = { ...edited, issue: { ...ISSUE, state: 'closed' } };
    expect(
      (await compute({ ...base, read, eventName: 'issues', event: closed })).verdicts,
    ).toEqual([]);
    expect(calls).toEqual([]);
  });

  it('throws when the PR list cannot be read, so the run goes red instead of posting nothing', async () => {
    const { read } = fakeRead([]);
    await expect(
      compute({ ...base, read, eventName: 'issues', event: edited }),
    ).rejects.toThrow('HTTP 404');
  });
});

describe('workflow_run on the merge queue', () => {
  const head = SHA('c');
  const event = {
    workflow_run: {
      event: 'merge_group',
      head_sha: head,
      head_branch: `gh-readonly-queue/dev/pr-2-${SHA('d')}`,
      updated_at: '2026-12-05T09:57:00Z',
    },
  };
  const chain = (prs) => {
    const routes = [
      [`repos/${REPO}/compare/dev...${head}`, { merge_base_commit: { sha: 'base' } }],
    ];
    prs.forEach((n, i) => {
      const sha = i === 0 ? head : `m${i}`;
      routes.push([
        `repos/${REPO}/commits/${sha}`,
        {
          sha,
          commit: { message: `Merge pull request #${n} from x` },
          parents: [{ sha: i === prs.length - 1 ? 'base' : `m${i + 1}` }],
        },
      ]);
    });
    return routes;
  };

  it('gives one group verdict on the queue commit, recomputed from the issue', async () => {
    const { read } = fakeRead([
      ...chain([2, 1]),
      [`repos/${REPO}/pulls/1`, PR(1)],
      [`repos/${REPO}/pulls/2`, PR(2, { body: 'Closes #50\n\nno table' })],
      [`repos/${REPO}/issues/50`, ISSUE],
    ]);
    const out = await compute({ ...base, read, eventName: 'workflow_run', event });
    expect(out.verdicts).toHaveLength(1);
    expect(out.verdicts[0]).toMatchObject({
      sha: head,
      conclusion: 'failure',
      startedAt: event.workflow_run.updated_at,
    });
    expect(out.verdicts[0].title).toMatch(/^fail · #2 /);
  });

  it('fails closed when the group cannot be read', async () => {
    const { read } = fakeRead([]);
    const out = await compute({ ...base, read, eventName: 'workflow_run', event });
    expect(out.verdicts[0]).toMatchObject({ sha: head, conclusion: 'failure' });
  });

  it('posts nothing for a CI run that was not a merge queue run', async () => {
    const { read } = fakeRead([]);
    const push = { workflow_run: { ...event.workflow_run, event: 'push' } };
    expect(
      (await compute({ ...base, read, eventName: 'workflow_run', event: push })).verdicts,
    ).toEqual([]);
  });
});

describe('main', () => {
  it('writes verdicts.json and count for the post job', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'requirements-'));
    const eventPath = path.join(dir, 'event.json');
    fs.writeFileSync(
      eventPath,
      JSON.stringify({ action: 'edited', changes: { title: {} }, issue: ISSUE }),
    );
    const env = {
      GITHUB_EVENT_PATH: eventPath,
      GITHUB_EVENT_NAME: 'issues',
      GITHUB_REPOSITORY: REPO,
      DEFAULT_BRANCH: 'dev',
      READ_TOKEN: 'x',
      VERDICTS_PATH: path.join(dir, 'verdicts.json'),
      GITHUB_OUTPUT: path.join(dir, 'out'),
    };
    await main(env);
    expect(JSON.parse(fs.readFileSync(env.VERDICTS_PATH, 'utf8'))).toEqual([]);
    expect(fs.readFileSync(env.GITHUB_OUTPUT, 'utf8')).toBe('count=0\n');
  });
});
