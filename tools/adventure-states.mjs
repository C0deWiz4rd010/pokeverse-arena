/**
 * Walks the Adventure through the screens a route load never shows, for e2e-axe and i18n-scan:
 * title, the new-trainer step and look editor, intro dialogue, starter choice, overworld, every field-menu tab and one wild battle.
 * Needs a fresh browser context (no save) with `reducedMotion: 'reduce'`; the starter and the
 * battle load from PokéAPI.
 */
const SAVE_KEY = 'pv:rpg:save';
const TABS = ['party', 'bag', 'quests', 'box', 'dex'];
const SLOW = { timeout: 30000 };

/** A box can close between finding and clicking it, so a missed click is not an error. */
const nextLine = (page) =>
  page
    .locator('.dbox')
    .click({ position: { x: 8, y: 8 }, timeout: 1000 })
    .catch(() => {});

/** Click the dialogue box away until `done` shows up. */
async function talkUntil(page, done) {
  const target = page.locator(done).first();
  for (let i = 0; i < 20 && !(await target.isVisible()); i++) {
    await page
      .locator('.dbox, ' + done)
      .first()
      .waitFor(SLOW);
    if (await target.isVisible()) return;
    await nextLine(page);
  }
  await target.waitFor(SLOW);
}

/** Arrow keys are read per animation frame, so each one is held for about one step. */
async function step(page, key) {
  await page.keyboard.down(key);
  await page.waitForTimeout(180);
  await page.keyboard.up(key);
  await page.waitForTimeout(60);
}

/** `check(label)` is awaited on every screen. */
export async function walkAdventure(page, base, check) {
  await page.goto(`${base}/#/adventure`, { waitUntil: 'domcontentloaded' });
  await page.locator('.slot-card .btn.primary').first().waitFor(SLOW);
  await page.evaluate(() => document.fonts.ready);
  await check('title');

  await page.locator('.slot-card .btn.primary').first().click();
  await page.locator('.cr-start').waitFor(SLOW);
  await check('new trainer');
  await page.locator('.cr-custom').click();
  await page.locator('pv-look-editor').waitFor(SLOW);
  await check('design trainer');
  await page.locator('#le-tab-hair').click();
  await check('design trainer: hair');
  await page.locator('.cr-done').click();
  await page.locator('.cr-start').click();
  await page.locator('.dbox').waitFor(SLOW);
  await check('dialogue');
  await talkUntil(page, '.st-card');
  await check('starter');
  await page.locator('.st-card').first().click();
  // The partner is granted, then the professor comments on the choice.
  await page.locator('.dbox').waitFor(SLOW);
  for (let i = 0; i < 6 && (await page.locator('.dbox').count()); i++) await nextLine(page);
  await page.locator('.ph-mon').first().waitFor(SLOW);

  // Give the menu something to show (a held item, a boxed partner, a badge) and stand in grass.
  await page.evaluate((key) => {
    const stored = JSON.parse(localStorage.getItem(key));
    const save = stored.data;
    const [lead] = save.party;
    save.box = [{ ...lead, uid: `${lead.uid}-box` }];
    lead.heldItem = 'leftovers';
    save.badges = ['Hive Badge'];
    Object.assign(save, { map: 'home-town', x: 7, y: 10, facing: 'right' });
    localStorage.setItem(key, JSON.stringify(stored));
  }, SAVE_KEY);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.slot-card:not(.empty) .btn.primary').click(SLOW);
  await page.locator('.ph-mon').first().waitFor(SLOW);
  await check('overworld');

  await page.locator('.ow-menu').click();
  await page.locator('.fm-look-edit').click();
  await check('menu: change look');
  await page.locator('.look-actions [data-pad-back]').click();
  for (const tab of TABS) {
    await page.locator(`#fm-tab-${tab}`).click();
    await page.locator(`#fm-tab-${tab}[aria-selected="true"]`).waitFor();
    await check(`menu: ${tab}`);
  }
  await page.keyboard.press('Escape');
  await page.locator('.ow-menu').waitFor(SLOW);

  const battle = page.locator('pv-rpg-battle');
  for (let i = 0; i < 80 && !(await battle.count()); i++) {
    await step(page, i % 2 ? 'ArrowLeft' : 'ArrowRight');
  }
  await page.locator('.rb-cmd').waitFor(SLOW);
  await check('wild battle');
}
