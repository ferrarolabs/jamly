const { describe, it, expect, beforeAll, afterAll } = require('@jest/globals');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { PASS_AGENT, decide, scanSource, FORBIDDEN_NAMES } = require('./use-as-user-guard');

// A throwaway project: e2e/ with a fixtures file, src/, the brief, and a symlink
// from e2e/ out to src/, so path tricks are tried against real files.
let root;
beforeAll(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'guard-')));
  for (const dir of ['e2e/tmp/run1', 'e2e/tmp/.auth', 'src', '.claude/skills/use-as-user']) {
    fs.mkdirSync(path.join(root, dir), { recursive: true });
  }
  fs.writeFileSync(path.join(root, 'e2e/fixtures.ts'), '');
  fs.writeFileSync(path.join(root, 'src/app.ts'), '');
  fs.writeFileSync(path.join(root, '.claude/skills/use-as-user/pass-agent.md'), '');
  fs.writeFileSync(path.join(root, '.claude/skills/use-as-user/SKILL.md'), '');
  fs.symlinkSync(path.join(root, 'src'), path.join(root, 'e2e/link-to-src'));
});
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

const call = (tool_name, tool_input, agent_type = PASS_AGENT) =>
  decide({ agent_type, tool_name, tool_input }, root);
const allowed = (r) => expect(r).toEqual({ decision: 'allow' });
const denied = (r) => expect(r.decision).toBe('deny');

function writeSpec(run, source) {
  const dir = path.join(root, 'e2e/tmp', run);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'a.spec.ts'), source);
}

const CLEAN_SPEC = [
  "import { expect, shot, test, uniqueName, useViewport } from '../../fixtures';",
  "test('R1', async ({ page }) => {",
  "  await page.goto('/');",
  "  await useViewport(page, 'phone');",
  "  await page.route('**/rest/v1/**', (r) => r.abort('internetdisconnected'));",
  "  await expect(page.getByRole('button', { name: 'Save' })).toBeVisible();",
  "  await shot(page, 'band-home');",
  '});',
].join('\n');

describe('other agents', () => {
  it.each([
    ['Bash', { command: 'git push origin dev' }],
    ['Read', { file_path: '/etc/passwd' }],
    ['WebFetch', { url: 'https://example.com' }],
  ])('passes %s through untouched when the caller is not the pass agent', (tool, input) => {
    allowed(call(tool, input, null));
    allowed(call(tool, input, 'Explore'));
  });
});

describe('fails closed for the pass agent', () => {
  it('denies an unknown tool', () => denied(call('Edit', { file_path: 'e2e/x' })));
  it('denies a web tool', () => denied(call('WebFetch', { url: 'https://example.com' })));
  it('denies a call with no input', () => denied(call('Read', undefined)));
  it('denies when there is no project directory', () =>
    denied(decide({ agent_type: PASS_AGENT, tool_name: 'Read', tool_input: {} }, undefined)));
  it('denies no input at all', () => denied(decide(null, root)));
});

describe('Read', () => {
  it.each([
    'e2e/fixtures.ts',
    'e2e/tmp/run1/shots/band-home.png',
    '.claude/skills/use-as-user/pass-agent.md',
  ])('allows %s', (p) => allowed(call('Read', { file_path: path.join(root, p) })));

  it.each([
    ['src/', 'src/app.ts'],
    ['the skill the building agent follows', '.claude/skills/use-as-user/SKILL.md'],
    ['a .. path out of e2e/', 'e2e/../src/app.ts'],
    ['a symlink out of e2e/', 'e2e/link-to-src/app.ts'],
    ['the saved session', 'e2e/tmp/.auth/state.json'],
  ])('denies %s', (_why, p) => denied(call('Read', { file_path: path.join(root, p) })));

  it('denies an absolute path outside the project', () =>
    denied(call('Read', { file_path: '/etc/passwd' })));
  it('denies a relative path that climbs out', () =>
    denied(call('Read', { file_path: '../../etc/passwd' })));
});

describe('Write', () => {
  it('allows a spec under e2e/tmp/', () =>
    allowed(call('Write', { file_path: path.join(root, 'e2e/tmp/run2/new.spec.ts') })));
  it.each([
    ['e2e/ outside tmp/', 'e2e/fixtures.ts'],
    ['src/', 'src/evil.ts'],
    ['a .. path out of tmp/', 'e2e/tmp/../fixtures.ts'],
    ['the saved session', 'e2e/tmp/.auth/state.json'],
  ])('denies %s', (_why, p) => denied(call('Write', { file_path: path.join(root, p) })));
});

