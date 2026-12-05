/** @jest-environment node */
// R8: the workflow's guard rails, checked on its text (no YAML library in the repo).
// Each rule is a function of the file's text. A table of broken copies, kept here, shows each
// rule failing on a breach, so a later change that weakens a rule is caught by its own test.
const { describe, it, expect } = require('@jest/globals');
const fs = require('fs');
const path = require('path');

const lib = require('./lib');

const ROOT = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const WF = read('.github/workflows/requirements.yml');
const code = (text) =>
  text
    .split('\n')
    .filter((l) => !l.trim().startsWith('#'))
    .join('\n');
// One job's block: from "  <name>:" to the next job or the end.
const job = (text, name) =>
  (code(text).match(new RegExp(`^ {2}${name}:\\n((?: {4}.*\\n?|\\s*\\n)+)`, 'm')) || [])[1] ||
  '';
// One step's block in a job, by its name.
const step = (jobText, name) =>
  (jobText.match(new RegExp(`- name: ${name}[^\\n]*\\n((?: {8}.*\\n?)+)`)) || [])[0] || '';
const jobPermissions = (jobText) =>
  ((jobText.match(/^ {4}permissions:\n((?: {6}.+\n)+)/m) || [])[1] || '')
    .trim()
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .sort();

const RULES = {
  'triggers: pull_request_target on dev with five types, issues edited, workflow_run of CI on the queue':
    (t) => {
      const c = code(t);
      const on = c.split(/^on:\s*$/m)[1].split(/^\S/m)[0];
      return (
        JSON.stringify([...on.matchAll(/^ {2}(\w+):/gm)].map((m) => m[1])) ===
          '["pull_request_target","issues","workflow_run"]' &&
        /pull_request_target:\n\s+branches: \[dev\]\n\s+types: \[opened, edited, synchronize, reopened, ready_for_review\]/.test(
          on,
        ) &&
        /issues:\n\s+types: \[edited\]/.test(on) &&
        new RegExp(`workflows: \\[${lib.CI_WORKFLOW}\\]`).test(on) &&
        /branches: \['gh-readonly-queue\/\*\*'\]/.test(on)
      );
    },
  'workflow_run only for a merge_group run of this repo': (t) =>
    job(t, 'compute').includes("github.event.workflow_run.event == 'merge_group'") &&
    job(t, 'compute').includes(
      'github.event.workflow_run.head_repository.full_name == github.repository',
    ),
  'issues only for an open issue whose body changed': (t) =>
    job(t, 'compute').includes("github.event.issue.state == 'open'") &&
    job(t, 'compute').includes('github.event.changes.body'),
  'permissions: none at the top': (t) => /^permissions: \{\}$/m.test(code(t)),
  'compute reads contents, issues and pull requests, nothing else': (t) =>
    JSON.stringify(jobPermissions(job(t, 'compute'))) ===
    JSON.stringify(['contents: read', 'issues: read', 'pull-requests: read']),
  'post reads contents only': (t) =>
    JSON.stringify(jobPermissions(job(t, 'post'))) === JSON.stringify(['contents: read']),
  'both jobs check out only the default branch script, keeping no credentials': (t) =>
    ['compute', 'post'].every((j) => {
      const s = step(job(t, j), "check out dev's script only");
      return (
        s.includes('ref: ${{ github.event.repository.default_branch }}') &&
        s.includes('persist-credentials: false') &&
        /sparse-checkout: \|\n\s+scripts\/requirements\/\n?$/.test(s)
      );
    }),
  "no step checks out or runs the PR's ref or SHA": (t) =>
    !/head\.(sha|ref)|pull_request\.head|refs\/pull|github\.head_ref/.test(code(t)),
  'no ${{ }} inside run:, so no event, needs or step output text is interpreted by the shell': (
    t,
  ) => {
    const runs = [...code(t).matchAll(/^\s+run:\s*(.+)$/gm)].map((m) => m[1]);
    return (
      JSON.stringify(runs) ===
        JSON.stringify([
          'node scripts/requirements/compute.js',
          'node scripts/requirements/post.js',
        ]) && !/run: [|>]/.test(code(t))
    );
  },
  'the key only in the mint step, the App token only in the post step': (t) => {
    const post = job(t, 'post');
    const mint = step(post, 'mint the App token');
    const poster = step(post, 'post the check');
    const c = code(t);
    return (
      (c.match(/secrets\.REVIEW_LEVEL_APP_KEY/g) || []).length === 1 &&
      mint.includes('secrets.REVIEW_LEVEL_APP_KEY') &&
      (c.match(/steps\.app\.outputs\.token/g) || []).length === 1 &&
      poster.includes('steps.app.outputs.token') &&
      (c.match(/actions\/create-github-app-token@/g) || []).length === 1 &&
      JSON.stringify(
        [...c.matchAll(/^\s+(permission-[\w-]+):\s*(\S+)/gm)].map((m) => `${m[1]}: ${m[2]}`),
      ) === JSON.stringify(['permission-checks: write'])
    );
  },
  'the environment only on post': (t) =>
    (code(t).match(/environment:/g) || []).length === 1 &&
    /^ {4}environment: requirements$/m.test(job(t, 'post')),
  'post runs only after compute, and only when there is something to post': (t) =>
    /^ {4}needs: compute$/m.test(job(t, 'post')) &&
    /^ {4}if: needs\.compute\.outputs\.count != '0'$/m.test(job(t, 'post')),
  'no always() and no continue-on-error anywhere': (t) =>
    !/always\(\)|continue-on-error|failure\(\)/.test(code(t)),
  'concurrency per PR, issue or SHA; only PR events cancel': (t) =>
    code(t).includes(
      'group: requirements-${{ github.event.pull_request.number || github.event.issue.number || github.event.workflow_run.head_sha }}',
    ) &&
    code(t).includes("cancel-in-progress: ${{ github.event_name == 'pull_request_target' }}"),
  'timeouts: compute 2 minutes, post 1': (t) =>
    /^ {4}timeout-minutes: 2$/m.test(job(t, 'compute')) &&
    /^ {4}timeout-minutes: 1$/m.test(job(t, 'post')),
  'every action is pinned to a full commit SHA': (t) => {
    const uses = [...code(t).matchAll(/uses:\s*(\S+)/g)].map((m) => m[1]);
    return uses.length === 5 && uses.every((u) => /@[0-9a-f]{40}$/.test(u));
  },
  'no job is named like the check': (t) =>
    [...code(t).matchAll(/^ {4}name:\s*(.+)$/gm)].every(
      (m) => m[1].trim().toLowerCase() !== lib.CHECK_NAME.toLowerCase(),
    ),
};

