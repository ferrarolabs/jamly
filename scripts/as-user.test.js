const { describe, it, expect } = require('@jest/globals');

const { childEnv, REQUIRED, PASSED_ON } = require('./as-user');

describe('childEnv', () => {
  const env = {
    ...Object.fromEntries([...REQUIRED, ...PASSED_ON].map((n) => [n, `value-of-${n}`])),
    GH_TOKEN: 'ghp_x',
    AWS_SECRET_ACCESS_KEY: 'aws',
    CLOUDSDK_AUTH_ACCESS_TOKEN: 'gcloud',
    NODE_OPTIONS: '--require /tmp/evil.js',
  };
  const out = childEnv(env, 8081, 1234);

  it('passes the required values, the listed runtime values and the run’s own two', () => {
    expect(Object.keys(out).sort()).toEqual(
      [...REQUIRED, ...PASSED_ON, 'JAMLY_AS_USER_PORT', 'JAMLY_AS_USER_STARTED_AT'].sort(),
    );
    expect(out.JAMLY_AS_USER_PORT).toBe('8081');
    expect(out.JAMLY_AS_USER_STARTED_AT).toBe('1234');
  });

  it.each(['GH_TOKEN', 'AWS_SECRET_ACCESS_KEY', 'CLOUDSDK_AUTH_ACCESS_TOKEN', 'NODE_OPTIONS'])(
    'leaves out %s',
    (name) => expect(out[name]).toBeUndefined(),
  );

  it('skips a listed value the parent does not have', () => {
    expect(childEnv({ PATH: '/bin' }, 1, 2)).toEqual({
      PATH: '/bin',
      JAMLY_AS_USER_PORT: '1',
      JAMLY_AS_USER_STARTED_AT: '2',
    });
  });
});