describe('Glob and Grep', () => {
  it('allow a search under e2e/', () => {
    allowed(call('Glob', { pattern: '**/*.ts', path: path.join(root, 'e2e') }));
    allowed(call('Grep', { pattern: 'useViewport', path: path.join(root, 'e2e') }));
  });
  it.each(['Glob', 'Grep'])('%s with no path is denied', (tool) =>
    denied(call(tool, { pattern: 'supabase' })),
  );
  it('Grep in src/ is denied', () =>
    denied(call('Grep', { pattern: 'x', path: path.join(root, 'src') })));
  it.each(['../src/**', '/etc/*', '~/x'])('a Glob pattern that leaves its path: %s', (p) =>
    denied(call('Glob', { pattern: p, path: path.join(root, 'e2e') })),
  );
  it('a Grep glob that leaves its path', () =>
    denied(call('Grep', { pattern: 'x', glob: '../src/**', path: path.join(root, 'e2e') })));
});

describe('Bash', () => {
  it('allows the one run command on a clean spec', () => {
    writeSpec('run1', CLEAN_SPEC);
    allowed(call('Bash', { command: 'npm run as-user -- e2e/tmp/run1' }));
    allowed(call('Bash', { command: 'npm run as-user -- e2e/tmp/run1/' }));
  });

  it.each([
    'git log --oneline -1',
    'cat src/app.ts',
    'gh api repos/ferrarolabs/jamly/issues',
    'npm run as-user -- e2e/tmp/run1; git log',
    'npm run as-user -- e2e/tmp/run1 && git log',
    'npm run as-user -- e2e/tmp/run1 | tee x',
    'npm run as-user -- e2e/tmp/run1 & git log',
    'npm run as-user -- e2e/tmp/run1 > out.txt',
    'npm run as-user -- e2e/tmp/$RUN',
    'npm run as-user -- e2e/tmp/$(whoami)',
    'npm run as-user -- e2e/tmp/`whoami`',
    'npm run as-user -- e2e/tmp/run1\ngit log',
    'npm run as-user -- e2e/tmp/../../src',
    'npm run as-user -- e2e/example.spec.ts',
    'npm run as-user -- e2e/tmp/run1 e2e/tmp/run2',
  ])('denies %j', (command) => denied(call('Bash', { command })));

  it('denies a run in the background', () => {
    writeSpec('run1', CLEAN_SPEC);
    denied(
      call('Bash', { command: 'npm run as-user -- e2e/tmp/run1', run_in_background: true }),
    );
  });

  it('denies a run folder that does not exist', () =>
    denied(call('Bash', { command: 'npm run as-user -- e2e/tmp/nope' })));

  it('denies a run whose spec fails the scan, naming the file', () => {
    writeSpec('bad', "import { execSync } from 'node:child_process';\n" + CLEAN_SPEC);
    const r = call('Bash', { command: 'npm run as-user -- e2e/tmp/bad' });
    denied(r);
    expect(r.reason).toContain('e2e/tmp/bad/a.spec.ts');
  });

  it('denies a run folder holding a symlink', () => {
    writeSpec('linked', CLEAN_SPEC);
    fs.symlinkSync(path.join(root, 'src'), path.join(root, 'e2e/tmp/linked/src'));
    denied(call('Bash', { command: 'npm run as-user -- e2e/tmp/linked' }));
  });
});

describe('spec scan', () => {
  it('passes a spec that imports only the fixtures', () =>
    expect(scanSource(CLEAN_SPEC)).toEqual([]));

  it.each([
    ["import fs from 'node:fs';", 'imports "node:fs"'],
    ["import { x } from '../../names';", 'imports "../../names"'],
    ["import { x } from '@playwright/test';", 'imports "@playwright/test"'],
    ["export { x } from './other';", 'imports "./other"'],
    ["import './side-effect';", 'imports "./side-effect"'],
    ["const m = await import('node:fs');", 'dynamic import()'],
  ])('refuses %j', (line, problem) => expect(scanSource(line).join('\n')).toContain(problem));

  // One case per forbidden name, so dropping any name from the list turns one red.
  it.each(FORBIDDEN_NAMES)('refuses a spec that uses %s', (name) =>
    expect(scanSource(`const a = ${name};`)).toContain(`uses ${name}`),
  );

  it('does not refuse a name inside a longer word', () =>
    expect(scanSource("await page.getByText('profession offset fetching');")).toEqual([]));
});

describe('the script, as Claude Code runs it', () => {
  const script = require.resolve('./use-as-user-guard');
  const run = (input) =>
    spawnSync('node', [script], {
      input,
      encoding: 'utf8',
      env: { ...process.env, CLAUDE_PROJECT_DIR: root },
    });

  it('exits 0 with no output for another agent', () => {
    const r = run(JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'git log' } }));
    expect(r.status).toBe(0);
    expect(r.stdout + r.stderr).toBe('');
  });

  it('exits 2 with the reason on stderr for a denied call', () => {
    const r = run(
      JSON.stringify({
        agent_type: PASS_AGENT,
        tool_name: 'Bash',
        tool_input: { command: 'ls' },
      }),
    );
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('use-as-user guard:');
  });

  it('exits 2 on input it cannot parse', () => {
    const r = run('not json');
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('the guard failed');
  });
});
