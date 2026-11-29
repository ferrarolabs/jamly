import { uniqueName } from '../names';

describe('uniqueName', () => {
  const originalTz = process.env.TZ;
  afterEach(() => {
    process.env.TZ = originalTz;
  });

  it('is agent-<UTC timestamp>-<what>, in UTC whatever the local zone', () => {
    process.env.TZ = 'Asia/Kolkata';
    const at = Date.UTC(2031, 0, 2, 3, 4, 5, 6);
    expect(uniqueName('band', () => at)).toBe('agent-20310102T030405006-band');
  });

  it('matches the format', () => {
    expect(uniqueName('band')).toMatch(/^agent-\d{8}T\d{9}-band$/);
  });

  it('differs on every call, even in the same millisecond', () => {
    const frozen = () => Date.UTC(2032, 5, 6, 7, 8, 9, 10);
    const first = uniqueName('band', frozen);
    const second = uniqueName('band', frozen);
    expect(second).not.toBe(first);
    expect(second).toBe('agent-20320606T070809011-band');
  });
});
