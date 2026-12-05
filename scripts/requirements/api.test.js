/** @jest-environment node */
const { describe, it, expect } = require('@jest/globals');

const { api, ApiError } = require('./api');

const TOKEN = 'ghs_SECRETtoken123';

// A fake fetch that answers from a list, and a clock that only moves when we sleep.
function setup(answers, { deadline = 60000 } = {}) {
  let clock = 0;
  const calls = [];
  const slept = [];
  const fetch = async (url, init) => {
    calls.push({ url, init });
    const a = answers.shift();
    if (a instanceof Error) throw a;
    if (typeof a === 'function') return a(init);
    return {
      ok: a.status < 300,
      status: a.status,
      headers: { get: (h) => (a.headers || {})[h.toLowerCase()] ?? null },
      json: async () => a.json,
    };
  };
  const client = api({
    token: TOKEN,
    deadlineAt: deadline,
    fetch,
    now: () => clock,
    sleep: async (ms) => {
      slept.push(ms);
      clock += ms;
    },
  });
  return { client, calls, slept };
}

describe('NFR1: API error paths', () => {
  it('reads with the token in the header, and returns the JSON', async () => {
    const { client, calls } = setup([{ status: 200, json: { ok: 1 } }]);
    await expect(client.read('repos/o/r/issues/1')).resolves.toEqual({ ok: 1 });
    expect(calls[0].url).toBe('https://api.github.com/repos/o/r/issues/1');
    expect(calls[0].init.headers.authorization).toBe(`Bearer ${TOKEN}`);
  });

  it('retries a 5xx once after 5 s, then succeeds', async () => {
    const { client, slept } = setup([{ status: 502 }, { status: 200, json: 1 }]);
    await expect(client.read('x')).resolves.toBe(1);
    expect(slept).toEqual([5000]);
  });

  it('fails after a second 5xx', async () => {
    const { client } = setup([{ status: 500 }, { status: 503 }]);
    await expect(client.read('repos/o/r/pulls?page=1')).rejects.toThrow(
      'HTTP 503: GET repos/o/r/pulls',
    );
  });

  it('retries a 429 after a short retry-after, and fails on a second 429', async () => {
    const { client, slept } = setup([
      { status: 429, headers: { 'retry-after': '2' } },
      { status: 429, headers: { 'retry-after': '2' } },
    ]);
    await expect(client.read('x')).rejects.toThrow('rate limited: GET x');
    expect(slept).toEqual([2000]);
  });

  it('does not wait out a long retry-after: it fails as rate limited before the deadline', async () => {
    // A deadline far away: only the 5 s cap can refuse this wait.
    const { client, slept } = setup([{ status: 429, headers: { 'retry-after': '120' } }], {
      deadline: 3600000,
    });
    await expect(client.read('x')).rejects.toThrow('rate limited: GET x');
    expect(slept).toEqual([]);
  });

  it('treats a 403 with no rate limit left like a 429, and a plain 403 as an error', async () => {
    const limited = setup([
      { status: 403, headers: { 'x-ratelimit-remaining': '0' } },
      { status: 200, json: 2 },
    ]);
    await expect(limited.client.read('x')).resolves.toBe(2);
    const denied = setup([{ status: 403 }]);
    await expect(denied.client.read('x')).rejects.toThrow('HTTP 403: GET x');
  });

  it('fails a 404 at once', async () => {
    const { client, calls } = setup([{ status: 404 }]);
    await expect(client.read('x')).rejects.toThrow('HTTP 404: GET x');
    expect(calls).toHaveLength(1);
  });

  it('turns a timeout into "timed out", and skips a retry that would pass the deadline', async () => {
    const timeout = Object.assign(new Error('The operation was aborted due to timeout'), {
      name: 'TimeoutError',
    });
    await expect(setup([timeout]).client.read('x')).rejects.toThrow('timed out: GET x');
    const late = setup([{ status: 500 }], { deadline: 4000 });
    await expect(late.client.read('x')).rejects.toThrow('HTTP 500: GET x');
    expect(late.slept).toEqual([]);
  });

  it('refuses a call once the deadline has passed', async () => {
    const { client, calls } = setup([], { deadline: 0 });
    await expect(client.read('x')).rejects.toThrow('timed out before GET x');
    expect(calls).toHaveLength(0);
  });

  it('refuses a path that is a URL or climbs out', async () => {
    const { client } = setup([]);
    await expect(client.read('https://evil.example/x')).rejects.toThrow('bad API path');
    await expect(client.read('/repos')).rejects.toThrow('bad API path');
  });
});

describe('the token never leaks into an error', () => {
  it('a fetch that throws with the header in its message', async () => {
    const boom = new Error(`connect failed, headers: Authorization: Bearer ${TOKEN}`);
    const err = await setup([boom])
      .client.read('x')
      .catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.message).toBe('network error: GET x');
    expect(String(err.stack)).not.toContain(TOKEN);
  });

  it('a 401 whose body echoes the token', async () => {
    const err = await setup([{ status: 401, json: { message: `bad credentials ${TOKEN}` } }])
      .client.write('repos/o/r/check-runs', { a: 1 })
      .catch((e) => e);
    expect(err.message).toBe('HTTP 401: POST repos/o/r/check-runs');
    expect(JSON.stringify(err)).not.toContain(TOKEN);
  });
});
