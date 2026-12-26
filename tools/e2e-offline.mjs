/**
 * Offline acceptance: the installed app must start with no network — including pages the player
 * never opened while online (the service worker precaches the lazy routes).
 *
 *   node tools/serve-dist.mjs 4300 &
 *   OFFLINE_BASE=http://pv.localhost:4300 PW_CHANNEL=chrome node tools/e2e-offline.mjs
 *
 * Loads only the home page online, waits until the service worker controls the page and has
 * finished precaching (both caches filled — no fixed sleeps), goes offline, reloads and opens
 * routes that were never visited, in English and German. Every check looks for real app UI
 * (the route's own heading), so Chrome's offline page or an error screen cannot pass.
 */
import { openBrowser } from './lib/browser.mjs';

const BASE = process.env.OFFLINE_BASE ?? 'http://pv.localhost:4300';
const problems = [];
const browser = await openBrowser();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-US' });
const page = await ctx.newPage();
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));

await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' });

/**
 * Wait (polling with page.evaluate, which awaits async work — waitForFunction would treat the
 * returned promise as truthy) until a worker controls the page and its precache is complete.
 */
async function waitForPrecache() {
  for (let i = 0; i < 120; i++) {
    const done = await page
      .evaluate(async () => {
        if (!('serviceWorker' in navigator) || !navigator.serviceWorker.controller) return false;
        const assets = (await caches.keys()).find((n) => n.startsWith('pv-assets-'));
        if (!assets) return false;
        return (await (await caches.open(assets)).keys()).length >= 10; // shell + lazy chunks
      })
      .catch(() => false);
    if (done) return true;
    await page.waitForTimeout(250);
  }
  return false;
}
if (!(await waitForPrecache())) {
  // The very first load may not be controlled until a reload — reload once online, then wait again.
  await page.reload({ waitUntil: 'domcontentloaded' });
  if (!(await waitForPrecache())) problems.push('service worker never finished precaching');
}

await ctx.setOffline(true);
// Open the app afresh, like launching the installed PWA. (Under Playwright's offline emulation an
// in-place page.reload() right after going offline failed with ERR_INTERNET_DISCONNECTED while
// fresh navigations were served by the worker — so the test uses navigations.)
await page
  .goto(`${BASE}/`, { waitUntil: 'domcontentloaded' })
  .catch((e) => problems.push(`offline start failed: ${e.message.split('\n')[0]}`));

/** Wait until the page shows the app shell and a route heading (h1) — or report what is there. */
async function expectRoute(label, heading) {
  const ok = await page
    .waitForFunction(
      (re) => {
        const h1 = document.querySelector('main h1');
        return (
          !!document.querySelector('nav') && !!h1 && new RegExp(re, 'i').test(h1.textContent || '')
        );
      },
      heading,
      { timeout: 10_000 },
    )
    .then(() => true)
    .catch(() => false);
  if (!ok) {
    const seen = await page
      .evaluate(() => ({
        url: location.href,
        h1: document.querySelector('main h1')?.textContent?.trim() ?? null,
        text: (document.body.innerText || '').trim().slice(0, 120),
      }))
      .catch((e) => ({ error: e.message.split('\n')[0] }));
    problems.push(`offline ${label}: expected heading /${heading}/, saw ${JSON.stringify(seen)}`);
  }
}

await expectRoute('home', 'Welcome');

// Routes that were never opened online: they only work if the lazy chunks were precached.
for (const [route, heading] of [
  ['#/pokedex', 'Pokédex'],
  ['#/profile', 'Trainer Profile'],
  ['#/type-lab', 'Type Lab'],
  ['#/fusion', 'Fusion Lab'],
  ['#/forms', 'Forms Lab'],
  ['#/damage-calc', 'Damage Calculator'],
  ['#/team', 'Share team'],
  ['#/duel', 'Duel'],
  ['#/safari', 'Safari Expedition'],
  ['#/poker', 'Dex Poker'],
]) {
  await page.goto(`${BASE}/${route}`, { waitUntil: 'domcontentloaded' }).catch(() => undefined);
  await expectRoute(route, heading);
}

// The German dictionary is a lazy chunk too.
await page
  .evaluate(() => localStorage.setItem('pv:locale', 'de'))
  .catch((e) => problems.push(`offline: could not switch to German (${e.message.split('\n')[0]})`));
await page.goto('about:blank');
await page.goto(`${BASE}/#/type-lab`, { waitUntil: 'domcontentloaded' }).catch(() => undefined);
await expectRoute('#/type-lab (de)', 'Typ-Labor');

await browser.close();
console.log('\n===== OFFLINE E2E =====');
if (problems.length) {
  console.log(problems.map((p) => ' - ' + p).join('\n'));
  process.exitCode = 1;
} else
  console.log(
    'offline start works — shell, unvisited routes and German render without a network 🎉',
  );
