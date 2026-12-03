#!/usr/bin/env node
// Guard for the `use-as-user-pass` agent (.claude/agents/use-as-user-pass.md).
//
// The pass agent uses the app as a user and must never see how the app is built:
// it reads only e2e/ and its brief, writes only under e2e/tmp/, and runs one
// command, `npm run as-user -- e2e/tmp/<run>`.
//
// Claude Code runs this script on every tool call, from .claude/settings.json, and
// it acts only when the hook input's `agent_type` is the pass agent; every other
// agent passes through untouched. It is not in the agent's own frontmatter because
// Claude Code skips frontmatter hooks under `claude -p` and in an untrusted folder,
// and the live probe showed the agent then runs with no guard at all.
//
// For the pass agent it fails closed: an error, bad input or an unknown tool is a
// deny. A hook that exits with any code but 2 lets the call through, so every path
// ends in an explicit decision. Input that can't be parsed is denied for everyone,
// since it can't be told whose it is.
//
// The spec scan is a static check, not a sandbox. A spec is plain Node, so before
// `as-user` runs it, every file in the run folder must import only e2e/fixtures and
// use none of the names that reach the process, the file system or the network.
// What it can't catch stays a written rule in pass-agent.md.

const fs = require('node:fs');
const path = require('node:path');

const PASS_AGENT = 'use-as-user-pass';
const ALLOWED_TOOLS = ['Read', 'Write', 'Glob', 'Grep', 'Bash'];
const READABLE = ['e2e', '.claude/skills/use-as-user/pass-agent.md'];
const WRITABLE = 'e2e/tmp';
const NEVER = ['e2e/tmp/.auth'];
const RUN_COMMAND = /^npm run as-user -- e2e\/tmp\/([A-Za-z0-9_-]+)\/?$/;
const SPEC_EXTENSIONS = /\.(?:[cm]?[jt]sx?)$/;
// Specs import from e2e/fixtures only: `../fixtures` from e2e/tmp/<run>/ is `../../fixtures`.
const FIXTURES_IMPORT = /^(?:\.\.\/)+fixtures(?:\.ts)?$/;
const FORBIDDEN_NAMES = [
  'require',
  'process',
  'child_process',
  'fs',
  'eval',
  'Function',
  'constructor',
  'prototype',
  '__proto__',
  'globalThis',
  'global',
  'module',
  'exports',
  'Reflect',
  'Proxy',
  'Buffer',
  'WebAssembly',
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
];

function deny(reason) {
  return { decision: 'deny', reason };
}
const ALLOW = { decision: 'allow' };

function isInside(child, parent) {
  return child === parent || child.startsWith(parent + path.sep);
}

/**
 * The real path of `p`, symlinks resolved, even if it doesn't exist yet: the
 * nearest existing ancestor is resolved and the rest appended.
 */
function realPath(p) {
  let current = path.resolve(p);
  const rest = [];
  for (;;) {
    try {
      return path.join(fs.realpathSync(current), ...rest);
    } catch {
      const parent = path.dirname(current);
      if (parent === current) return path.resolve(p);
      rest.unshift(path.basename(current));
      current = parent;
    }
  }
}

function checkPath(raw, root, allowed, verb) {
  if (typeof raw !== 'string' || raw === '') return deny(`${verb}: no path given`);
  const real = realPath(path.resolve(root, raw));
  const rootReal = realPath(root);
  for (const never of NEVER) {
    if (isInside(real, path.join(rootReal, never))) {
      return deny(`${verb} ${never}/ is never allowed: it holds the saved session`);
    }
  }
  if (allowed.some((a) => isInside(real, path.join(rootReal, a)))) return ALLOW;
  return deny(`${verb} is allowed only in ${allowed.join(', ')}; not ${raw}`);
}

/** Glob and Grep must name a path, and their patterns may not climb out of it. */
function checkSearch(input, root, tool) {
  if (!input.path) return deny(`${tool} needs a path under e2e/`);
  for (const key of ['pattern', 'glob']) {
    const value = input[key];
    if (typeof value !== 'string') continue;
    if (tool === 'Glob' || key === 'glob') {
      if (value.includes('..') || path.isAbsolute(value) || value.startsWith('~')) {
        return deny(`${tool}: the ${key} may not leave its path (no .., ~ or absolute paths)`);
      }
    }
  }
  return checkPath(input.path, root, READABLE, tool);
}

