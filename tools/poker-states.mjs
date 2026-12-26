/**
 * Plays Dex Poker through its buttons: a deck, a swap, the best hand until the round is won, a shop
 * with a card, an evolution and a release, a reload, the first boss, and giving up. Then the Daily
 * Dex Poker with its coins. e2e-flows runs it as a test; e2e-axe and i18n-scan look at every screen
 * on the way, because opening the route shows only the first one.
 * Needs a browser context without a Dex Poker save. The luck of a run is new every time, so the
 * walk reads the saved run instead of expecting a certain one. All data is part of the app.
 */
const RUN_KEY = 'pv:modes:poker:run';
const META_KEY = 'pv:modes:poker:meta';
const DAILY_KEY = 'pv:modes:poker:daily';
const COINS_KEY = 'pv:modes:coins';
/** The round of the first boss. */
const FIRST_BOSS = 3;
/** Whoever always plays the best hand loses before the first boss in fewer than 1 of 100 runs. */
const TRIES = 4;
const SLOW = { timeout: 20000 };
/** A press on a button that does nothing now has to be told why, so it must be possible. */
const ANYWAY = { ...SLOW, force: true };

const stored = (page, key) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null')?.data ?? null, key);
const savedState = async (page) => (await stored(page, RUN_KEY))?.state;

function expect(ok, what) {
  if (!ok) throw new Error(`poker: ${what}`);
}

/** The answer to a press in the shop has to be in sight: nothing covers it at any of its corners. */
async function expectSaid(page, what) {
  await page.locator('pv-poker-said p').waitFor(SLOW);
  const covered = await page.locator('pv-poker-said p').evaluate((line) => {
    const { left, right, top, bottom } = line.getBoundingClientRect();
    const points = [left + 6, right - 6].flatMap((x) => [top + 2, bottom - 2].map((y) => [x, y]));
    return points.some(([x, y]) => !line.contains(document.elementFromPoint(x, y)));
  });
  expect(!covered, `the answer is out of sight: ${what}`);
}

/** Press something that is saved, and wait until presses count again. */
async function act(page, selector) {
  const { rev } = await savedState(page);
  await page.locator(selector).click(SLOW);
  await page.waitForFunction(
    ([k, old]) => JSON.parse(localStorage.getItem(k)).data.state.rev > old,
    [RUN_KEY, rev],
    SLOW,
  );
  // The run is saved before the page is drawn again: without this the old screen still counts.
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  await page.locator('pv-poker:not([data-locked])').waitFor(SLOW);
  const state = await savedState(page);
  expect(state.rev === rev + 1, `one press on ${selector} counted ${state.rev - rev} times`);
  return state;
}

const closeDialog = async (page) => {
  await page.keyboard.press('Escape');
  await page.locator('[role="dialog"]').waitFor({ ...SLOW, state: 'detached' });
};

/** The star and Play until the round is over. */
async function playRound(page) {
  let state = await savedState(page);
  while (state.phase === 'play') {
    await page.locator('[data-key="b"]').click(SLOW);
    state = await act(page, '[data-key="p"]');
  }
  await page.locator(state.phase === 'shop' ? 'pv-poker-shop' : 'pv-poker-result').waitFor(SLOW);
  return state;
}

/** Everything the shop can do, as far as the Marks go. */
async function visitShop(page, check) {
  let state = await savedState(page);
  await check('shop');
  const size = state.deck.length;

  await page.locator('[data-item="evolve"]').click(SLOW);
  await page.locator('[role="dialog"] [data-slot]').first().click(SLOW);
  await page.locator('[role="dialog"] [data-branch]').first().click(SLOW);
  await check('evolving a card');
  state = await act(page, '[role="dialog"] .done');
  expect(state.shop.evolved && state.deck.length === size, 'no card evolved');
  await expectSaid(page, 'evolving');
  await page.locator('[data-item="evolve"]').click(ANYWAY);
  await page.locator('.deck pv-poker-said .refused').waitFor(SLOW);
  await expectSaid(page, 'a second evolution');
  await check('shop, a second evolution refused');

  if (state.money >= 2) {
    await page.locator('[data-item="release"]').click(SLOW);
    await page.locator('[role="dialog"] [data-slot]').nth(0).click(SLOW);
    await page.locator('[role="dialog"] [data-slot]').nth(1).click(SLOW);
    await check('releasing cards');
    state = await act(page, '[role="dialog"] .done');
    expect(state.deck.length === size - 2, 'two cards were not released');
    await expectSaid(page, 'releasing');
  }
  const card = page.locator('.offers .btn:not([aria-disabled])').first();
  if (await card.count()) {
    const before = state.deck.length;
    state = await act(page, `[data-item="${await card.getAttribute('data-item')}"]`);
    expect(state.deck.length === before + 1, 'the card is not in the deck');
    await expectSaid(page, 'buying a card');
    await check('shop, a card bought');
  }
  await page.locator('pv-poker-shop .look').click(SLOW);
  await page.locator('[role="dialog"]').waitFor(SLOW);
  await check('the deck');
  await closeDialog(page);
}

