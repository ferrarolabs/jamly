#!/usr/bin/env node
// Posts the verdicts compute.js wrote as the check run `Requirements`, with the App's token.
// Run by .github/workflows/requirements.yml's `post` job. It reads no PR or issue text: it only
// checks the shape of each verdict and passes its strings on.
'use strict';
const fs = require('fs');
const { CHECK_NAME } = require('./lib');
const { api } = require('./api');

const DEADLINE_MS = 45000;
const CONCLUSIONS = ['success', 'failure', 'neutral'];

function checkShape(v) {
  if (!v || !/^[0-9a-f]{40}$/.test(String(v.sha)))
    throw new Error('a verdict has no valid SHA');
  if (!CONCLUSIONS.includes(v.conclusion))
    throw new Error('a verdict has an unknown conclusion');
  if (typeof v.title !== 'string' || v.title.length > 1000)
    throw new Error('a verdict has a bad title');
  if (typeof v.summary !== 'string' || v.summary.length > 65535)
    throw new Error('a verdict has a bad summary');
}

// started_at is when the change that started this run was made, so the run's duration reads as
// the time from the change to the result. Anything unreadable or in the future becomes now.
function startedAt(v, nowIso) {
  const t = Date.parse(v.startedAt);
  return Number.isFinite(t) && t <= Date.parse(nowIso) ? new Date(t).toISOString() : nowIso;
}

// post({ verdicts, repo, appId, read, write, now }) → [{ sha, posted | skipped }]
async function post({ verdicts, repo, appId, read, write, now }) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(String(repo))) throw new Error('bad repository');
  if (!/^\d+$/.test(String(appId))) throw new Error('bad App id');
  verdicts.forEach(checkShape);
  const out = [];
  for (const v of verdicts) {
    const nowIso = new Date(now()).toISOString();
    const start = startedAt(v, nowIso);
    // Two runs can race on one SHA (a PR edit and an issue edit). The newer change wins.
    const existing = await read(
      `repos/${repo}/commits/${v.sha}/check-runs?check_name=${CHECK_NAME}&app_id=${appId}&per_page=100`,
    );
    const newer = (existing.check_runs || []).some(
      (r) =>
        r.app &&
        String(r.app.id) === String(appId) &&
        Date.parse(r.started_at) > Date.parse(start),
    );
    if (newer) {
      out.push({ sha: v.sha, skipped: 'a newer Requirements run is already posted' });
      continue;
    }
    await write(`repos/${repo}/check-runs`, {
      name: CHECK_NAME,
      head_sha: v.sha,
      status: 'completed',
      started_at: start,
      completed_at: nowIso,
      conclusion: v.conclusion,
      output: { title: v.title, summary: v.summary },
    });
    out.push({ sha: v.sha, posted: `${v.conclusion} · ${v.title}` });
  }
  return out;
}

async function main(env) {
  const verdicts = JSON.parse(fs.readFileSync(env.VERDICTS_PATH || 'verdicts.json', 'utf8'));
  const { read, write } = api({ token: env.APP_TOKEN, deadlineAt: Date.now() + DEADLINE_MS });
  const out = await post({
    verdicts,
    repo: env.GITHUB_REPOSITORY,
    appId: env.APP_ID,
    read,
    write,
    now: Date.now,
  });
  for (const o of out) console.log(`${o.sha}: ${o.posted || `skipped, ${o.skipped}`}`);
}

if (require.main === module) {
  main(process.env).catch((e) => {
    console.log(`::error::${String(e.message).split('\n')[0]}`);
    process.exit(1);
  });
}

module.exports = { post, startedAt, main };
