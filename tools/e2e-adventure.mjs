/**
 * Adventure happy-path E2E: drives the running dev server with Playwright
 * through new game → trainer look and name → starter → first wild battle → run → menu save, and fails
 * on any console/page error along the way.
 *
 * Usage:
 *   npm start                 # in one terminal (ng serve on :4200)
 *   npm run e2e               # or SHOTS_BASE=http://localhost:4233 npm run e2e
 *
 * Screenshots land in .ui-shots/ (gitignored) for visual inspection.
 */
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const BASE = process.env.SHOTS_BASE ?? 'http://localhost:4200';
const OUT = fileURLToPath(new URL('../.ui-shots', import.meta.url));
await mkdir(OUT, { recursive: true });

const errors = [];
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 950 }, locale: 'en-US' });
const page = await ctx.newPage();
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(`console: ${m.text()}`);
});
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
const log = (...a) => console.log('▸', ...a);
const fail = (msg) => {
  errors.push(msg);
};

await page.goto(`${BASE}/#/adventure`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(1000);

// Fresh run every time: wipe the save and reload the route.
await page.evaluate(() => localStorage.removeItem('pv:rpg:save'));
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(900);

// 1 — Title → New Adventure → look and name (prefilled) → customise the look → start.
const newGame = page.locator('button', { hasText: /New Adventure/i }).first();
if (!(await newGame.count())) fail('title: no New Adventure button');
else {
  await newGame.click();
  const start = page.locator('.cr-start');
  await start.waitFor({ timeout: 10000 }).catch(() => fail('new game: no look/name step'));
  await page.locator('.cr-custom').click();
  await page.locator('#le-tab-hair').click();
  await page.locator('.le-option[aria-label="Mohawk"]').click();
  await page.locator('.cr-done').click();
  await start.click().catch(() => {});
  const hair = await page.evaluate(
    () => JSON.parse(localStorage.getItem('pv:rpg:save'))?.data.look?.hair,
  );
  if (hair !== 'mohawk') fail(`new game: the designed look was not saved (hair: ${hair})`);
  log('new game started with a designed look');
}

// Clicking the dialogue box first completes the typewriter, then advances —
// loop until no box remains (handles any number of lines, incl. network waits).
async function clearDialogue(maxClicks = 24) {
  for (let i = 0; i < maxClicks; i++) {
    const box = page.locator('.dbox');
    if (!(await box.count())) {
      await page.waitForTimeout(400); // a follow-up line may still be loading
      if (!(await box.count())) return;
    }
    await box
      .first()
      .click()
      .catch(() => {});
    await page.waitForTimeout(320);
  }
}

// 2 — Advance intro dialogue until the starter picker appears.
await clearDialogue(8);
await page
  .waitForSelector('.starter button, pv-starter button', { timeout: 20000 })
  .catch(() => {});
const starterBtn = page.locator('.starter button, pv-starter button').first();
if (!(await starterBtn.count())) fail('starter: picker never appeared');
else {
  await starterBtn.click();
  // grantPokemon fetches the species — allow for a cold cache, then clear the
  // confirmation dialogue.
  await page.waitForSelector('.dbox', { timeout: 20000 }).catch(() => {});
  await clearDialogue();
  log('starter chosen');
}

// 3 — Party HUD proves the save took.
await page.waitForSelector('.party-hud .ph-mon', { timeout: 10000 }).catch(() => {});
if (!(await page.locator('.party-hud .ph-mon').count())) fail('overworld: party HUD missing');
else log('party HUD visible');
await page.screenshot({ path: `${OUT}/e2e-adv-overworld.png` });

// 4 — Walk a fixed path: bedroom (3,4) → door (3,6) → Verdant Town (3,4) →
//     right to x5 → down to the tall-grass row (y10), then sweep it until a
//     wild battle rolls (32%/grass step).
const path = [
  'ArrowDown',
  'ArrowDown',
  'ArrowRight',
  'ArrowRight',
  'ArrowDown',
  'ArrowDown',
  'ArrowDown',
  'ArrowDown',
  'ArrowDown',
  'ArrowDown',
];
let inBattle = false;
// The overworld tracks *held* keys per animation frame, so hold each arrow for
// one full 150ms step instead of a fleeting press.
async function stepKey(key) {
  await page.keyboard.down(key);
  await page.waitForTimeout(180);
  await page.keyboard.up(key);
  await page.waitForTimeout(60);
}
// After the fixed path we bounce up/down at column 5 — outside every wandering
// NPC's range — so each downward step re-enters tall grass and rolls (32%).
for (let i = 0; i < 80 && !inBattle; i++) {
  const dir = i < path.length ? path[i] : i % 2 === 0 ? 'ArrowUp' : 'ArrowDown';
  await stepKey(dir);
  inBattle = (await page.locator('.rb, pv-rpg-battle').count()) > 0;
}
if (!inBattle) fail('encounter: no wild battle after 90 steps');
else {
  log('wild battle triggered');
  // The battle loads both Pokémon first: wait for its menu, not for a fixed time.
  await page.waitForSelector('.rb button:has-text("Run")', { timeout: 20000 }).catch(() => {});
  await page.screenshot({ path: `${OUT}/e2e-adv-battle.png` });
  // 5 — Run away (wild battles allow it).
  const runBtn = page.locator('button', { hasText: /^Run$/ }).first();
  if (await runBtn.count()) {
    await runBtn.click();
    // The end of the battle may ask for a click. On a busy machine it comes late: wait until it is gone.
    const cont = page.locator('.rb button', { hasText: /Continue/i }).first();
    const over = () =>
      page
        .locator('.rb, pv-rpg-battle')
        .count()
        .then((n) => n === 0);
    for (let i = 0; i < 100 && !(await over()); i++) {
      if (await cont.isVisible()) await cont.click({ timeout: 1000 }).catch(() => {});
      await page.waitForTimeout(200);
    }
    if (!(await over())) fail('battle: still open after running away');
    log('ran from battle');
  } else fail('battle: Run button missing');
}

// 6 — Open the menu and save.
const menu = page.locator('.fm-panel');
for (let i = 0; i < 10 && !(await menu.isVisible()); i++) {
  await page.keyboard.press('Escape');
  await menu.waitFor({ timeout: 2000 }).catch(() => {});
}
// the look editor from the menu: a change applies, Cancel takes it back
const savedHair = () =>
  page.evaluate(() => JSON.parse(localStorage.getItem('pv:rpg:save'))?.data.look?.hair);
await page.locator('.fm-look-edit:not(.fm-remind)').click();
await page.locator('#le-tab-hair').click();
await page.locator('.le-option[aria-label="Bun"]').click();
if ((await savedHair()) !== 'bun') fail('menu editor: the change did not apply');
await page.locator('.look-actions [data-pad-back]').click();
if ((await savedHair()) !== 'mohawk') fail('menu editor: Cancel did not restore the look');
const saveBtn = page.locator('button', { hasText: /^Save$/ }).first();
await saveBtn.waitFor({ timeout: 5000 }).catch(() => {});
if (await saveBtn.count()) {
  await saveBtn.click();
  log('saved from the field menu');
} else fail('menu: Save button missing');
await page.screenshot({ path: `${OUT}/e2e-adv-menu.png` });

// 7 — A fifth move: the starter is an individual by now; a waiting level-up move is asked about
//     after a reload and replaces exactly the chosen one.
const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('pv:rpg:save')).data);
const starter = (await stored()).party[0];
if (!starter.moves?.length || !starter.nature)
  fail('individual: starter has no stored moves/nature');
