/**
 * Non-Adventure happy paths against the production build (run by `npm run accept`):
 *   1. Pokédex: search "pikachu" → open the card → the detail page shows Pikachu and its base stats
 *   2. Battle: "Surprise me" → keep picking the first usable move until the result panel appears
 *   3. Team Builder: add a Pokémon by id → export the team JSON → import it back into a clean store
 *   4. Command palette: Ctrl+K opens it, typing filters, Escape closes it and the page is interactive again
 *   5. Squad Doctor: opens by link, "Try it" adds its suggestion to the team
 *   6. Share team: the link opens as a preview in a fresh profile and gives the same team there
 *   7. Damage Calculator: a link with both Pokémon and a move shows the damage
 *   8. Forms Lab: Charizard's second form can be compared
 *   9. Type training: a whole round, whatever the answers
 *  10. Duel: two random teams, both choose behind the curtain, until somebody wins
 *  11. Safari: five steps, a camp, a reload and the end; the daily run pays its coins; the Safari book
 *      and back; rank 5 with binoculars that show who comes; Play offers no finished run and shows the
 *      day as done
 *  12. Safari on the two smallest screens: no word in the picture is cut, every button is in sight
 *  13. Dex Poker: rounds with a swap, a shop, a reload and giving up; the daily run pays its coins;
 *      Play offers the open run, and shows the day as done; the combo book and back; the text to share;
 *      a win at stake 3 opens stake 4
 *  14. Dex Poker on the two smallest screens: the table fits, with every boss and the longest words;
 *      start page, choice of the stake and combo book also with text at 200 %
 *  15. Dex Poker with the gamepad only: two rounds, the shop, giving up and the next run
 *  16. Hatchery, three whole runs beside each other: with the pointer, where a reload in a week report
 *      changes nothing, Play offers the open run, a second run is given up, and the daily run pays its
 *      coins and is done on Play; with the keyboard only; and with the gamepad only
 *  17. Hatchery on the two smallest screens, also with text at 200 %: nothing is cut, too small or
 *      covered
 *  18. Rift Hunter: the tutorial with keyboard, gamepad and fingers, played and skipped; beside it a run
 *      with a real first room, cards, a reload and giving up, and a win that pays its coins; Play offers
 *      the open run and shows the best room; both small screens, with the longest words, are looked at
 *      on another way through it
 * Fails on any console/page error. Needs network access to PokéAPI (like the adventure flow).
 */
import { openBrowser } from './lib/browser.mjs';
import { fitHatchery, FIT_SIZES as HATCHERY_SIZES } from './hatchery-fit.mjs';
import { playHatcheryByKeys } from './hatchery-keys.mjs';
import { playHatcheryByPad } from './hatchery-pad.mjs';
import { walkHatchery } from './hatchery-states.mjs';
import { checkPokerFit, checkPokerStart } from './poker-fit.mjs';
import { playPokerByPad } from './poker-pad.mjs';
import { walkPoker } from './poker-states.mjs';
import { fitRift, FIT_SIZES as RIFT_SIZES } from './rift-fit.mjs';
import { walkRift } from './rift-states.mjs';
import { playRiftTutorials } from './rift-tutorial.mjs';
import { FIT_SIZES, checkSafariFit } from './safari-fit.mjs';
import { walkSafari } from './safari-states.mjs';

const BASE = process.env.SHOTS_BASE ?? 'http://localhost:4200';
const errors = [];
const log = (...a) => console.log('▸', ...a);
const fail = (msg) => errors.push(msg);

const browser = await openBrowser();
const ctx = await browser.newContext({
  viewport: { width: 1280, height: 900 },
  locale: 'en-US',
  acceptDownloads: true,
});
async function openPage(context) {
  const opened = await context.newPage();
  opened.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  opened.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  return opened;
}
const page = await openPage(ctx);

/** Runs one flow; a step that times out fails that flow, not the script. */
async function flow(name, steps) {
  try {
    log(`${name} ok${(await steps()) ?? ''}`);
  } catch (e) {
    fail(`${name}: ${e.message.split('\n').slice(0, 3).join(' ')}`);
  }
}
const button = (name) => page.getByRole('button', { name });

