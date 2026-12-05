// The one network layer of scripts/requirements: GitHub's REST API through Node's fetch.
// Why fetch and not agent-kit's `gh api` wrapper: no dependency on the gh CLI, async calls that
// fit the run's deadline, and direct access to the retry-after header.
// An error names only a fixed message, the HTTP status and the endpoint path: never a header,
// a response body or the token, because the message can end up in a public check summary.
'use strict';

const CALL_TIMEOUT_MS = 15000;
const RETRY_WAIT_MS = 5000;

class ApiError extends Error {}

const sleepReal = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// api({ token, deadlineAt }) → { read(path), write(path, body) }. `fetch`, `now` and `sleep` are
// injected by the tests.
function api({
  token,
  deadlineAt,
  fetch: fetchImpl = fetch,
  now = Date.now,
  sleep = sleepReal,
}) {
  async function call(method, path, body) {
    if (!/^[\w./?=&%,:+-]+$/.test(path) || path.startsWith('/') || path.includes('//')) {
      throw new ApiError('bad API path');
    }
    const where = `${method} ${path.split('?')[0]}`;
    for (let attempt = 0; ; attempt++) {
      const left = deadlineAt - now();
      if (left <= 0) throw new ApiError(`timed out before ${where}`);
      let res;
      try {
        res = await fetchImpl(`https://api.github.com/${path}`, {
          method,
          headers: {
            authorization: `Bearer ${token}`,
            accept: 'application/vnd.github+json',
            'x-github-api-version': '2022-11-28',
            'user-agent': 'jamly-requirements-check',
            ...(body ? { 'content-type': 'application/json' } : {}),
          },
          body: body ? JSON.stringify(body) : undefined,
          signal: AbortSignal.timeout(Math.min(CALL_TIMEOUT_MS, left)),
        });
      } catch (e) {
        // e.message may hold anything the runtime put there: it is never passed on.
        const timeout = e && (e.name === 'TimeoutError' || e.name === 'AbortError');
        throw new ApiError(`${timeout ? 'timed out' : 'network error'}: ${where}`);
      }
      if (res.ok) return res.status === 204 ? null : res.json();
      const limited =
        res.status === 429 ||
        (res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0');
      if ((limited || res.status >= 500) && attempt === 0) {
        const after = Number(res.headers.get('retry-after'));
        const wait = Number.isFinite(after) && after > 0 ? after * 1000 : RETRY_WAIT_MS;
        if (wait <= RETRY_WAIT_MS && wait < deadlineAt - now()) {
          await sleep(wait);
          continue;
        }
      }
      if (limited) throw new ApiError(`rate limited: ${where}`);
      throw new ApiError(`HTTP ${res.status}: ${where}`);
    }
  }
  return {
    read: (path) => call('GET', path),
    write: (path, body) => call('POST', path, body),
  };
}

module.exports = { api, ApiError, CALL_TIMEOUT_MS, RETRY_WAIT_MS };