/** Reload, look at the question before a new run, and go on with the old one. */
async function comeBack(page, check) {
  const state = await savedState(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('pv-poker-start .open').waitFor(SLOW);
  await check('start with an open run');
  await page.locator('[data-deck="tide"]').click(SLOW);
  await page.locator('[role="dialog"]').waitFor(SLOW);
  await check('question before a new run');
  await page.locator('[role="dialog"] .btn-primary').click(SLOW);
  await page.locator(state.phase === 'shop' ? 'pv-poker-shop' : 'pv-poker-table').waitFor(SLOW);
  const again = await savedState(page);
  expect(JSON.stringify(again) === JSON.stringify(state), 'the reload changed the run');
}

/** Rounds that are put into the save of the daily run, and the coins they have to bring. */
const DAILY = { rounds: 10, coins: 60 };

/**
 * The daily run: started and played by its buttons, left with a reload, and lost in round 11. The
 * rounds between are written into the save, because playing them takes minutes and is luck.
 */
async function walkDaily(page, check) {
  const card = page.locator('pv-poker-daily');
  // The start page ignores presses for a moment: the button before it lay in the same place.
  await page.locator('pv-poker:not([data-locked])').waitFor(SLOW);
  await card.locator('.btn-primary').click(SLOW);
  await page.locator('pv-poker-table').waitFor(SLOW);
  const { stake, deckId } = await savedState(page);
  expect(stake === 1, 'the daily run is not at stake 1');
  // A single card never wins the round, whatever this day deals; the best hand might.
  await page.locator('[data-card="1"]').click(SLOW);
  await act(page, '[data-key="p"]');

  const round = DAILY.rounds + 1;
  await page.evaluate(
    ([key, over]) => {
      const save = JSON.parse(localStorage.getItem(key));
      Object.assign(save.data.state, over);
      localStorage.setItem(key, JSON.stringify(save));
    },
    [RUN_KEY, { round, cleared: DAILY.rounds, eggs: DAILY.rounds, hands: 1, score: 0 }],
  );
  await page.reload({ waitUntil: 'domcontentloaded' });
  await card.getByText(String(round)).waitFor(SLOW);
  expect(!(await page.locator('pv-poker-start .open').count()), 'the daily run has two cards');
  await check('start with an open daily run');
  await card.locator('.btn-primary').click(SLOW);
  await page.locator('pv-poker-table').waitFor(SLOW);
  await page.locator('[data-card="1"]').click(SLOW);
  const state = await act(page, '[data-key="p"]');
  expect(state.phase === 'end', 'one card won round 11');
  await page.locator('pv-poker-result pv-payout-line .coins').waitFor(SLOW);
  await check('result of the daily run');

  const [run, meta] = [await stored(page, RUN_KEY), await stored(page, META_KEY)];
  const [record, coins] = [await stored(page, DAILY_KEY), await stored(page, COINS_KEY)];
  expect(record?.finished && record.key === run.day, 'the day is not finished');
  expect(record.result === DAILY.rounds, `the day has ${record.result} rounds`);
  expect(coins?.total === DAILY.coins, `the daily run paid ${coins?.total} coins`);
  expect(meta.settled === run.seed, 'the daily run was not recorded');
  await page.locator('pv-poker-result .actions button').click(SLOW);
  await card.locator('.done').waitFor(SLOW);
  await check('start with a finished daily run');
  return { deck: deckId, rounds: record.result, coins: coins.total };
}

/** `check(label)` is awaited on every screen. Throws when the run does not go as it should. */
export async function walkPoker(page, base, check = async () => {}) {
  await page.goto(`${base}/#/poker`, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-deck="meadow"]').waitFor(SLOW);
  await check('start');
  await page.locator('[data-deck="meadow"]').click();
  await page.locator('pv-poker-table').waitFor(SLOW);
  await check('table');
  await page.locator('[data-card="1"]').click();
  await check('table, a card chosen');
  let state = await act(page, '[data-key="t"]');
  expect(state.swaps === 2 && state.hands === 4, 'a swap did not cost one swap');
  await check('table after a swap');
  await page.locator('[data-key="p"]').click(ANYWAY);
  await page.locator('.preview .refused').waitFor(SLOW);
  await check('table, a press refused');
  await page.locator('[data-key="i"]').click();
  await page.locator('[role="dialog"]').waitFor(SLOW);
  await check('details');
  await closeDialog(page);

  let runs = 0;
  let isShopSeen = false;
  let isBack = false;
  while (state.round < FIRST_BOSS) {
    state = await playRound(page);
    if (state.phase === 'end') {
      runs += 1;
      expect(runs < TRIES, `${runs} runs were lost before the first boss`);
      await page.locator('pv-poker-result .btn-primary').click();
      await page.locator('pv-poker-table').waitFor(SLOW);
      state = await savedState(page);
      continue;
    }
    if (!isShopSeen) await visitShop(page, check);
    isShopSeen = true;
    if (!isBack) await comeBack(page, check);
    isBack = true;
    state = await act(page, 'pv-poker-shop .go');
    expect(state.phase === 'play' && state.hand.length === 8, 'the next round was not dealt');
  }
  await check('table of the first boss');

  await page.locator('[data-key="i"]').click();
  await page.locator('[role="dialog"] .danger').click(SLOW);
  await page.locator('[role="alertdialog"]').waitFor(SLOW);
  await check('question before giving up');
  await page.locator('[role="alertdialog"] .confirm').click();
  await page.locator('pv-poker-result').waitFor(SLOW);
  await check('result');

  const [run, meta] = [await stored(page, RUN_KEY), await stored(page, META_KEY)];
  expect(run.state.quit && run.state.cleared === FIRST_BOSS - 1, 'giving up cost rounds');
  expect(meta?.settled === run.seed && meta.runs === runs + 1, 'the run was not recorded once');
  expect(meta.rounds >= run.state.cleared, 'the rounds were not counted');
  expect(meta.hints.star && meta.hints.swap, 'a hint would come back that was done');
  // A result that has just come ignores presses for a moment.
  await page.locator('pv-poker:not([data-locked])').waitFor(SLOW);
  await page.locator('pv-poker-result .actions .btn').first().click();
  await page.locator('pv-poker-start .over').waitFor(SLOW);
  await check('start with a result');
  const daily = await walkDaily(page, check);
  return { runs: meta.runs, rounds: meta.rounds, best: meta.bestHand, daily };
}
