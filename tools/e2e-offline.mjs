/**
 * Offline acceptance: the installed app must start with no network — including pages the player
 * never opened while online (the service worker precaches the lazy routes).
 *
 *   node tools/serve-dist.mjs 4300 &
 *   OFFLINE_BASE=http://pv.localhost:4300 PW_CHANNEL=chrome node tools/e2e-offline.mjs
 *
 * Loads only the home page online, waits until the service worker controls the page and has
 * finished precaching (both caches filled — no fixed sleeps), goes offline, reloads and opens
 * routes that were never visited, in English and German. The Hatchery is opened once before, because
 * its data are too big to be fetched ahead: after that visit a run has to start offline. So does one of
 * Rift Hunter, whose pictures come from the net and are kept after one room. Every check looks for real
 * app UI (the route's own heading), so Chrome's offline page or an error screen cannot pass.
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

/** Whether a file is in one of the caches of the worker within 20 seconds. */
async function waitForFile(path) {
  for (let i = 0; i < 80; i++) {
    const isKept = await page
      .evaluate(async (end) => {
        for (const name of await caches.keys()) {
          const keys = await (await caches.open(name)).keys();
          if (keys.some(({ url }) => url.endsWith(end))) return true;
        }
        return false;
      }, path)
      .catch(() => false);
    if (isKept) return true;
    await page.waitForTimeout(250);
  }
  return false;
}
// One visit to the Hatchery: from then on the worker has its data as well.
await page.goto(`${BASE}/#/hatchery`, { waitUntil: 'domcontentloaded' });
if (!(await waitForFile('/data/breeding.json')))
  problems.push('the visit to the Hatchery did not keep its data');

// And one to Rift Hunter, which fetches the sheets for its rooms while its start page is read.
const sheets = new Set();
page.on('request', (one) => {
  const [sheet] = /\/rpg\/sheets\/.+$/.exec(one.url()) ?? [];
  if (sheet) sheets.add(sheet);
});
await page.goto(`${BASE}/#/rift`, { waitUntil: 'domcontentloaded' });
// They are asked for all at once, so whoever sees one knows the others too.
sheets.add('/rpg/sheets/nature.png');
let areKept = await waitForFile('/rpg/sheets/nature.png');
for (const sheet of areKept ? sheets : []) areKept &&= await waitForFile(sheet);
if (!areKept) problems.push('the visit to Rift Hunter did not keep its pictures');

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
  ['#/rift', 'Rift Hunter'],
  // Last, because the next step goes on from here.
  ['#/hatchery', 'Hatchery'],
]) {
  await page.goto(`${BASE}/${route}`, { waitUntil: 'domcontentloaded' }).catch(() => undefined);
  await expectRoute(route, heading);
}

await page
  .locator('pv-hatchery:not([data-locked]) [data-new]')
  .click({ timeout: 10000 })
  .then(() => page.locator('pv-hatchery-pick [data-offer]').first().waitFor({ timeout: 10000 }))
  .catch((e) => problems.push(`offline Hatchery: no run began (${e.message.split('\n')[0]})`));
// The run of the day needs nothing else, and takes the place of the open one after a question.
await page.goto('about:blank');
await page.goto(`${BASE}/#/hatchery`, { waitUntil: 'domcontentloaded' }).catch(() => undefined);
await page
  .locator('pv-hatchery:not([data-locked]) [data-daily]')
  .click({ timeout: 10000 })
  .then(() =>
    page.locator('pv-hatchery:not([data-locked]) [data-replace]').click({ timeout: 10000 }),
  )
  .then(() => page.locator('pv-hatchery .run').waitFor({ timeout: 10000 }))
  .catch((e) =>
    problems.push(`offline Daily Hatchery: no run began (${e.message.split('\n')[0]})`),
  );

// Rift Hunter: a run begins, and so does its tutorial, whose parts nobody has loaded before.
const RIFT = 'pv-rift-start';
await page.goto('about:blank');
await page.goto(`${BASE}/#/rift`, { waitUntil: 'domcontentloaded' }).catch(() => undefined);
await page
  .locator(`${RIFT} .lesson .btn:not(.btn-ghost):not([aria-disabled])`)
  .click({ timeout: 20000 })
  .then(() => page.locator('pv-rift-coach .btn').click({ timeout: 30000 }))
  .then(() =>
    page
      .locator(`${RIFT} .cards-actions .btn-primary:not([aria-disabled])`)
      .click({ timeout: 20000 }),
  )
  .then(() => page.locator('pv-rift-progress').waitFor({ timeout: 30000 }))
  .catch((e) => problems.push(`offline Rift Hunter: no run began (${e.message.split('\n')[0]})`));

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