function filesUnder(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) out.push({ file: full, symlink: true });
    else if (entry.isDirectory()) out.push(...filesUnder(full));
    else out.push({ file: full });
  }
  return out;
}

/** Problems in one spec's source, as short lines. Empty means it passes the scan. */
function scanSource(source) {
  const problems = [];
  const importRe =
    /\b(?:import|export)\b[^'"`;]*?\bfrom\s*(['"`])([^'"`]*)\1|\bimport\s*(['"`])([^'"`]*)\3/g;
  for (const m of source.matchAll(importRe)) {
    const spec = m[2] ?? m[4];
    if (!FIXTURES_IMPORT.test(spec)) problems.push(`imports "${spec}": only e2e/fixtures`);
  }
  if (/\bimport\s*\(/.test(source)) problems.push('dynamic import()');
  for (const name of FORBIDDEN_NAMES) {
    if (new RegExp(`(?<![\\w$])${name}(?![\\w$])`).test(source)) problems.push(`uses ${name}`);
  }
  return problems;
}

function checkRun(command, root) {
  const match = RUN_COMMAND.exec(command);
  if (!match) {
    return deny(
      'the only command allowed is `npm run as-user -- e2e/tmp/<run>`, with nothing else',
    );
  }
  const runDir = path.join(root, WRITABLE, match[1]);
  if (!fs.existsSync(runDir)) return deny(`no run folder e2e/tmp/${match[1]}`);
  const problems = [];
  for (const { file, symlink } of filesUnder(runDir)) {
    const rel = path.relative(root, file);
    if (symlink) problems.push(`${rel}: a symlink`);
    else if (SPEC_EXTENSIONS.test(file)) {
      for (const p of scanSource(fs.readFileSync(file, 'utf8'))) problems.push(`${rel}: ${p}`);
    }
  }
  if (problems.length > 0) {
    return deny(`the spec scan refused the run:\n${problems.join('\n')}`);
  }
  return ALLOW;
}

function decide(event, root) {
  if (!event || typeof event !== 'object') return deny('no hook input');
  if (event.agent_type !== PASS_AGENT) return ALLOW;
  if (typeof root !== 'string' || root === '') return deny('no project directory');
  const { tool_name: tool, tool_input: input } = event;
  if (!ALLOWED_TOOLS.includes(tool))
    return deny(`${tool} is not a tool the pass agent may use`);
  if (!input || typeof input !== 'object') return deny(`${tool}: no tool input`);
  switch (tool) {
    case 'Read':
      return checkPath(input.file_path, root, READABLE, 'Read');
    case 'Write':
      return checkPath(input.file_path, root, [WRITABLE], 'Write');
    case 'Glob':
    case 'Grep':
      return checkSearch(input, root, tool);
    case 'Bash':
      // One run at a time: two runs share port 8081 and the test account's data.
      if (input.run_in_background) return deny('runs go in the foreground, one at a time');
      return typeof input.command === 'string'
        ? checkRun(input.command.trim(), root)
        : deny('Bash: no command');
    default:
      return deny(`${tool}: not handled`);
  }
}

/**
 * How the hook answers. A deny is exit 2 with the reason on stderr, which Claude
 * Code shows the agent. An allow is exit 0 and no output: the call then goes
 * through the session's normal permission rules, deny rules included.
 */
function respond(result) {
  if (result.decision === 'allow') return { code: 0, stderr: '' };
  return { code: 2, stderr: `use-as-user guard: ${result.reason}\n` };
}

function main() {
  const failClosed = (err) => {
    process.stderr.write(
      `use-as-user guard: denied, the guard failed: ${err?.message ?? err}\n`,
    );
    process.exit(2);
  };
  process.on('uncaughtException', failClosed);
  let raw = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => (raw += chunk));
  process.stdin.on('end', () => {
    try {
      const event = JSON.parse(raw);
      const root = process.env.CLAUDE_PROJECT_DIR || event?.cwd;
      const { code, stderr } = respond(decide(event, root));
      if (stderr) process.stderr.write(stderr);
      process.exit(code);
    } catch (err) {
      failClosed(err);
    }
  });
}

if (require.main === module) main();

module.exports = {
  PASS_AGENT,
  decide,
  scanSource,
  realPath,
  respond,
  RUN_COMMAND,
  FORBIDDEN_NAMES,
};
