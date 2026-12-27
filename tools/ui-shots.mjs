/**
 * Visual smoke tool: drives the running dev server with Playwright, screenshots
 * every route (desktop + mobile) and reports any console / page errors.
 *
 * Usage:
 *   npm start                  # in one terminal (ng serve on :4200)
 *   npm run shots              # all routes
 *   npm run shots -- "#/battle,#/profile"   # a subset
 *
 * The app uses hash routing (withHashLocation), so routes are "#/path".
 * Output goes to .ui-shots/ (gitignored).
 */
import { openBrowser } from './lib/browser.mjs';
import { logOutages, watchErrors } from './lib/console-errors.mjs';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const BASE = process.env.SHOTS_BASE ?? 'http://localhost:4200';
const OUT = fileURLToPath(new URL('../.ui-shots', import.meta.url));

const ALL = [
  '#/',
  '#/pokedex',
  '#/type-lab',
  '#/type-lab?tab=train',
  '#/team-builder',
  '#/forms',
  '#/damage-calc',
  '#/team',
  // a shared link with three Pokémon (the format is frozen, see team-code.spec.ts)
  '#/team/AWAyyUBKCqgkpTcGFya3kg4pqhgiyDLWGKKiFkroCAIH4AAA3kY',
  '#/duel',
  '#/battle',
  '#/arena',
  '#/tournaments',
  '#/spire',
  '#/odyssey',
  '#/world',
  '#/fusion',
  '#/contest',
  '#/showdown',
  '#/adventure',
  '#/play',
  '#/daybook',
  '#/safari',
  '#/poker',
  '#/hatchery',
  '#/rift',
  '#/profile',
  '#/settings',
  '#/diary',
  '#/shop',
];
const routes = process.argv[2] ? process.argv[2].split(',') : ALL;
const slug = (r) =>
  r === '#/'
    ? 'home'
    : r
        .replace('#/', '')
        .replace(/[^a-z0-9-]+/gi, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 40);

await mkdir(OUT, { recursive: true });

const errors = [];
const browser = await openBrowser();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
if (process.env.SHOTS_LOCALE)
  await ctx.addInitScript((l) => localStorage.setItem('pv:locale', l), process.env.SHOTS_LOCALE);
const page = await ctx.newPage();
watchErrors(page, BASE, (text) => errors.push(`${page.url()} :: ${text}`));

for (const r of routes) {
  await page.goto(`${BASE}/${r}`, { waitUntil: 'networkidle', timeout: 25000 }).catch(() => {});
  await page.waitForTimeout(1400);
  await page.screenshot({ path: `${OUT}/${slug(r)}.png`, fullPage: true });
  console.log('shot', slug(r));
}

const m = await ctx.newPage();
watchErrors(m, BASE, (text) => errors.push(`${m.url()} :: ${text}`));
const overflow = [];
// viewport matrix: small phone, phone, phone landscape, tablet, laptop, desktop, ultrawide
const MATRIX = [
  { width: 320, height: 640 },
  { width: 375, height: 780 },
  { width: 844, height: 390 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
  { width: 1920, height: 1080 },
  { width: 2560, height: 1080 },
];
for (const { width, height } of MATRIX) {
  await m.setViewportSize({ width, height });
  for (const r of routes) {
    await m.goto(`${BASE}/${r}`, { waitUntil: 'networkidle', timeout: 25000 }).catch(() => {});
    await m.waitForTimeout(1100);
    await m.screenshot({ path: `${OUT}/${slug(r)}_${width}x${height}.png`, fullPage: true });
    const scrollW = await m.evaluate(() => document.scrollingElement.scrollWidth);
    if (scrollW > width + 1)
      overflow.push(`${slug(r)} @${width}px :: scrollWidth ${scrollW} > ${width}`);
  }
}

await browser.close();
logOutages();
console.log(`\n${errors.length} console/page error(s):`);
console.log(errors.slice(0, 50).join('\n') || '  none 🎉');
console.log(`\n${overflow.length} horizontal-overflow issue(s):`);
console.log(overflow.slice(0, 50).join('\n') || '  none 🎉');
process.exit(errors.length || overflow.length ? 1 : 0);
