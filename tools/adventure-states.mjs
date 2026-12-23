/**
 * Walks the Adventure through the screens a route load never shows, for e2e-axe and i18n-scan:
 * title, the new-trainer step and look editor, intro dialogue, starter choice, overworld, world map, every field-menu
 * tab, a Pokémon's summary, the move question and reminder, the Mart, garden, notice
 * board, camp, the copy to the Team Builder, a floor of the Crystal Depths and one wild battle.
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

/**
 * Let `edit` change the stored save and continue from it. The game is left first: it writes its own
 * unsaved steps when the page goes away, over any change made underneath it.
 */
async function continueWith(page, edit) {
  await page.evaluate(() => (location.hash = '#/type-lab'));
  await page.locator('pv-rpg').waitFor({ state: 'detached', ...SLOW });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), SAVE_KEY);
  edit(stored.data);
  await page.evaluate(
    ([key, value]) => localStorage.setItem(key, value),
    [SAVE_KEY, JSON.stringify(stored)],
  );
  await page.evaluate(() => (location.hash = '#/adventure'));
  await page.locator('.slot-card:not(.empty) .btn.primary').click(SLOW);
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
  await continueWith(page, (save) => {
    const [lead] = save.party;
    save.box = [{ ...lead, uid: `${lead.uid}-box` }];
    lead.heldItem = 'leftovers';
    save.badges = ['Hive Badge'];
    Object.assign(save, { map: 'home-town', x: 7, y: 10, facing: 'right' });
  });
  await page.locator('.ph-mon').first().waitFor(SLOW);
  await check('overworld');

  await page.locator('.ow-menu').click();
  await page.locator('.fm-world').click();
  await page.locator('.wm-body').waitFor(SLOW);
  await check('world map');
  await page.locator('.wm-close').click();
  await page.locator('.wm').waitFor({ state: 'detached' });
  if (!(await page.locator('#fm-tab-party').count())) await page.locator('.ow-menu').click();
  await page.locator('.summary-open').first().click();
  await page.locator('pv-mon-summary .art').waitFor(SLOW);
  await page.locator('pv-mon-summary pv-move-card').first().waitFor(SLOW);
  await check('summary');
  await page.locator('pv-mon-summary .close').click();
  await page.locator('.fm-look-edit:not(.fm-remind)').click();
  await check('menu: change look');
  await page.locator('.look-actions [data-pad-back]').click();
  for (const tab of TABS) {
    await page.locator(`#fm-tab-${tab}`).click();
    await page.locator(`#fm-tab-${tab}[aria-selected="true"]`).waitFor();
    await check(`menu: ${tab}`);
  }
  await page.keyboard.press('Escape');
  await page.locator('.ow-menu').waitFor(SLOW);

  // A fifth move waits for an answer; in a Center the menu offers the move reminder.
  await continueWith(page, (save) => {
    const [lead] = save.party;
    lead.moves = ['tackle', 'growl', 'leer', 'scratch'];
    delete lead.pp;
    save.learn = [{ uid: lead.uid, move: 'ember' }];
    Object.assign(save, { map: 'center', x: 4, y: 4, facing: 'up' });
    save.doorReturn = { map: 'home-town', x: 9, y: 9, facing: 'down' };
  });
  await page.locator('pv-move-learn .replace').first().waitFor(SLOW);
  await check('new move');
  await page.locator('pv-move-learn .skip').click();
  await check('new move: decline');
  await page.locator('pv-move-learn .yes').click();
  await page.locator('.ow-menu').click(SLOW);
  await page.locator('.fm-reminder').click();
  await page.locator('pv-move-reminder').waitFor(SLOW);
  await check('move reminder');

  await continueWith(page, (save) => {
    save.flags['tip:sell'] = true;
    Object.assign(save, { map: 'mart', x: 4, y: 3, facing: 'up' });
  });
  await page.locator('.ph-mon').first().waitFor(SLOW);
  await page.keyboard.press('z');
  await page.locator('.shop .item').first().waitFor(SLOW);
  await check('mart: buy');
  await page.locator('.shop .seg').first().getByRole('radio').nth(1).click();
  await check('mart: sell');

  // Garden, notice board and camp share one panel; the garden shows an empty and a growing plot.
  await continueWith(page, (save) => {
    save.bag = { ...save.bag, 'cheri-berry': 9, 'pecha-berry': 2, 'oran-berry': 1 };
    Object.assign(save.flags, { 'got-seeds': true, 'first-battle': true });
    Object.assign(save, { map: 'home-town', x: 4, y: 8, facing: 'right' });
  });
  await page.locator('.ph-mon').first().waitFor(SLOW);
  await page.keyboard.press('z');
  await page.locator('pv-garden-panel .plant').first().click(SLOW);
  await page.locator('pv-garden-panel .water').first().waitFor(SLOW);
  await check('garden');

  await continueWith(page, (save) => {
    Object.assign(save, { map: 'home-town', x: 9, y: 5, facing: 'up' });
  });
  await page.locator('.ph-mon').first().waitFor(SLOW);
  await page.keyboard.press('z');
  await page.locator('pv-board-panel .pnl-card').first().waitFor(SLOW);
  await check('notice board');

  await continueWith(page, (save) => {
    Object.assign(save, { map: 'route-1', x: 5, y: 7, facing: 'down' });
  });
  await page.locator('.ph-mon').first().waitFor(SLOW);
  await page.locator('.ow-menu').click();
  await page.locator('.fm-export').click();
  await page.locator('pv-team-export .confirm').waitFor(SLOW);
  await check('copy to team builder');
  await page.locator('pv-team-export .close').click();
  await page.locator('.fm-camp').click();
  await page.locator('pv-camp-panel .cook').first().waitFor(SLOW);
  await check('camp');

  // Petra in the Rocky Cave lets Champions into the Crystal Depths.
  await continueWith(page, (save) => {
    save.flags['beat-champion'] = true;
    Object.assign(save, { map: 'cave', x: 5, y: 2, facing: 'up' });
  });
  await page.locator('.ph-mon').first().waitFor(SLOW);
  await page.keyboard.press('z');
  const CHOICE = '.dbox .choices button';
  // the second option goes down, then to floor 1
  for (const label of ['depths: entrance', 'depths: lift']) {
    await talkUntil(page, CHOICE);
    await check(label);
    await page.locator(CHOICE).nth(1).click();
    await page
      .locator(CHOICE)
      .nth(3)
      .waitFor({ state: 'detached', ...SLOW });
  }
  // three relics: the lift's two options can still be on screen while the floor loads
  await talkUntil(page, `${CHOICE}:nth-child(3)`);
  await check('depths: relic');
  await page.locator(CHOICE).first().click();
  await page.locator('.dbox').waitFor({ state: 'detached', ...SLOW });
  await check('depths: floor');

  await continueWith(page, (save) => {
    Object.assign(save, { map: 'home-town', x: 7, y: 10, facing: 'right' });
  });
  await page.locator('.ph-mon').first().waitFor(SLOW);
  const battle = page.locator('pv-rpg-battle');
  for (let i = 0; i < 80 && !(await battle.count()); i++) {
    await step(page, i % 2 ? 'ArrowLeft' : 'ArrowRight');
  }
  await page.locator('.rb-cmd').waitFor(SLOW);
  await check('wild battle');
}
