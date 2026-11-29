import { expect, test as base, type Page } from '@playwright/test';

import { viewport } from './viewports';

/**
 * What every user-pass spec imports instead of `@playwright/test`.
 *
 * `page` is already signed in as the test account: global-setup.ts signs in
 * once per run and the config hands the saved session to each test.
 */
export const test = base;
export { expect };

/** Resize to a named viewport (viewports.json). The session stays. */
export async function useViewport(page: Page, name: string): Promise<void> {
  const { width, height } = viewport(name);
  await page.setViewportSize({ width, height });
}

/**
 * BandHome has loaded: not the sign-in screen, not the spinner, not the error
 * card, and one of its two real states is on screen.
 */
export async function expectBandHome(page: Page): Promise<'no band' | 'in a band'> {
  await expect(page.getByText('Sign in to get to your band.')).toHaveCount(0);
  const noBand = page.getByRole('button', { name: 'Create a band' });
  const inBand = page.getByRole('button', { name: 'Invite the band' });
  await expect(noBand.or(inBand).first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Couldn't load your bands")).toHaveCount(0);
  await expect(page.getByRole('progressbar')).toHaveCount(0);
  return (await noBand.isVisible()) ? 'no band' : 'in a band';
}
