/**
 * Plays a short Safari Expedition: start, five steps with a ball at the first Pokémon, a camp, a
 * reload in between and the end. Then the daily one until something is safe, with its coins, the
 * Safari book, and an expedition on the top rank with all the equipment.
 * e2e-flows runs it as a test; e2e-axe and i18n-scan look at every
 * screen on the way, because opening the route shows only the first one.
 * Needs a browser context without a Safari save. The luck of a run is new every time, so the walk
 * reads the saved run instead of expecting a certain one. All data is part of the app.
 */
const RUN_KEY = 'pv:modes:safari:run';
const META_KEY = 'pv:modes:safari:meta';
const DAILY_KEY = 'pv:modes:safari:daily';
const COINS_KEY = 'pv:modes:coins';
const STEPS = 5;
const SLOW = { timeout: 20000 };

const stored = (page, key) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null')?.data ?? null, key);
const savedState = async (page) => (await stored(page, RUN_KEY))?.state;

function expect(ok, what) {
  if (!ok) throw new Error(`safari: ${what}`);
}

/**
 * Press a button of the trail and wait until the run is saved and presses count again. Only the
 * binoculars leave the player on the way when nothing has been walked yet.
 */
async function press(page, key) {
  const { rev } = await savedState(page);
  await page.locator(`pv-safari-trail [data-key="${key}"]:not([aria-disabled])`).click(SLOW);
  await page.waitForFunction(
    ([k, old]) => JSON.parse(localStorage.getItem(k)).data.state.rev > old,
    [RUN_KEY, rev],
    SLOW,
  );
  // The run is saved before the page is drawn again: without this the old screen still counts.
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  const state = await savedState(page);
  const isAtCamp = key !== 'f' && state.phase === 'trail' && !state.bag.length && !state.unrest;
  await page
    .locator(isAtCamp ? 'pv-safari-camp' : 'pv-safari-trail [data-key="l"]:not([aria-disabled])')
    .waitFor(SLOW);
  return state;
}

/** `check(label)` is awaited on every screen. Throws when the run does not go as it should. */
export async function walkSafari(page, base, check = async () => {}) {
  await page.goto(`${base}/#/safari`, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-region="kanto"]').waitFor(SLOW);
  await check('start');
  await page.locator('[data-region="kanto"]').click();
  const camp = page.locator('pv-safari-camp');
  await camp.waitFor(SLOW);
  await check('first camp');

  let state = await savedState(page);
  let thrown = false;
  // A scare leads to camp by itself; then one more step is needed to have a reason to go there.
  while (state.walks < STEPS || !state.unrest) {
    if (await camp.count()) await page.locator('pv-safari-camp .go').click();
    if (!state.walks) await check('trail');
    const { walks } = state;
    state = await press(page, '3');
    expect(state.walks === walks + 1, `one press made ${state.walks - walks} steps`);
    if (state.meet && !thrown) {
      thrown = true;
      await check('meeting');
      const { balls } = state;
      state = await press(page, '1');
      expect(state.balls === balls - 1, 'a throw did not cost one ball');
      await check('after a throw');
    }
  }

  const { camps } = state;
  state = await press(page, 'l');
  await camp.waitFor(SLOW);
  expect(state.camps === camps + 1 && !state.unrest && !state.bag.length, 'no camp was made');
  await check('camp');

  await page.reload({ waitUntil: 'domcontentloaded' });
  const resume = page.locator('pv-safari-start .open button');
  await resume.waitFor(SLOW);
  const again = await savedState(page);
  expect(JSON.stringify(again) === JSON.stringify(state), 'the reload changed the run');
  await check('start with an open run');
  await resume.click();
  await page.locator('pv-safari-camp .end').click(SLOW);
  await page.locator('[role="alertdialog"]').waitFor(SLOW);
  await check('question before the end');
  await page.locator('[role="alertdialog"] .confirm').click();
  await page.locator('pv-safari-result').waitFor(SLOW);
  await check('result');

  const [run, meta] = [await stored(page, RUN_KEY), await stored(page, META_KEY)];
  expect(run.state.phase === 'end' && run.state.banked === state.banked, 'the end cost points');
  expect(meta?.runs === 1 && meta.settled === run.seed, 'the run was not recorded once');
  const daily = await walkDaily(page, check);
  const book = await walkBook(page, base, check);
  const top = await walkTopRank(page, check);
  return { steps: state.walks, points: run.state.banked, daily, book, top };
}

