// The Requirements check's rules: does a PR give evidence for every ID of its issue?
// (agent-kit ADR 0035; issue ferrarolabs/agent-kit#215.)
// Pure: no network, no environment, no clock. compute.js feeds it; post.js never calls it.
'use strict';

const CHECK_NAME = 'Requirements';
// The queue's check starts when this workflow ends (requirements.yml, workflow_run).
const CI_WORKFLOW = 'CI';
const PREFIXES = ['FR', 'NFR', 'R', 'D'];
// The kinds of "Verified by", from the writing-issues skill's reference.md (agent-kit).
const KINDS = ['test', 'e2e', 'owner'];
const MAX_CELL = 200; // characters of PR or issue text quoted in one place
const MAX_LISTED = 50; // ID rows in a summary
const MAX_FAILURES = 50; // failure lines in a summary
const MAX_SUMMARY = 60000; // a check-run summary holds at most 65,535 characters
// The dev ruleset's merge queue builds and merges at most 5 entries (max_entries_to_merge).
const MAX_GROUP = 5;
// The NFR line feature.yml prefills. Left exactly as it is, it means "no NFR": dropped, not failed.
const NFR_SKELETON = 'Given … When … Then … · Verified by: test|e2e|owner — …';

const FIX_ELIA = 'Fix: the issue line must be corrected by Elia.';
const FIX_INFRA =
  'Not caused by the PR: re-run the Requirements workflow, or edit the PR body to recheck.';

// ---- Reading the issue ----

const withoutCodeSpans = (text) => text.replace(/(`+)[\s\S]*?\1/g, '');

// "test, one per case" → ['test']; "test of the error paths; e2e" → ['test', 'e2e'].
// The kinds are the text before the first " — ": pieces split on , or ;, each starting with a kind.
function verifiedBy(text) {
  const m = withoutCodeSpans(text).match(/verified by:\s*(.*)$/i);
  if (!m) return null;
  const head = m[1].split(' — ')[0];
  const kinds = [];
  for (const piece of head.split(/[,;]/)) {
    const k = piece.trim().match(/^(test|e2e|owner)\b(?!\|)/i);
    if (k && !kinds.includes(k[1].toLowerCase())) kinds.push(k[1].toLowerCase());
  }
  const first = head.trim().match(/^(test|e2e|owner)\b(?!\|)/i);
  return { kinds: first ? kinds : [] };
}

// A line still holding the template's or form's placeholder: a bare "…" or "test|e2e|owner",
// outside code spans (a line may quote the skeleton in a span on purpose).
const isSkeleton = (text) => /…|test\|e2e\|owner/i.test(withoutCodeSpans(text));

// An ID, then a separator (" · ", ":", " — "…) or the end of the line; a struck ID needs none.
// So prose that starts with an ID ("D1 and D2 come after…") is not an ID line.
const ID_LINE =
  /^ {0,3}(?:[-*+] +)?([*~]*)([A-Za-z]{1,3})(\d{1,4})([*~]*)(?=$|[\s·:—–\-.)])(.*)$/;
const SEPARATED = /^\s*([·:—–\-.)]|$)/;

// Every ID line of an issue body, under a ## or ### heading, outside code fences.
function issueIds(body) {
  const out = [];
  let heading = null;
  let fence = null;
  for (const line of String(body || '')
    .replace(/\r\n?/g, '\n')
    .split('\n')) {
    const f = line.match(/^ {0,3}(`{3,}|~{3,})/);
    if (f) {
      if (!fence) fence = f[1];
      else if (f[1][0] === fence[0] && f[1].length >= fence.length) fence = null;
      continue;
    }
    if (fence) continue;
    const h = line.match(/^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (h) {
      heading = h[1].length <= 3 ? h[2] : heading;
      continue;
    }
    if (heading === null) continue;
    const m = line.match(ID_LINE);
    if (!m) continue;
    const prefix = m[2].toUpperCase();
    if (!PREFIXES.includes(prefix)) continue;
    const id = `${prefix}${Number(m[3])}`;
    const dropped = `${m[1]}${m[4]}`.includes('~~');
    if (!dropped && !SEPARATED.test(m[5])) continue;
    const text = m[5].replace(/^\s*[·:—–\-.)]?\s*/, '').trim();
    const vb = verifiedBy(text);
    out.push({
      id,
      prefix,
      text,
      dropped,
      kinds: vb ? vb.kinds : null,
      skeleton: !dropped && isSkeleton(text),
      nfrSkeleton: prefix === 'NFR' && text === NFR_SKELETON,
    });
  }
  return out;
}

// ---- Reading the PR ----

