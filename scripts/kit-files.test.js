const { afterEach, beforeEach, describe, expect, it } = require('@jest/globals');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { ROOT, kitFiles, kitTests } = require('./kit-files');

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

describe('the linter', () => {
  // ESLint's own answer, asked outside jest: its loader needs real dynamic imports.
  const ignored = (files) => {
    const code = `const { ESLint } = require('eslint');
      const e = new ESLint();
      Promise.all(${JSON.stringify(files)}.map((f) => e.isPathIgnored(f))).then((r) => console.log(JSON.stringify(r)));`;
    return JSON.parse(
      execFileSync(process.execPath, ['-e', code], { cwd: ROOT, encoding: 'utf8' }),
    );
  };

  it("skips the kit's scripts and still checks jamly's own", () => {
    const kit = kitFiles().filter((f) => f.endsWith('.js'));
    const own = ['scripts/kit-files.js', 'scripts/format.js', 'eslint.config.js'];
    expect(kit.length).toBeGreaterThan(0);
    expect(ignored([...kit, ...own])).toEqual([
      ...kit.map(() => true),
      ...own.map(() => false),
    ]);
  });
});
