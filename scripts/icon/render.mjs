// Rasterizes scripts/icon/out/*.svg into the app's PNG assets. Run after build.py.
import { createRequire } from 'node:module';
// Playwright isn't a project dependency; use the one installed globally.
const { chromium } = createRequire(import.meta.url)('playwright');
import { readFileSync } from 'node:fs';

const out = new URL('./out/', import.meta.url);
const root = new URL('../../', import.meta.url);
const jobs = [
  ['icon.svg', 'assets/images/icon.png', 1024],
  ['icon.svg', 'assets/images/favicon.png', 48],
  ['icon.svg', 'public/apple-touch-icon.png', 180],
  ['icon.svg', 'public/icon-192.png', 192],
  ['icon.svg', 'public/icon-512.png', 512],
  ['glyph.svg', 'assets/images/splash-icon.png', 1024],
  ['android-foreground.svg', 'assets/images/android-icon-foreground.png', 1024],
  ['android-monochrome.svg', 'assets/images/android-icon-monochrome.png', 1024],
  ['android-background.svg', 'assets/images/android-icon-background.png', 1024],
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [src, dest, size] of jobs) {
  const svg = readFileSync(new URL(src, out), 'utf8');
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg.replace('width="1024" height="1024"', `width="${size}" height="${size}"`)}</body></html>`);
  await page.locator('svg').screenshot({ path: new URL(dest, root).pathname, omitBackground: true });
  console.log(dest);
}
await browser.close();
