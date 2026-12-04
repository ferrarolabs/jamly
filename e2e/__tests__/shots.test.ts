import { shotPath } from '../shots';

describe('shotPath', () => {
  const tmp = '/repo/e2e/tmp';

  it('puts a pass spec’s shots in its run folder', () => {
    expect(shotPath(tmp, '/repo/e2e/tmp/pass-1/r1.spec.ts', 'band-home')).toBe(
      '/repo/e2e/tmp/pass-1/shots/band-home.png',
    );
  });

  it('keeps the run folder for a spec one level deeper', () => {
    expect(shotPath(tmp, '/repo/e2e/tmp/pass-1/cases/r1.spec.ts', 'x')).toBe(
      '/repo/e2e/tmp/pass-1/shots/x.png',
    );
  });

  it('sends a committed spec’s shots to tmp/screenshots', () => {
    expect(shotPath(tmp, '/repo/e2e/example.spec.ts', 'x')).toBe(
      '/repo/e2e/tmp/screenshots/x.png',
    );
  });

  it('turns anything but letters, digits, - and _ into -', () => {
    expect(shotPath(tmp, '/repo/e2e/tmp/p/a.spec.ts', '../R1 phone/edit')).toBe(
      '/repo/e2e/tmp/p/shots/-R1-phone-edit.png',
    );
  });
});