/** The scored run of today, from the result of another one. Its luck changes with the day. */
async function walkDaily(page, check) {
  await page.locator('pv-safari-result [data-pad-back]').click();
  const card = page.locator('pv-safari-daily');
  await card.locator('.btn-primary').click(SLOW);
  const camp = page.locator('pv-safari-camp');
  await camp.waitFor(SLOW);
  let state = await savedState(page);
  expect(state.rank === 1 && state.kit === 0, 'the daily run is not on rank 1 without equipment');
  // With more than four steps there is still a way to camp.
  while (!state.bag.length && state.steps > 4 && state.balls) {
    if (await camp.count()) await page.locator('pv-safari-camp .go').click();
    state = await press(page, state.meet ? '1' : '3');
  }
  expect(state.bag.length > 0, 'nothing was caught in the whole daily run');
  await press(page, 'l');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await card.locator('.btn-primary').waitFor(SLOW);
  await check('start with an open daily run');
  await page.locator('[data-region="kanto"]').click();
  await page.locator('[role="alertdialog"]').waitFor(SLOW);
  await check('question before the daily run is given up');
  await page.locator('[role="alertdialog"] .ghost').click();
  await card.locator('.btn-primary').click();
  await page.locator('pv-safari-camp .end').click(SLOW);
  await page.locator('[role="alertdialog"] .confirm').click(SLOW);
  await page.locator('pv-safari-result .coins').waitFor(SLOW);
  await check('result of the daily run');

  const { banked } = (await stored(page, RUN_KEY)).state;
  const due = 40 + 10 * [400, 650, 850].filter((min) => banked >= min).length;
  const [record, coins] = [await stored(page, DAILY_KEY), await stored(page, COINS_KEY)];
  expect(record.finished && record.result === banked, 'the day has not got its result');
  expect(coins.total === due, `${banked} points paid ${coins.total} coins instead of ${due}`);
  await page.locator('pv-safari-result [data-pad-back]').click();
  await card.locator('.done').waitFor(SLOW);
  await check('start with a finished daily run');
  return { points: banked, coins: due };
}

/** Leaf through the Safari book from the start page to one area, and back with the browser. */
async function walkBook(page, base, check) {
  await page.locator('pv-safari-start .album').click(SLOW);
  await page.locator('[data-book="kanto"]').waitFor(SLOW);
  await check('Safari book');
  const caught = Object.keys((await stored(page, META_KEY)).book).length;
  expect(caught > 0, 'nothing is in the Safari book');
  await page.locator('[data-book="kanto"]').click();
  await page.locator('pv-safari-book-region [data-area]').first().waitFor(SLOW);
  await check('Safari book, a region');
  await page.locator('pv-safari-book-region [data-area]').first().click();
  await page.locator('pv-safari-book-area li').first().waitFor(SLOW);
  await check('Safari book, an area');
  for (const there of ['pv-safari-book-region', '[data-book="kanto"]', 'pv-safari-start .album']) {
    await page.goBack();
    await page.locator(there).first().waitFor(SLOW);
  }
  expect(page.url() === `${base}/#/safari`, `the back button led to ${page.url()}`);
  return { areas: caught };
}

/** All ranks and all equipment, as after 50 stars: the binoculars must show who really comes. */
async function walkTopRank(page, check) {
  await page.evaluate((key) => {
    const meta = JSON.parse(localStorage.getItem(key));
    Object.assign(meta.data, { stars: 50, rank: 5 });
    localStorage.setItem(key, JSON.stringify(meta));
  }, META_KEY);
  await page.reload({ waitUntil: 'domcontentloaded' });
  const ranks = page.locator('pv-safari-rank-picker [role="radio"]');
  await ranks.first().waitFor(SLOW);
  await ranks.nth(4).click();
  await check('start with all ranks and equipment');
  await page.locator('[data-region="kanto"]').click();
  await page.locator('pv-safari-camp .go').click(SLOW);
  let state = await savedState(page);
  expect(state.rank === 5 && state.kit === 6, `rank ${state.rank} with equipment ${state.kit}`);
  expect(state.balls === 17 && state.bait === 5, `${state.balls} balls and ${state.bait} bait`);
  state = await press(page, 'f');
  expect(state.lookAt === 1 && state.looks === 1, 'the binoculars showed nothing');
  await check('through the binoculars');
  const chosen = page.locator('pv-safari-way-picker [aria-checked="true"]');
  const way = (await chosen.innerText()).trim();
  const sight = page.locator('pv-safari-trail pv-safari-sight-list li', { hasText: way });
  const name = (await sight.locator('.name').innerText()).trim();
  // The first step after a camp is safe.
  await press(page, '3');
  const met = (await page.locator('pv-safari-trail .plate .name').innerText()).trim();
  expect(met === name, `the binoculars showed ${name}, but ${met} came`);
  return { met };
}
