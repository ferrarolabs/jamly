const { describe, it, expect } = require('@jest/globals');

const { check } = require('./check-post');

const env = { JAMLY_TEST_EMAIL: 'tester@example.com' };

describe('check-post', () => {
  it('passes plain findings through unchanged', () => {
    const text = 'Finding 1 · R2 · phone · the Save button stays grey';
    expect(check(text, env)).toEqual({ redacted: text, left: [] });
  });

  it('redacts a token the command log already knows', () => {
    const { redacted, left } = check('token=abc123', env);
    expect(redacted).toBe('token=[REDACTED]');
    expect(left).toEqual([]);
  });

  it.each([
    ['signed in as Tester@Example.com', 'the test email'],
    ['GET https://abcd.supabase.co/rest/v1/bands failed', 'a supabase.co address'],
    ['header eyJhbGciOiJIUzI1NiJ9 seen', 'a JWT (eyJ…)'],
    ['key sb_publishable_abcdef', 'a Supabase key (sb_…)'],
  ])('refuses %j', (text, what) => expect(check(text, env).left).toContain(what));
});