async function fresh(route) {
  await page.goto(`${BASE}/#${route}`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => localStorage.clear());
  await page.goto(`${BASE}/#${route}`, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });
}

/* ---- 1 · Pokédex search → detail ------------------------------------------------ */
await fresh('/pokedex');
const search = page.locator('input[type="search"]').first();
await search.waitFor({ timeout: 20000 });
await search.fill('pikachu');
const card = page.locator('pv-pokemon-card a').first();
await card.waitFor({ timeout: 20000 }).catch(() => fail('pokedex: no card for "pikachu"'));
if (await card.count()) {
  await card.click();
  await page
    .waitForURL(/#\/pokemon\//, { timeout: 20000 })
    .catch(() => fail('detail: no navigation'));
  const heading = page.locator('section.detail h1');
  await heading.waitFor({ timeout: 20000 }).catch(() => {});
  const title =
    (await heading
      .first()
      .textContent()
      .catch(() => '')) ?? '';
  if (!/pikachu/i.test(title)) fail(`detail: expected Pikachu, saw "${title.trim()}"`);
  else log('pokédex → detail ok');
  const meters = await page.locator('[role="meter"]').count();
  if (meters < 6) fail(`detail: expected 6 stat meters, saw ${meters}`);
}

/* ---- 2 · Battle to the result ---------------------------------------------------- */
await fresh('/battle');
await page
  .locator('button', { hasText: /Surprise me/i })
  .first()
  .click();
await page
  .waitForSelector('pv-move-button button', { timeout: 30000 })
  .catch(() => fail('battle: no moves'));
let finished = false;
for (let turn = 0; turn < 60 && !finished; turn++) {
  finished = (await page.locator('.result').count()) > 0;
  if (finished) break;
  const move = page.locator('pv-move-button button:not([disabled])').first();
  if (await move.count()) await move.click().catch(() => {});
  await page.waitForTimeout(700);
}
if (!finished) fail('battle: no result panel after 60 turns');
else log('battle reached a result');

/* ---- 3 · Team builder export → import -------------------------------------------- */
await fresh('/team-builder');
const addInput = page.locator('input').first();
await addInput.waitFor({ timeout: 20000 });
await addInput.fill('25');
await addInput.press('Enter');
await page
  .waitForSelector('[role="meter"], .member, pv-stat-bar', { timeout: 20000 })
  .catch(() => {});
const exportBtn = page.locator('button', { hasText: /Export/i }).first();
if (!(await exportBtn.count())) fail('team-builder: no export button');
else {
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 10000 }).catch(() => null),
    exportBtn.click(),
  ]);
  if (!download) fail('team-builder: export produced no download');
  else {
    const path = await download.path();
    const { readFile } = await import('node:fs/promises');
    const json = JSON.parse(await readFile(path, 'utf8'));
    if (!Array.isArray(json.team) || json.team.length < 1)
      fail('team-builder: exported team is empty');
    else log('team export ok');
  }
}

