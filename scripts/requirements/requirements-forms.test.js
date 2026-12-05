/** @jest-environment node */
// R5 and R10: the issue forms, as GitHub renders them, parse to their IDs; a real body too.
const { describe, it, expect } = require('@jest/globals');
const fs = require('fs');
const path = require('path');

const lib = require('./lib');
const { formFields, formBody } = require('./test-support');

const ROOT = path.join(__dirname, '..', '..');
const form = (name) =>
  fs.readFileSync(path.join(ROOT, '.github', 'ISSUE_TEMPLATE', name), 'utf8');
const NOW = new Date('2026-12-05T10:00:00Z');

describe('the form reader', () => {
  it('reads labels and value blocks, and renders an empty field as _No response_', () => {
    const yaml = [
      'body:',
      '  - type: markdown',
      '    attributes:',
      '      value: |',
      '        Intro, not a field.',
      '  - type: textarea',
      '    attributes:',
      '      label: "Done when"',
      '      value: |',
      '        - **D1** · …',
      '        - **D2** · …',
      '  - type: textarea',
      '    attributes:',
      '      label: Out of scope',
    ].join('\n');
    expect(formFields(yaml).map((f) => f.label)).toEqual(['Done when', 'Out of scope']);
    expect(formBody(yaml)).toBe(
      '### Done when\n\n- **D1** · …\n- **D2** · …\n\n### Out of scope\n\n_No response_',
    );
  });
});

describe('R10: feature.yml', () => {
  const fields = formFields(form('feature.yml'));
  const byLabel = (l) => fields.find((f) => f.label === l);

  it('has FR (required), NFR and Done when (required), each prefilled with its skeleton', () => {
    expect(byLabel('Functional requirements').value).toMatch(/^- \*\*FR1\*\* · /);
    expect(byLabel('Non-functional requirements').value).toBe(
      `- **NFR1** · ${lib.NFR_SKELETON}\n`,
    );
    expect(byLabel('Done when').value).toMatch(/^- \*\*D1\*\* · /);
    const text = form('feature.yml');
    for (const id of ['functional', 'done-when']) {
      expect(text).toMatch(new RegExp(`id: ${id}\\n[\\s\\S]*?required: true`));
    }
  });

  it('no longer has Acceptance criteria, Test cases or the device section', () => {
    const labels = fields.map((f) => f.label);
    expect(labels).not.toContain('Acceptance criteria');
    expect(labels).not.toContain('Test cases');
    expect(labels).not.toContain('What Elia checks on a real device');
  });

  it('an untouched form parses to FR1, NFR1 and D1, all still skeletons', () => {
    const ids = lib.issueIds(formBody(form('feature.yml')));
    expect(ids.map((x) => [x.id, x.skeleton])).toEqual([
      ['FR1', true],
      ['NFR1', true],
      ['D1', true],
    ]);
  });

  it('an untouched form fails as not written, with the NFR line dropped (CRLF too)', () => {
    for (const crlf of [false, true]) {
      const issue = {
        number: 60,
        state: 'open',
        type: { name: 'Feature' },
        body: formBody(form('feature.yml'), { crlf }),
      };
      const pr = {
        body: 'Closes #60\n\n## Requirements met\n| ID | Evidence | Result |\n|---|---|---|\n| FR1 | a | pass |\n| D1 | b | pass |',
      };
      const v = lib.verdict({ pr, issue, cutoff: 48, now: NOW });
      expect(v.conclusion).toBe('failure');
      expect(v.summary).toMatch(/\*\*FR1\*\* not written/);
      expect(v.summary).toMatch(/\*\*D1\*\* not written/);
      expect(v.summary).toMatch(/^Dropped: NFR1 \(left as skeleton\)$/m);
    }
  });

  it('a filled form passes with a full table', () => {
    const body = formBody(form('feature.yml'))
      .replace(
        `- **NFR1** · ${lib.NFR_SKELETON}`,
        '- **NFR1** · Given the phone is offline When I open the setlist Then it shows · Verified by: owner — airplane mode on an iPhone',
      )
      .replace(
        /- \*\*FR1\*\* · .*/,
        '- **FR1** · Given a band When I save Then the roster shows it · Verified by: test — roster.test.tsx',
      )
      .replace('- **D1** · …', '- **D1** · The roster test runs green in CI');
    const issue = { number: 60, state: 'open', type: { name: 'Feature' }, body };
    const pr = {
      body: [
        'Closes #60',
        '## Requirements met',
        '| ID | Evidence | Result |',
        '|---|---|---|',
        '| NFR1 | airplane mode, iPhone 15 | owner |',
        '| FR1 | `roster.test.tsx` › saves | pass |',
        '| D1 | CI run green | pass |',
      ].join('\n'),
    };
    const v = lib.verdict({ pr, issue, cutoff: 48, now: NOW });
    expect(v).toMatchObject({
      conclusion: 'success',
      title: 'pass · 3 IDs · 1 owner · 0 dropped',
    });
  });
});

describe('R10: bug.yml', () => {
  it('has Done when in place of Fixed when, prefilled with D1', () => {
    const fields = formFields(form('bug.yml'));
    expect(fields.map((f) => f.label)).not.toContain('Fixed when');
    expect(fields.find((f) => f.label === 'Done when').value).toMatch(/^- \*\*D1\*\* · /);
    expect(lib.issueIds(formBody(form('bug.yml'))).map((x) => [x.id, x.skeleton])).toEqual([
      ['D1', true],
    ]);
  });
});

describe('R5: a real body', () => {
  // Issue 46 as GitHub stored it, written with the old bug form: `##` headings, no IDs.
  const body = fs.readFileSync(
    path.join(__dirname, 'fixtures', 'issue-46-old-bug-form.txt'),
    'utf8',
  );

  it('has no IDs, so it passes below the cutoff and is not gated', () => {
    expect(lib.issueIds(body)).toEqual([]);
    const v = lib.verdict({
      pr: { body: '' },
      issue: { number: 46, state: 'open', body },
      cutoff: 48,
      now: NOW,
    });
    expect(v.title).toBe('pass · issue has no IDs, not gated');
  });
});
