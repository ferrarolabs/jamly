import { chromium, type FullConfig, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

import { AUTH_STATE, BASE_URL, LOAD_BUDGET_MS, SIGN_IN_MS, STARTED_AT, TMP_DIR } from './paths';
import { primaryViewport } from './viewports';

/**
 * Signs in once per run, through the sign-in screen, as the test account, and
 * saves the session for every spec. Every failure says what failed; none says
 * the email or the password.
 */

const FAILURE_SHOT = path.join(TMP_DIR, 'sign-in-failure.png');
const SESSION_KEY = 'jamly-auth-session';

function seconds(ms: number): string {
  return `${Math.round(ms / 1000)} s`;
}

async function fail(page: Page, message: string): Promise<never> {
  await page.screenshot({ path: FAILURE_SHOT }).catch(() => undefined);
  throw new Error(`${message}\n  Screenshot: ${path.relative(process.cwd(), FAILURE_SHOT)}`);
}

/** Lines of visible text, to tell which messages appeared after pressing Sign in. */
async function visibleLines(page: Page): Promise<string[]> {
  const text = await page.locator('body').innerText();
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
}

/** How many bands the test account is in: leftovers grow with every run (ADR-0009). */
async function logBandCount(page: Page): Promise<void> {
  const raw = await page.evaluate((key) => localStorage.getItem(key), SESSION_KEY);
  const session = raw
    ? (JSON.parse(raw) as { access_token?: string; user?: { id?: string } })
    : null;
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (!session?.access_token || !session.user?.id || !url || !key) {
    console.log('as-user: band count unknown (no session to read it with)');
    return;
  }
  // A read as the test account, so RLS limits it to that account's own rows.
  const res = await page.request.get(
    `${url}/rest/v1/band_members?select=band_id&user_id=eq.${session.user.id}`,
    {
      headers: {
        apikey: key,
        Authorization: `Bearer ${session.access_token}`,
        Prefer: 'count=exact',
        Range: '0-0',
      },
    },
  );
  const total = res.headers()['content-range']?.split('/')[1];
  console.log(`as-user: the test account is in ${total ?? 'an unknown number of'} band(s)`);
}

export default async function globalSetup(_config: FullConfig): Promise<void> {
  const email = process.env.JAMLY_TEST_EMAIL ?? '';
  const password = process.env.JAMLY_TEST_PASSWORD ?? '';
  fs.mkdirSync(path.dirname(AUTH_STATE), { recursive: true });

  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({
      viewport: { width: primaryViewport.width, height: primaryViewport.height },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();

    // The web server answers before the bundle is built: wait for the app itself.
    const left = Math.max(LOAD_BUDGET_MS - (Date.now() - STARTED_AT), 5_000);
    await page.goto(BASE_URL, { timeout: left });
    const signIn = page.getByRole('button', { name: 'Sign in', exact: true });
    try {
      await signIn.waitFor({
        timeout: Math.max(LOAD_BUDGET_MS - (Date.now() - STARTED_AT), 5_000),
      });
    } catch {
      await fail(page, `as-user: the app did not load in ${seconds(Date.now() - STARTED_AT)}`);
    }
    console.log(`as-user: served after ${seconds(Date.now() - STARTED_AT)}`);

    await page.getByRole('textbox', { name: 'Email' }).fill(email);
    await page.getByRole('textbox', { name: 'Password' }).fill(password);
    const before = new Set(await visibleLines(page));
    const pressedAt = Date.now();
    await signIn.click();

    const subtitle = page.getByText('Sign in to get to your band.');
    const deadline = pressedAt + SIGN_IN_MS;
    let lastNew: string[] = [];
    while (Date.now() < deadline) {
      if (!(await subtitle.isVisible())) break;
      const now = await visibleLines(page);
      lastNew = now.filter((l) => !before.has(l) && l !== 'Signing in…');
      const stillSigningIn = now.includes('Signing in…');
      if (lastNew.length > 0 && !stillSigningIn) {
        await fail(page, `as-user: sign-in failed: ${lastNew.join(' · ')}`);
      }
      await page.waitForTimeout(250);
    }
    if (await subtitle.isVisible()) {
      const state = (await visibleLines(page)).includes('Signing in…')
        ? "still 'Signing in…'"
        : 'still on the sign-in screen';
      await fail(
        page,
        `as-user: no message after ${seconds(SIGN_IN_MS)}, ${state}: ` +
          'check the Supabase URL and that its host is reachable',
      );
    }
    console.log(`as-user: signed in after ${seconds(Date.now() - pressedAt)}`);

    await logBandCount(page);
    await context.storageState({ path: AUTH_STATE });
  } finally {
    await browser.close();
  }
}
