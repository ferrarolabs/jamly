#!/usr/bin/env node
// Computes the Requirements verdicts for one workflow event, with read access only.
// Run by .github/workflows/requirements.yml's `compute` job, on dev's code, never the PR's:
//   pull_request_target: the PR in the event;
//   issues (edited):     each open PR into dev that closes the edited issue;
//   workflow_run:        CI finished on a merge-queue commit: one verdict for the whole group.
// Writes verdicts.json for the `post` job, and `count` to $GITHUB_OUTPUT. It holds no App key.
'use strict';
const fs = require('fs');
const path = require('path');
const lib = require('./lib');
const { api, ApiError } = require('./api');

const DEADLINE_MS = 60000;
const MAX_PRS = 20; // PRs rechecked after one issue edit
const MAX_PAGES = 3; // of open PRs, 100 each

const SHA = /^[0-9a-f]{40}$/;
// A reason safe to show in a public summary: our own fixed messages only.
const OWN = /^(queue group unresolved|not a merge queue branch)/;
const reasonOf = (e) =>
  e instanceof ApiError || (e && OWN.test(e.message)) ? e.message : 'internal error';

// compute({ eventName, event, repo, defaultBranch, read, now, deadlineAt, cutoff })
//   → { verdicts: [{ sha, startedAt, conclusion, title, summary }], notes: [string] }
async function compute({
  eventName,
  event,
  repo,
  defaultBranch,
  read,
  now,
  deadlineAt,
  cutoff,
}) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(String(repo))) throw new Error('bad repository');
  if (!/^[\w./-]+$/.test(String(defaultBranch))) throw new Error('bad default branch');
  const issues = new Map(); // each issue is read once per run
  const getIssue = async (n) => {
    if (!issues.has(n)) issues.set(n, await read(`repos/${repo}/issues/${n}`));
    return issues.get(n);
  };
  const prVerdict = async (pr) => {
    if (now() >= deadlineAt) return lib.errorVerdict('timed out');
    try {
      const target = lib.prTarget(pr, repo);
      if (target.verdict) return target.verdict;
      return lib.verdict({
        pr,
        issue: await getIssue(target.issue),
        cutoff,
        now: new Date(now()),
      });
    } catch (e) {
      return lib.errorVerdict(reasonOf(e));
    }
  };

  if (eventName === 'pull_request_target') {
    const pr = event.pull_request;
    const sha = pr && pr.head && pr.head.sha;
    if (!SHA.test(String(sha))) throw new Error('the event has no head SHA');
    if (pr.base.ref !== defaultBranch)
      return { verdicts: [], notes: [`#${pr.number} targets ${pr.base.ref}`] };
    return {
      verdicts: [{ sha, startedAt: pr.updated_at, ...(await prVerdict(pr)) }],
      notes: [],
    };
  }

  if (eventName === 'issues') {
    const n = event.issue && event.issue.number;
    if (!Number.isInteger(n)) throw new Error('the event has no issue number');
    if (
      event.action !== 'edited' ||
      !event.changes ||
      !event.changes.body ||
      event.issue.state !== 'open'
    ) {
      return { verdicts: [], notes: ['not an edit to an open issue body'] };
    }
    // A failed listing throws: the run goes red, rather than posting nothing as if no PR linked.
    const open = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const list = await read(
        `repos/${repo}/pulls?state=open&base=${defaultBranch}&per_page=100&page=${page}`,
      );
      open.push(...list);
      if (list.length < 100) break;
    }
    const linked = open.filter(
      (pr) => lib.linkedIssues(pr.body, repo).includes(n) && SHA.test(String(pr.head.sha)),
    );
    const notes = [];
    if (linked.length > MAX_PRS) {
      notes.push(
        `more than ${MAX_PRS} PRs close #${n}; not rechecked: ${linked
          .slice(MAX_PRS)
          .map((p) => `#${p.number}`)
          .join(', ')}`,
      );
    }
    const verdicts = [];
    for (const pr of linked.slice(0, MAX_PRS)) {
      verdicts.push({
        sha: pr.head.sha,
        startedAt: event.issue.updated_at,
        ...(await prVerdict(pr)),
      });
    }
    return { verdicts, notes };
  }

  if (eventName === 'workflow_run') {
    const run = event.workflow_run;
    const sha = run && run.head_sha;
    if (!SHA.test(String(sha))) throw new Error('the event has no head SHA');
    if (run.event !== 'merge_group') return { verdicts: [], notes: ['not a merge queue run'] };
    let v;
    try {
      const lastPr = lib.parseQueueBranch(run.head_branch, defaultBranch);
      const base = (await read(`repos/${repo}/compare/${defaultBranch}...${sha}`))
        .merge_base_commit.sha;
      const chain = [];
      for (let at = sha; at !== base;) {
        if (chain.length > lib.MAX_GROUP)
          throw new Error(`queue group unresolved: more than ${lib.MAX_GROUP} commits`);
        const c = await read(`repos/${repo}/commits/${at}`);
        chain.push({ sha: c.sha, message: c.commit.message });
        at = c.parents[0].sha;
      }
      const results = [];
      // Each PR is recomputed from its issue as read now, never from the PRs' existing check runs.
      for (const pr of lib.groupPrs(chain, lastPr)) {
        results.push({ pr, verdict: await prVerdict(await read(`repos/${repo}/pulls/${pr}`)) });
      }
      v = lib.groupVerdict(results);
    } catch (e) {
      v = lib.errorVerdict(reasonOf(e));
    }
    return { verdicts: [{ sha, startedAt: run.updated_at, ...v }], notes: [] };
  }

  throw new Error('unknown event');
}

async function main(env) {
  const started = Date.now();
  const event = JSON.parse(fs.readFileSync(env.GITHUB_EVENT_PATH, 'utf8'));
  const { cutoff } = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8'));
  const deadlineAt = started + DEADLINE_MS;
  const { read } = api({ token: env.READ_TOKEN, deadlineAt });
  const { verdicts, notes } = await compute({
    eventName: env.GITHUB_EVENT_NAME,
    event,
    repo: env.GITHUB_REPOSITORY,
    defaultBranch: env.DEFAULT_BRANCH,
    read,
    now: Date.now,
    deadlineAt,
    cutoff,
  });
  fs.writeFileSync(env.VERDICTS_PATH || 'verdicts.json', JSON.stringify(verdicts));
  if (env.GITHUB_OUTPUT) fs.appendFileSync(env.GITHUB_OUTPUT, `count=${verdicts.length}\n`);
  if (env.GITHUB_STEP_SUMMARY && notes.length)
    fs.appendFileSync(env.GITHUB_STEP_SUMMARY, notes.map((n) => `- ${n}\n`).join(''));
  for (const v of verdicts) console.log(`${v.sha}: ${v.conclusion} · ${v.title}`);
  for (const n of notes) console.log(`note: ${n}`);
  console.log(`done in ${Date.now() - started} ms`);
}

if (require.main === module) {
  main(process.env).catch((e) => {
    // Nothing to post: fail the job, so the run shows red with this line.
    console.log(
      `::error::${reasonOf(e) === 'internal error' ? String(e.message).split('\n')[0] : reasonOf(e)}`,
    );
    process.exit(1);
  });
}

module.exports = { compute, main, DEADLINE_MS, MAX_PRS };