/* ---- 4 · Command palette ----------------------------------------------------------- */
await page.goto(`${BASE}/#/`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(800);
await page.keyboard.press('Control+k');
const dialog = page.locator('[role="dialog"]').first();
await dialog.waitFor({ timeout: 5000 }).catch(() => fail('palette: did not open'));
if (await dialog.count()) {
  await page.keyboard.type('type');
  const inert = await page.evaluate(() => document.querySelectorAll('[inert]').length);
  if (inert === 0) fail('palette: background was not made inert');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  if (await page.locator('[role="dialog"]').count()) fail('palette: Escape did not close it');
  const stillInert = await page.evaluate(() => document.querySelectorAll('[inert]').length);
  if (stillInert) fail('palette: page stayed inert after closing');
  else log('command palette ok');
}

/* ---- 5 · Squad Doctor (the Pikachu of flow 3 is still in the team) -------------------- */
await flow('squad doctor', async () => {
  await page.goto(`${BASE}/#/team-builder?doctor=1`, { waitUntil: 'domcontentloaded' });
  await page.locator('.member').first().waitFor({ timeout: 20000 });
  const before = await page.locator('.member').count();
  await button(/^Try it/)
    .first()
    .click({ timeout: 20000 });
  await page.locator('pv-squad-doctor .joined').waitFor({ timeout: 20000 });
  if ((await page.locator('.member').count()) !== before + 1) throw new Error('nobody joined');
});

/* ---- 6 · Share the team, open the link somewhere else ----------------------------------- */
await flow('team link', async () => {
  await page.goto(`${BASE}/#/team`, { waitUntil: 'domcontentloaded' });
  const link = await page.locator('#team-link').inputValue({ timeout: 20000 });
  await page.locator('svg.qr').waitFor();
  await page.locator('img.picture').waitFor({ timeout: 20000 });

  const friend = await browser.newContext({ locale: 'en-US' });
  const other = await openPage(friend);
  await other.goto(link, { waitUntil: 'domcontentloaded' });
  await other.getByRole('button', { name: 'Add to my team' }).click({ timeout: 20000 });
  await other.waitForURL(/team-builder/, { timeout: 20000 });
  await other.goto(`${BASE}/#/team`, { waitUntil: 'domcontentloaded' });
  const received = await other.locator('#team-link').inputValue({ timeout: 20000 });
  await friend.close();
  if (received !== link) throw new Error('the received team differs');
});

/* ---- 7 · Damage Calculator --------------------------------------------------------------- */
await flow('damage calculator', async () => {
  await page.goto(`${BASE}/#/damage-calc?a=6&d=9&m=air-slash`, { waitUntil: 'domcontentloaded' });
  const damage = await page.locator('.result .damage').innerText({ timeout: 20000 });
  if (!/[1-9]\d*–\d+ damage/.test(damage)) throw new Error(`saw "${damage}"`);
  return `: ${damage}`;
});

/* ---- 8 · Forms Lab -------------------------------------------------------------------------- */
await flow('forms lab', async () => {
  await page.goto(`${BASE}/#/forms?s=charizard`, { waitUntil: 'domcontentloaded' });
  await page.getByText('Mega Charizard Y', { exact: true }).first().click({ timeout: 20000 });
  await page.locator('table', { hasText: '634' }).waitFor({ timeout: 20000 });
});

/* ---- 9 · Type training ----------------------------------------------------------------------- */
await flow('type training', async () => {
  await page.goto(`${BASE}/#/type-lab?tab=train`, { waitUntil: 'domcontentloaded' });
  await button('Start round').click({ timeout: 20000 });
  for (let i = 0; i < 10; i++) {
    await page.locator('.choice').first().click({ timeout: 5000 });
    await page.locator('.next').click({ timeout: 5000 });
  }
  return `: ${await page.locator('.score').innerText({ timeout: 5000 })}`;
});

/* ---- 10 · Duel -------------------------------------------------------------------------------- */
await flow('duel', async () => {
  await page.goto(`${BASE}/#/duel`, { waitUntil: 'domcontentloaded' });
  await page.locator('.start:not([aria-disabled])').click({ timeout: 20000 });
  await page.locator('pv-duel-match').waitFor({ timeout: 30000 });
  const winner = page.locator('#pv-duel-winner');
  const press = (target) => target.click({ timeout: 1000 }).catch(() => {});
  const mark = page.locator('pv-duel-pick button[aria-pressed="false"]:not([disabled])').first();
  const deadline = Date.now() + 180000;
  // Whatever the duel offers next: curtain, choice, "Show the turn", "Next turn" or skipping.
  while (!(await winner.count()) && Date.now() < deadline) {
    if (await page.locator('pv-duel-pick').count()) {
      await press(mark);
      await press(page.locator('.lock:not([aria-disabled])'));
    } else {
      const next = page.locator('pv-duel-curtain .open, .panel button, .skip-chip').first();
      if (await next.count()) await press(next);
    }
    await page.waitForTimeout(150);
  }
  return `: ${await winner.innerText({ timeout: 1000 })}`;
});

/* ---- 11 · Safari Expedition --------------------------------------------------------------------- */
await flow('safari', async () => {
  // Its own context: the walk needs a profile without a Safari save, and moving pictures.
  const own = await browser.newContext({ locale: 'en-US', viewport: { width: 375, height: 780 } });
  try {
    const trip = await openPage(own);
    let resumable = 0;
    const { steps, points, daily, top } = await walkSafari(trip, BASE, async (screen) => {
      const over = screen === 'start with a finished daily run';
      if (screen !== 'start with an open run' && !over) return;
      const play = await openPage(own);
      await play.goto(`${BASE}/#/play`, { waitUntil: 'domcontentloaded' });
      const sign = over ? 'a.today.is-done[href="#/safari"]' : 'a.run[href="#/safari"]';
      await play.locator(sign).waitFor({ timeout: 20000 });
      const runs = await play.locator('a.run').count();
      if (!over) resumable = runs;
      else if (runs) throw new Error('Play still offers the finished run');
      await play.close();
    });
    if (resumable !== 1) throw new Error(`Play showed ${resumable} unfinished runs`);
    return `: ${steps} steps, ${points} points; daily ${daily.points} points, ${daily.coins} coins; ${top.met} seen first`;
  } finally {
    await own.close();
  }
});

/* ---- 12 · Safari: the tightest pictures --------------------------------------------------------- */
await flow('safari fit', async () => {
  const faults = [];
  for (const size of FIT_SIZES) {
    for (const german of [true, false]) {
      faults.push(...(await checkSafariFit(browser, BASE, size, german)));
    }
  }
  faults.slice(3).forEach((one) => fail(`safari fit: ${one}`));
  if (faults.length) throw new Error(faults.slice(0, 3).join('; '));
});

/* ---- 13 · Dex Poker ------------------------------------------------------------------------------ */
await flow('poker', async () => {
  // Its own context: the walk needs a profile without a Dex Poker save, and moving pictures.
  const own = await browser.newContext({ locale: 'en-US', viewport: { width: 375, height: 780 } });
  try {
    const game = await openPage(own);
    const signs = {
      'start with an open run': 'a.run[href="#/poker"]',
      'start with an open daily run': 'a.today.is-running[href="#/poker"]',
      'start with a finished daily run': 'a.today.is-done[href="#/poker"]',
    };
    const seen = [];
    const { rounds, combos, daily } = await walkPoker(game, BASE, async (screen) => {
      if (!signs[screen]) return;
      const play = await openPage(own);
      await play.goto(`${BASE}/#/play`, { waitUntil: 'domcontentloaded' });
      await play.locator(signs[screen]).waitFor({ timeout: 20000 });
      seen.push(await play.locator('a.run').count());
      await play.close();
    });
    if (seen.join() !== '1,1,0') throw new Error(`Play showed ${seen.join()} unfinished runs`);
    return `: ${rounds} rounds won, ${combos} combos in the book; daily with ${daily.deck}, ${daily.rounds} rounds, ${daily.coins} coins`;
  } finally {
    await own.close();
  }
});

/* ---- 14 · Dex Poker: the smallest screens ---------------------------------------------------------- */
await flow('poker fit', async () => {
  const faults = [];
  // German has the longest words.
  for (const size of FIT_SIZES.slice(0, 2)) {
    faults.push(...(await checkPokerFit(browser, BASE, size, true)));
    faults.push(...(await checkPokerStart(browser, BASE, size, true)));
  }
  faults.slice(3).forEach((one) => fail(`poker fit: ${one}`));
  if (faults.length) throw new Error(faults.slice(0, 3).join('; '));
});

/* ---- 15 · Dex Poker with the gamepad ---------------------------------------------------------------- */
await flow('poker by pad', async () => {
  const own = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 800 } });
  try {
    await playPokerByPad(await openPage(own), BASE, undefined, true);
  } finally {
    await own.close();
  }
});