// One breach per rule. Each must change the text and break its rule.
const BREAKS = [
  [
    'triggers: pull_request_target on dev with five types, issues edited, workflow_run of CI on the queue',
    (t) => t.replace("    branches: ['gh-readonly-queue/**']\n", ''),
  ],
  [
    'triggers: pull_request_target on dev with five types, issues edited, workflow_run of CI on the queue',
    (t) =>
      t.replace('  issues:\n    types: [edited]\n', '  issues:\n    types: [edited, opened]\n'),
  ],
  [
    'workflow_run only for a merge_group run of this repo',
    (t) =>
      t.replace(
        '\n        && github.event.workflow_run.head_repository.full_name == github.repository',
        '',
      ),
  ],
  [
    'workflow_run only for a merge_group run of this repo',
    (t) => t.replace("\n        && github.event.workflow_run.event == 'merge_group'", ''),
  ],
  [
    'issues only for an open issue whose body changed',
    (t) => t.replace('\n        && github.event.changes.body', ''),
  ],
  [
    'permissions: none at the top',
    (t) => t.replace('permissions: {}', 'permissions: read-all'),
  ],
  [
    'compute reads contents, issues and pull requests, nothing else',
    (t) => t.replace('      pull-requests: read\n', '      pull-requests: write\n'),
  ],
  [
    'post reads contents only',
    (t) =>
      t.replace(
        '    permissions:\n      contents: read\n    steps:',
        '    permissions:\n      contents: read\n      checks: write\n    steps:',
      ),
  ],
  [
    'both jobs check out only the default branch script, keeping no credentials',
    (t) => t.replace(/persist-credentials: false/, 'persist-credentials: true'),
  ],
  [
    'both jobs check out only the default branch script, keeping no credentials',
    (t) => t.replace(/            scripts\/requirements\/\n/, '            scripts/\n'),
  ],
  [
    "no step checks out or runs the PR's ref or SHA",
    (t) =>
      t.replace(
        /ref: \$\{\{ github\.event\.repository\.default_branch \}\}/,
        'ref: ${{ github.event.pull_request.head.sha }}',
      ),
  ],
  [
    'no ${{ }} inside run:, so no event, needs or step output text is interpreted by the shell',
    (t) =>
      t.replace(
        'run: node scripts/requirements/post.js',
        'run: node scripts/requirements/post.js ${{ needs.compute.outputs.count }}',
      ),
  ],
  [
    'no ${{ }} inside run:, so no event, needs or step output text is interpreted by the shell',
    (t) =>
      t.replace(
        'run: node scripts/requirements/compute.js',
        'run: echo "${{ github.event.pull_request.title }}"',
      ),
  ],
  [
    'the key only in the mint step, the App token only in the post step',
    (t) =>
      t.replace(
        '          READ_TOKEN: ${{ github.token }}',
        '          READ_TOKEN: ${{ github.token }}\n          KEY: ${{ secrets.REVIEW_LEVEL_APP_KEY }}',
      ),
  ],
  [
    'the key only in the mint step, the App token only in the post step',
    (t) =>
      t.replace(
        'permission-checks: write',
        'permission-checks: write\n          permission-contents: write',
      ),
  ],
  [
    'the environment only on post',
    (t) =>
      t.replace(
        '    timeout-minutes: 2\n',
        '    timeout-minutes: 2\n    environment: requirements\n',
      ),
  ],
  [
    'post runs only after compute, and only when there is something to post',
    (t) => t.replace("    if: needs.compute.outputs.count != '0'\n", ''),
  ],
  [
    'no always() and no continue-on-error anywhere',
    (t) => t.replace('        id: app\n', '        id: app\n        continue-on-error: true\n'),
  ],
  [
    'no always() and no continue-on-error anywhere',
    (t) =>
      t.replace(
        "    if: needs.compute.outputs.count != '0'",
        "    if: always() && needs.compute.outputs.count != '0'",
      ),
  ],
  [
    'concurrency per PR, issue or SHA; only PR events cancel',
    (t) =>
      t.replace(
        "cancel-in-progress: ${{ github.event_name == 'pull_request_target' }}",
        'cancel-in-progress: true',
      ),
  ],
  [
    'concurrency per PR, issue or SHA; only PR events cancel',
    (t) => t.replace(' || github.event.issue.number', ''),
  ],
  ['timeouts: compute 2 minutes, post 1', (t) => t.replace('    timeout-minutes: 1\n', '')],
  [
    'every action is pinned to a full commit SHA',
    (t) => t.replace(/actions\/upload-artifact@[0-9a-f]{40}/, 'actions/upload-artifact@v7'),
  ],
  [
    'no job is named like the check',
    (t) => t.replace('    name: post requirements check', '    name: Requirements'),
  ],
];

describe('R8: the workflow', () => {
  it.each(Object.keys(RULES))('holds: %s', (name) => {
    expect(RULES[name](WF)).toBe(true);
  });

  it.each(BREAKS.map(([name, edit], i) => [`${i + 1}. ${name}`, name, edit]))(
    'a broken copy fails: %s',
    (_label, name, edit) => {
      const broken = edit(WF);
      expect(broken).not.toBe(WF);
      expect(RULES[name](broken)).toBe(false);
    },
  );

  it('every rule has at least one broken copy', () => {
    expect(new Set(BREAKS.map(([name]) => name))).toEqual(new Set(Object.keys(RULES)));
  });

  it('workflow_run names CI exactly as ci.yml does', () => {
    expect(
      read('.github/workflows/ci.yml')
        .match(/^name:\s*(.+)$/m)[1]
        .trim(),
    ).toBe(lib.CI_WORKFLOW);
  });
});