await page.evaluate(() => {
  const save = JSON.parse(localStorage.getItem('pv:rpg:save'));
  const mon = save.data.party[0];
  mon.moves = ['tackle', 'growl', 'leer', 'scratch'];
  delete mon.pp;
  save.data.learn = [{ uid: mon.uid, move: 'ember' }];
  localStorage.setItem('pv:rpg:save', JSON.stringify(save));
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page
  .locator('button', { hasText: /Continue/ })
  .first()
  .click();
const replace = page.locator('pv-move-learn .replace').nth(1);
await replace.waitFor({ timeout: 20000 }).catch(() => fail('learn: no question after reload'));
await page.screenshot({ path: `${OUT}/e2e-adv-learn.png` });
if (await replace.count()) {
  await replace.click();
  await page.waitForTimeout(400);
  const after = await stored();
  if (after.party[0].moves.join() !== 'tackle,ember,leer,scratch' || after.learn)
    fail(`learn: unexpected result ${after.party[0].moves}`);
  else log('learned a new move in place of the chosen one');
}

await browser.close();
console.log('\n===== ADVENTURE E2E =====');
if (errors.length) {
  console.log(`${errors.length} error(s):`);
  for (const e of errors) console.log(' -', e);
  process.exitCode = 1;
} else {
  console.log('happy path clean — 0 errors 🎉');
}
