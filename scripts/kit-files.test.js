const { afterEach, beforeEach, describe, expect, it } = require('@jest/globals');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { kitFiles, kitTests } = require('./kit-files');

let root;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-files-'));
  fs.mkdirSync(path.join(root, '.claude'));
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));
const lock = (text) => fs.writeFileSync(path.join(root, '.claude/kit-sync.lock'), text);

describe('kitFiles', () => {
  it('is empty before the first sync', () => expect(kitFiles(root)).toEqual([]));

  it('lists what the lock lists, tests apart', () => {
    lock('{"kit":"abc","files":["a.md","scripts/b.test.js"],"settings":{}}');
    expect(kitFiles(root)).toEqual(['a.md', 'scripts/b.test.js']);
    expect(kitTests(root)).toEqual(['scripts/b.test.js']);
  });

  it('accepts an empty list', () => {
    lock('{"files":[]}');
    expect(kitFiles(root)).toEqual([]);
  });

  it.each([
    ['broken JSON', '{"files":[', /kit-sync\.lock is not valid JSON/],
    ['no list', '{"kit":"abc"}', /kit-sync\.lock has no "files"/],
    ['a list that holds no paths', '{"files":[1]}', /kit-sync\.lock has no "files"/],
    ['null', 'null', /kit-sync\.lock has no "files"/],
  ])('stops on %s, naming the lock', (_name, text, message) => {
    lock(text);
    expect(() => kitFiles(root)).toThrow(message);
  });
});
