import { MAX_VIEWPORTS, validateViewports, viewport, viewportFile } from '../viewports';

const ok = {
  primary: 'a',
  viewports: [
    { name: 'a', width: 10, height: 20 },
    { name: 'b', width: 30, height: 40 },
  ],
};

describe('validateViewports', () => {
  it('accepts a well-formed file', () => {
    expect(validateViewports(ok)).toEqual(ok);
  });

  it('rejects an unknown primary', () => {
    expect(() => validateViewports({ ...ok, primary: 'z' })).toThrow(/primary "z"/);
  });

  it('rejects a duplicate name', () => {
    const viewports = [...ok.viewports, { name: 'a', width: 1, height: 1 }];
    expect(() => validateViewports({ ...ok, viewports })).toThrow(/duplicate name "a"/);
  });

  it.each([
    ['a missing height', { name: 'a', width: 10 }],
    ['a zero width', { name: 'a', width: 0, height: 10 }],
    ['a fractional size', { name: 'a', width: 10.5, height: 10 }],
  ])('rejects %s', (_label, entry) => {
    expect(() => validateViewports({ primary: 'a', viewports: [entry] })).toThrow(
      /positive whole/,
    );
  });

  it('rejects a missing name', () => {
    expect(() =>
      validateViewports({ primary: 'a', viewports: [{ width: 1, height: 1 }] }),
    ).toThrow(/no name/);
  });

  it(`rejects more than ${MAX_VIEWPORTS} viewports`, () => {
    const viewports = Array.from({ length: MAX_VIEWPORTS + 1 }, (_, i) => ({
      name: `v${i}`,
      width: 1,
      height: 1,
    }));
    expect(() => validateViewports({ primary: 'v0', viewports })).toThrow(/at most/);
  });
});

describe('viewport', () => {
  it('throws on an unknown name, listing the known ones', () => {
    expect(() => viewport('watch')).toThrow(
      'Unknown viewport "watch". Known: phone, tablet-portrait, tablet-landscape, desktop-small, desktop-fhd, tv-4k',
    );
  });
});

describe('.claude/use-as-user.json', () => {
  it('declares the six viewports, with the phone as primary', () => {
    expect(viewportFile.primary).toBe('phone');
    expect(viewportFile.viewports).toEqual([
      { name: 'phone', width: 390, height: 844 },
      { name: 'tablet-portrait', width: 820, height: 1180 },
      { name: 'tablet-landscape', width: 1180, height: 820 },
      { name: 'desktop-small', width: 1366, height: 768 },
      { name: 'desktop-fhd', width: 1920, height: 1080 },
      { name: 'tv-4k', width: 3840, height: 2160 },
    ]);
  });
});
