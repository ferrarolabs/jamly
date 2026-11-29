import fs from 'node:fs';
import path from 'node:path';

import { expect, expectBandHome, test, useViewport } from './fixtures';
import { TMP_DIR } from './paths';
import { viewportFile } from './viewports';

/** PNG width and height, read from the IHDR chunk. */
function pngSize(file: string): { width: number; height: number } {
  const buf = fs.readFileSync(file);
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

// The committed example: BandHome, signed in, at every declared viewport.
// One test per viewport, so each gets its own timeout.
for (const { name, width, height } of viewportFile.viewports) {
  test(`BandHome at ${name} (${width}×${height})`, async ({ page }) => {
    await page.goto('/');
    await useViewport(page, name);
    const state = await expectBandHome(page);

    const file = path.join(TMP_DIR, 'screenshots', `band-home-${name}.png`);
    await page.screenshot({ path: file });
    expect(pngSize(file)).toEqual({ width, height });
    console.log(`as-user: ${path.relative(process.cwd(), file)} ${width}×${height}, ${state}`);
  });
}
