/** @jest-environment node */
const { describe, it, expect } = require('@jest/globals');

const { post, startedAt } = require('./post');

const REPO = 'ferrarolabs/jamly';
const NOW = Date.parse('2026-12-05T10:00:30Z');
const verdict = (extra = {}) => ({
  sha: 'a'.repeat(40),
  startedAt: '2026-12-05T10:00:00Z',
  conclusion: 'failure',
  title: 'fail · 2 IDs · 0 owner · 0 dropped',
  summary: 'Yours to check: none',
  ...extra,
});

function fakes(existing = []) {
  const writes = [];
  return {
    writes,
    read: async () => ({ check_runs: existing }),
    write: async (p, body) => {
      writes.push({ p, body });
      return {};
    },
  };
}

describe('post', () => {
  it('posts the check run Requirements on the verdict SHA, with its times and text', async () => {
    const f = fakes();
    await post({
      verdicts: [verdict()],
      repo: REPO,
      appId: '5894017',
      read: f.read,
      write: f.write,
      now: () => NOW,
    });
    expect(f.writes).toEqual([
      {
        p: `repos/${REPO}/check-runs`,
        body: {
          name: 'Requirements',
          head_sha: 'a'.repeat(40),
          status: 'completed',
          started_at: '2026-12-05T10:00:00.000Z',
          completed_at: '2026-12-05T10:00:30.000Z',
          conclusion: 'failure',
          output: {
            title: 'fail · 2 IDs · 0 owner · 0 dropped',
            summary: 'Yours to check: none',
          },
        },
      },
    ]);
  });

  it('skips a SHA that already has a newer run from the App', async () => {
    const f = fakes([{ app: { id: 5894017 }, started_at: '2026-12-05T10:00:10Z' }]);
    const out = await post({
      verdicts: [verdict()],
      repo: REPO,
      appId: '5894017',
      read: f.read,
      write: f.write,
      now: () => NOW,
    });
    expect(out[0].skipped).toMatch(/newer/);
    expect(f.writes).toEqual([]);
  });

  it('does not let a run from another app suppress the post', async () => {
    const f = fakes([{ app: { id: 15368 }, started_at: '2026-12-05T10:00:10Z' }]);
    await post({
      verdicts: [verdict()],
      repo: REPO,
      appId: '5894017',
      read: f.read,
      write: f.write,
      now: () => NOW,
    });
    expect(f.writes).toHaveLength(1);
  });

  it.each([
    ['a bad SHA', { sha: 'nope' }, /no valid SHA/],
    ['an unknown conclusion', { conclusion: 'action_required' }, /unknown conclusion/],
    ['a summary over the limit', { summary: 'x'.repeat(70000) }, /bad summary/],
  ])('refuses %s, posting nothing', async (_name, extra, msg) => {
    const f = fakes();
    await expect(
      post({
        verdicts: [verdict(extra)],
        repo: REPO,
        appId: '1',
        read: f.read,
        write: f.write,
        now: () => NOW,
      }),
    ).rejects.toThrow(msg);
    expect(f.writes).toEqual([]);
  });
});

describe('started_at', () => {
  it('is when the change was made, or now if that is unreadable or in the future', () => {
    const now = '2026-12-05T10:00:30.000Z';
    expect(startedAt({ startedAt: '2026-12-05T10:00:00Z' }, now)).toBe(
      '2026-12-05T10:00:00.000Z',
    );
    expect(startedAt({ startedAt: 'never' }, now)).toBe(now);
    expect(startedAt({ startedAt: '2027-01-01T00:00:00Z' }, now)).toBe(now);
  });
});
