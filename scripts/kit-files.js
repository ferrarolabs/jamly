/**
 * The files agent-kit's sync owns in this repo, as its lock lists them (D65).
 *
 * They keep agent-kit's formatting and test runner, so jamly's prettier and jest
 * skip them (format.js, jest.config.js) and test-kit.js runs their tests. The
 * sync writes the lock in the same PR as the files, so a new kit file needs no
 * change here.
 *
 * No lock means no kit file yet. A lock that can't be read is an error, never an
 * empty list: that would switch off the kit's tests without a sound.
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const LOCK = '.claude/kit-sync.lock';

function kitFiles(root = ROOT) {
  let text;
  try {
    text = fs.readFileSync(path.join(root, LOCK), 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  let files;
  try {
    files = JSON.parse(text)?.files;
  } catch {
    throw new Error(`${LOCK} is not valid JSON`);
  }
  if (!Array.isArray(files) || !files.every((f) => typeof f === 'string' && f !== '')) {
    throw new Error(`${LOCK} has no "files" list of paths`);
  }
  return files;
}

const kitTests = (root) => kitFiles(root).filter((f) => f.endsWith('.test.js'));

module.exports = { ROOT, kitFiles, kitTests };
