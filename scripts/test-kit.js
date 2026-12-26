#!/usr/bin/env node
/** `npm test` runs this after jest: the kit's own tests, written for `node --test` (kit-files.js). */
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const { ROOT, kitTests } = require('./kit-files');

const tests = kitTests();
const missing = tests.filter((f) => !fs.existsSync(path.join(ROOT, f)));
if (missing.length > 0) {
  console.error(`kit tests in the lock but not on disk: ${missing.join(', ')}`);
  process.exit(1);
}
if (tests.length > 0) {
  const { status } = spawnSync(process.execPath, ['--test', ...tests], {
    cwd: ROOT,
    stdio: 'inherit',
  });
  process.exit(status ?? 1);
}
