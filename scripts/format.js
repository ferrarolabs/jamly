#!/usr/bin/env node
/** `npm run format` and `format:check`: prettier on every file but the kit's (kit-files.js). */
const { spawnSync } = require('node:child_process');

const { ROOT, kitFiles } = require('./kit-files');

const mode = process.argv[2];
if (mode !== '--check' && mode !== '--write') {
  console.error('usage: node scripts/format.js --check|--write');
  process.exit(2);
}
const args = [mode, '**/*.{ts,tsx,js,json,md}', ...kitFiles().map((f) => `!${f}`)];
const prettier = require.resolve('prettier/bin/prettier.cjs');
const { status } = spawnSync(process.execPath, [prettier, ...args], {
  cwd: ROOT,
  stdio: 'inherit',
});
process.exit(status ?? 1);