// Cells of a GFM table row, split on pipes not escaped with a backslash.
function cells(line) {
  const inner = line
    .trim()
    .replace(/^\|/, '')
    .replace(/(?<!\\)\|$/, '');
  return inner.split(/(?<!\\)\|/).map((c) => c.trim());
}

const cleanId = (s) =>
  s
    .replace(/[*~`_]/g, '')
    .trim()
    .toUpperCase();
const cleanResult = (s) =>
  s
    .replace(/[*~`_]/g, '')
    .trim()
    .toLowerCase();

// The rows of the table under "## Requirements met", or null when there is no such table.
function tableRows(prBody) {
  const lines = String(prBody || '')
    .replace(/\r\n?/g, '\n')
    .split('\n');
  const start = lines.findIndex((l) => /^ {0,3}#{2,3}\s+requirements met\s*#*\s*$/i.test(l));
  if (start < 0) return null;
  const rows = [];
  let header = null;
  for (const line of lines.slice(start + 1)) {
    if (/^ {0,3}#{1,6}\s/.test(line)) break;
    if (!line.trim().startsWith('|')) continue;
    const c = cells(line);
    if (!header) {
      header = c.map((x) => cleanResult(x));
      continue;
    }
    if (c.every((x) => /^:?-+:?$/.test(x))) continue;
    rows.push({
      id: cleanId(c[0] || ''),
      evidence: c[1] || '',
      result: cleanResult(c[2] || ''),
      raw: line.trim(),
    });
  }
  if (!header || header.join('|') !== 'id|evidence|result') return null;
  return rows;
}

// The same-repo issue numbers a PR body closes, in order, each once.
function linkedIssues(prBody, repo) {
  const out = [];
  const re =
    /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s*:?\s+(?:([\w.-]+\/[\w.-]+))?#([1-9]\d*)\b/gi;
  for (const m of String(prBody || '').matchAll(re)) {
    if (m[1] && m[1].toLowerCase() !== String(repo).toLowerCase()) continue;
    const n = Number(m[2]);
    if (!out.includes(n)) out.push(n);
  }
  return out;
}

// "<type>/<n>-<slug>" → n, else null.
function branchIssue(head) {
  const m = String(head || '').match(/^[a-z]+\/([1-9]\d*)-[\w.-]+$/);
  return m ? Number(m[1]) : null;
}

// ---- Showing untrusted text ----

const cut = (text) => {
  const chars = Array.from(String(text).replace(/\s+/g, ' ').trim());
  return chars.length > MAX_CELL ? `${chars.slice(0, MAX_CELL - 1).join('')}…` : chars.join('');
};

// PR or issue text as an inline code span: no Markdown, no links. The fence is one backtick longer
// than the longest run inside. In a table cell, a pipe is written \| (GFM reads it even in a span).
function span(text, { inTable = false } = {}) {
  let t = cut(text);
  if (!t) return '(empty)';
  if (inTable) t = t.replace(/\|/g, '\\|');
  const longest = Math.max(0, ...(t.match(/`+/g) || []).map((r) => r.length));
  const fence = '`'.repeat(longest + 1);
  const pad = t.startsWith('`') || t.endsWith('`') || longest ? ' ' : '';
  return `${fence}${pad}${t}${pad}${fence}`;
}

// ---- The verdict ----

const fail = (reason, action) => ({
  conclusion: 'failure',
  title: `fail · ${reason}`,
  summary: `The check failed: ${reason}.\n\n${action}`,
});

// The PR agent-kit's sync keeps open here (agent-kit ADR 0039). A branch name is anyone's to pick, so all
// four facts must hold: the App's login, a real Bot, the sync's branch, and this repo rather than a fork.
function isKitSync(pr) {
  return (
    pr.user?.login === 'ferrarolabs-agent[bot]' &&
    pr.user.type === 'Bot' &&
    pr.head?.ref === 'kit-sync' &&
    Boolean(pr.head.repo?.full_name) &&
    pr.head.repo.full_name === pr.base?.repo?.full_name
  );
}

// What a PR is checked against, before any API call: a neutral skip, an error, or one issue number.
function prTarget(pr, repo) {
  const login = pr.user && pr.user.login;
  if (login === 'dependabot[bot]' && pr.user.type === 'Bot') {
    return {
      verdict: {
        conclusion: 'neutral',
        title: 'skipped · dependabot',
        summary: 'Dependency updates have no issue.',
      },
    };
  }
  if (isKitSync(pr)) {
    return {
      verdict: {
        conclusion: 'neutral',
        title: 'skipped · kit sync',
        summary: "The kit's files are checked in agent-kit; its sync PR has no jamly issue.",
      },
    };
  }
  const linked = linkedIssues(pr.body, repo);
  const how = 'Fix: write `Closes #<n>` for exactly one issue in the PR body.';
  if (!linked.length) return { verdict: fail('no linked issue', how) };
  if (linked.length > 1) return { verdict: fail(`links ${linked.length} issues`, how) };
  const n = linked[0];
  if (branchIssue(pr.head && pr.head.ref) !== n) {
    return {
      verdict: fail(
        `branch does not match <type>/${n}-<slug>`,
        `Fix: open the PR from a branch named \`<type>/${n}-<slug>\`.`,
      ),
    };
  }
  return { issue: n };
}

const example = (id, owner) =>
  `| ${id} | ${owner ? 'what Elia checks, and where' : 'the test name, or what you saw'} | ${owner ? 'owner' : 'pass'} |`;

// One PR against its issue. `issue` is the API's issue object for prTarget's number.
function verdict({ pr, issue, cutoff, now }) {
  if (issue.pull_request)
    return fail(
      `#${issue.number} is a pull request, not an issue`,
      'Fix: link the issue this PR closes.',
    );
  if (issue.state !== 'open')
    return fail(`issue #${issue.number} is closed`, 'Fix: link the open issue this PR closes.');
  const read = `Issue #${issue.number}, read ${now.toISOString()}.`;
  const all = issueIds(issue.body);
  if (!all.length) {
    if (issue.number < cutoff) {
      return {
        conclusion: 'success',
        title: 'pass · issue has no IDs, not gated',
        summary: `The issue predates the check (cutoff #${cutoff}).\n\n${read}`,
      };
    }
    return fail(
      'issue has no IDs',
      `Fix: Elia numbers the issue's lines (\`- **FR1** · …\`).\n\n${read}`,
    );
  }
  const failures = [];
  const actions = new Set();
  const isFeature = issue.type && issue.type.name === 'Feature';
  if (isFeature && !all.some((x) => x.prefix === 'FR' && !x.dropped)) {
    failures.push('- the issue is a Feature with no FR line.');
    actions.add(FIX_ELIA);
  }

  const seen = new Set();
  const active = [];
  const dropped = [];
  for (const x of all) {
    if (seen.has(x.id)) {
      failures.push(`- **${x.id}** appears twice in the issue.`);
      actions.add(FIX_ELIA);
      continue;
    }
    seen.add(x.id);
    if (x.dropped) dropped.push(x.id);
    else if (x.nfrSkeleton) dropped.push(`${x.id} (left as skeleton)`);
    else active.push(x);
  }
  const droppedIds = new Set(all.filter((x) => x.dropped || x.nfrSkeleton).map((x) => x.id));

  const rows = tableRows(pr.body);
  if (rows === null) {
    failures.push(
      '- the PR has no `## Requirements met` table with the columns `ID | Evidence | Result`.',
    );
    actions.add('Fix: add the table to the PR body, one row per ID.');
  }
  const table = rows || [];
  const owners = [];
  for (const x of active) {
    const mine = table.filter((r) => r.id === x.id);
    const owner = x.kinds && x.kinds.includes('owner');
    const show = (msg, row) => {
      failures.push(
        `- **${x.id}** ${msg}. Row: ${row ? span(row.raw) : '(none)'}. Example: ${span(example(x.id, owner))}`,
      );
    };
    if (x.skeleton) {
      failures.push(`- **${x.id}** not written: replace the skeleton in the issue.`);
      actions.add(FIX_ELIA);
      continue;
    }
    if (x.prefix !== 'D' && (!x.kinds || !x.kinds.length)) {
      failures.push(`- **${x.id}**: Verified by must start with test, e2e or owner.`);
      actions.add(FIX_ELIA);
      continue;
    }
    if (!rows) continue;
    if (!mine.length) show('has no row', null);
    else if (mine.length > 1) show(`has ${mine.length} rows`, mine[1]);
    else {
      const r = mine[0];
      if (r.result === 'fail') show('is marked fail', r);
      else if (r.result !== 'pass' && r.result !== 'owner')
        show('needs Result pass, owner or fail', r);
      else if (!r.evidence.replace(/[\s*_`~\-—–]/g, '')) show('has no evidence', r);
      else if (r.result === 'owner' && !owner)
        show('is owner, but its issue line does not say Verified by: owner', r);
      else if (r.result === 'owner') owners.push(x.id);
    }
    if (mine.length) actions.add('Fix: correct the row in the PR body, as in the example.');
    else actions.add('Fix: add the missing rows to the PR body, as in the example.');
  }
  for (const r of table) {
    if (!seen.has(r.id) && !droppedIds.has(r.id)) {
      failures.push(
        `- a row names ${span(r.id)}, which is not an ID of the issue. Row: ${span(r.raw)}`,
      );
      actions.add('Fix: remove the rows for IDs the issue does not have.');
    }
  }

  const ok = failures.length === 0;
  const title = `${ok ? 'pass' : 'fail'} · ${active.length} IDs · ${owners.length} owner · ${dropped.length} dropped`;
  const parts = [`Yours to check: ${owners.length ? owners.join(', ') : 'none'}`];
  if (dropped.length) parts.push(`Dropped: ${dropped.join('; ')}`);
  if (!ok) {
    const shown = failures.slice(0, MAX_FAILURES);
    if (failures.length > MAX_FAILURES)
      shown.push(`- and ${failures.length - MAX_FAILURES} more failures`);
    parts.push(`Failures:\n${shown.join('\n')}\n\n${[...actions].join('\n')}`);
  }
  const lines = active.slice(0, MAX_LISTED).map((x) => {
    const r = table.find((y) => y.id === x.id);
    return `| ${x.id} | ${r ? span(r.result, { inTable: true }) : '—'} | ${r ? span(r.evidence, { inTable: true }) : '—'} |`;
  });
  if (active.length > MAX_LISTED) lines.push(`| and ${active.length - MAX_LISTED} more | | |`);
  parts.push(`| ID | Result | Evidence |\n|---|---|---|\n${lines.join('\n')}`);
  parts.push(read);
  return {
    conclusion: ok ? 'success' : 'failure',
    title,
    summary: capSummary(parts.join('\n\n')),
  };
}

function capSummary(text) {
  if (text.length <= MAX_SUMMARY) return text;
  const at = text.lastIndexOf('\n', MAX_SUMMARY);
  return `${text.slice(0, at > 0 ? at : MAX_SUMMARY)}\n\nsummary truncated`;
}

// A failure the PR didn't cause. `reason` is built by our own code (api.js), never from a response.
function errorVerdict(reason) {
  return fail(reason, FIX_INFRA);
}

// ---- The merge queue (same names and signatures as agent-kit's scripts/review-level/lib.js) ----

// One check for a queue group: fails if any PR fails, failing PRs first.
// Unlike agent-kit's Review level, `neutral` passes on purpose: a dependabot PR has no issue.
function groupVerdict(results) {
  const failed = results.filter((r) => r.verdict.conclusion === 'failure');
  const lines = [...failed, ...results.filter((r) => r.verdict.conclusion !== 'failure')].map(
    (r) => `- #${r.pr}: ${r.verdict.title}`,
  );
  const title = failed.length
    ? `fail · #${failed[0].pr} ${failed[0].verdict.title} (${failed.length} of ${results.length})`
    : `pass · ${results.length} PR${results.length > 1 ? 's' : ''} in the group`;
  return {
    conclusion: failed.length ? 'failure' : 'success',
    title: cut(title),
    summary: `Merge queue group:\n${lines.join('\n')}`,
  };
}

// "gh-readonly-queue/<base>/pr-<n>-<40 hex>" → n, or an error if it isn't a queue branch of the default branch.
function parseQueueBranch(branch, defaultBranch) {
  const esc = String(defaultBranch).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = String(branch).match(
    new RegExp(`^gh-readonly-queue/${esc}/pr-([1-9]\\d{0,6})-[0-9a-f]{40}$`),
  );
  if (!m) throw new Error(`not a merge queue branch of ${defaultBranch}`);
  return Number(m[1]);
}

// The PRs in a queue group, from the first-parent chain of GitHub's merge commits between the
// merge base and the head. Fails closed when the chain doesn't explain itself.
function groupPrs(chain, lastPr) {
  if (!chain.length) throw new Error('queue group unresolved: no merge commit');
  if (chain.length > MAX_GROUP)
    throw new Error(`queue group unresolved: more than ${MAX_GROUP} commits`);
  const prs = chain.map((c) => {
    const m = String(c.message).match(/^Merge pull request #([1-9]\d*) from /);
    if (!m) throw new Error('queue group unresolved: a commit is not a PR merge commit');
    return Number(m[1]);
  });
  if (prs[0] !== lastPr)
    throw new Error('queue group unresolved: the head merges another PR than the branch names');
  return prs.reverse();
}

module.exports = {
  CHECK_NAME,
  CI_WORKFLOW,
  PREFIXES,
  KINDS,
  MAX_CELL,
  MAX_LISTED,
  MAX_FAILURES,
  MAX_SUMMARY,
  MAX_GROUP,
  NFR_SKELETON,
  FIX_INFRA,
  capSummary,
  verifiedBy,
  isSkeleton,
  issueIds,
  tableRows,
  linkedIssues,
  branchIssue,
  span,
  prTarget,
  verdict,
  errorVerdict,
  groupVerdict,
  parseQueueBranch,
  groupPrs,
};