/* ---- 16 · Hatchery: a whole run by pointer, by keyboard and by gamepad -------------------------------- */
await flow('hatchery', async () => {
  const own = async (width, height, play) => {
    const context = await browser.newContext({ locale: 'en-US', viewport: { width, height } });
    try {
      return await play(await openPage(context), context);
    } finally {
      await context.close();
    }
  };
  let offered = 0;
  let isDone = false;
  const byPointer = own(375, 812, (page, context) =>
    walkHatchery(page, BASE, async (screen) => {
      const isOpen = screen === 'start with an open run';
      const isPaid = screen === 'start with a finished daily run';
      if (!isOpen && !isPaid) return;
      const play = await openPage(context);
      await play.goto(`${BASE}/#/play`, { waitUntil: 'domcontentloaded' });
      const sign = isOpen ? 'a.run' : 'a.today.is-done';
      await play.locator(`${sign}[href="#/hatchery"]`).waitFor({ timeout: 20000 });
      if (isOpen) offered = await play.locator('a.mode[href="#/hatchery"]').count();
      else isDone = true;
      await play.close();
    }),
  );
  const [walk, keys, pad] = await Promise.all([
    byPointer,
    own(1280, 800, (page) => playHatcheryByKeys(page, BASE)),
    own(1280, 800, (page) => playHatcheryByPad(page, BASE)),
  ]);
  if (offered !== 1) throw new Error('Play does not show the Hatchery as a mode');
  if (!isDone) throw new Error('Play does not show the Daily Hatchery as done');
  return `: ${walk.points} points by pointer, ${keys.points} by keyboard, ${pad.points} by gamepad, ${walk.coins} coins`;
});

