import type { Page } from '@playwright/test';

export type Failure = 'offline' | 'server-error';

/**
 * Make every request that matches `urlPattern` fail from now on: `offline` as with
 * no network, `server-error` with a 500. Other requests go through.
 */
export async function failRequest(
  page: Pick<Page, 'route'>,
  urlPattern: string | RegExp,
  kind: Failure,
): Promise<void> {
  if (kind !== 'offline' && kind !== 'server-error') {
    throw new Error(`failRequest: unknown kind "${String(kind)}", use offline or server-error`);
  }
  await page.route(urlPattern, (route) =>
    kind === 'offline' ? route.abort('internetdisconnected') : route.fulfill({ status: 500 }),
  );
}