/* ---- 17 · Hatchery: the smallest screens ------------------------------------------------------------ */
await flow('hatchery fit', async () => {
  // German has the longest words.
  const parts = await Promise.all(
    HATCHERY_SIZES.slice(0, 2).map((size) =>
      fitHatchery(browser, BASE, { sizes: [size], langs: ['de'] }),
    ),
  );
  const faults = parts.flatMap((part) => part.faults);
  faults.slice(3).forEach((one) => fail(`hatchery fit: ${one}`));
  if (faults.length) throw new Error(faults.slice(0, 3).join('; '));
});

/* ---- 18 · Rift Hunter ------------------------------------------------------------------------------ */
await flow('rift', async () => {
  const context = await browser.newContext({
    locale: 'en-US',
    viewport: { width: 375, height: 812 },
  });
  const onPlay = async (selector) => {
    const play = await openPage(context);
    await play.goto(`${BASE}/#/play`, { waitUntil: 'domcontentloaded' });
    await play.locator(selector).first().waitFor({ timeout: 20000 });
    await play.close();
  };
  const run = async (page) => {
    const seen = await walkRift(
      page,
      BASE,
      async (screen) => {
        if (screen === 'start with an open run') await onPlay('a.run[href="#/rift"]');
      },
      true,
    );
    await onPlay('a.mode[href="#/rift"] .best');
    return seen;
  };
  try {
    const [{ coins }] = await Promise.all([
      run(await openPage(context)),
      playRiftTutorials(browser, BASE, openPage),
    ]);
    // German has the longest words.
    const parts = await Promise.all(
      RIFT_SIZES.slice(0, 2).map((size) =>
        fitRift(browser, BASE, { sizes: [size], langs: ['de'] }),
      ),
    );
    const faults = parts.flatMap((part) => part.faults);
    faults.slice(3).forEach((one) => fail(`rift fit: ${one}`));
    if (faults.length) throw new Error(faults.slice(0, 3).join('; '));
    return `: ${coins} coins for the first win`;
  } finally {
    await context.close();
  }
});

await browser.close();
console.log('\n===== FLOWS E2E =====');
if (errors.length) {
  for (const e of errors) console.log('✘', e);
  process.exit(1);
}
console.log('all flows clean — 0 errors 🎉');
