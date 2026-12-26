/**
 * Plays a whole run of Dex Poker with a gamepad only: no key is touched from the deck to the result and
 * into the next run, and the mouse only once at the table, because after a click the browser draws no
 * ring by itself. The gamepad is simulated, because a test browser has none.
 * The luck of a run is new every time, so it is played until it is won or lost, and again until the
 * shop was seen. After every push the focus has to be somewhere in the game, in sight and with a ring.
 * At the end it leafs through the combo book and chooses a stake.
 * With `isShort` the run is given up in round 2, which e2e-flows has the time for.
 *
 *   PW_CHANNEL=chrome node tools/poker-pad.mjs http://localhost:4200
 */
import { pathToFileURL } from 'node:url';
import { openBrowser } from './lib/browser.mjs';

const RUN_KEY = 'pv:modes:poker:run';
const META_KEY = 'pv:modes:poker:meta';
const SLOW = { timeout: 20000 };
/** Positions in the standard layout of a gamepad. */
const BUTTON = { a: 0, b: 1, x: 2, y: 3, lb: 4, start: 9, up: 12, down: 13, left: 14, right: 15 };
/** Hardly any run is lost before its first shop. */
const TRIES = 4;
/** More pushes than it takes to cross any list here. */
const FAR = 45;

function expect(ok, what) {
  if (!ok) throw new Error(`poker with a gamepad: ${what}`);
}

const plugIn = () => {
  const pad = { connected: true, axes: [0, 0, 0, 0], buttons: [] };
  for (let i = 0; i < 17; i++) pad.buttons.push({ pressed: false, value: 0 });
  window.testPad = pad;
  Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] });
};

const savedRun = (page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null')?.data ?? null, RUN_KEY);

/** Holds a button for two frames, as short as a thumb can. */
async function push(page, name) {
  await page.evaluate(async (i) => {
    const frame = () => new Promise((done) => requestAnimationFrame(done));
    const button = window.testPad.buttons[i];
    button.pressed = true;
    await frame();
    await frame();
    button.pressed = false;
    await frame();
    await frame();
  }, BUTTON[name]);
}

/** The focus has to be in the game, in sight and with a ring. */
async function expectRing(page, where) {
  const lost = await page.evaluate(() => {
    const el = document.activeElement;
    if (!el?.closest('pv-poker, [role="alertdialog"]')) return 'the focus left the game';
    const name = (el.getAttribute('aria-label') ?? el.textContent).trim().slice(0, 40);
    if (!el.matches(':focus-visible')) return `"${name}" has no ring`;
    const { left, top, width, height } = el.getBoundingClientRect();
    // A lucky hand can bring an achievement; its toast goes by itself.
    const [hit] = document
      .elementsFromPoint(left + width / 2, top + height / 2)
      .filter((one) => !one.closest('pv-toasts'));
    return el === hit || el.contains(hit) ? null : `"${name}" is covered`;
  });
  expect(!lost, `${lost} ${where}`);
}

/** Pushes until the focus is on `selector`; every stop on the way has to be one that can be seen. */
async function steer(page, selector, way) {
  for (let i = 0; i < FAR; i++) {
    if (await page.evaluate((q) => !!document.activeElement?.matches(q), selector)) return i;
    await push(page, way);
    await expectRing(page, `on the way to ${selector}`);
  }
  throw new Error(`poker with a gamepad: ${selector} is out of reach`);
}

/** Pushes a button that is saved, and waits until presses count again. */
async function act(page, name) {
  const { state } = await savedRun(page);
  await push(page, name);
  await page.waitForFunction(
    ([key, rev]) => JSON.parse(localStorage.getItem(key)).data.state.rev > rev,
    [RUN_KEY, state.rev],
    SLOW,
  );
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  await page.locator('pv-poker:not([data-locked])').waitFor(SLOW);
  const next = (await savedRun(page)).state;
  expect(next.rev === state.rev + 1, `one push on ${name} counted ${next.rev - state.rev} times`);
  return next;
}

/** Pushes a button that opens or closes a dialog; the focus is at `selector` then, for all to see. */
async function pushTo(page, name, selector) {
  await push(page, name);
  await page.waitForFunction((q) => document.activeElement?.matches(q), selector, SLOW);
  await expectRing(page, `after ${name}`);
}

/**
 * The details of the round, the deck, and the question before giving up; and back to the table with the
 * choice as it was.
 */
async function readDetails(page) {
  const chosen = await page.locator('[data-card][aria-pressed="true"]').count();
  const help = 'pv-poker-table [data-key="i"]';
  const look = 'pv-poker-details .foot .btn:not(.danger)';
  await page.locator('pv-poker-table .points').click(SLOW);
  await pushTo(page, 'y', 'pv-poker-details header button');
  await steer(page, look, 'up');
  await pushTo(page, 'a', 'pv-poker-pick-cards header button');
  await pushTo(page, 'b', help);
  await pushTo(page, 'y', 'pv-poker-details header button');
  // Side by side, so the last step goes to the left.
  await steer(page, look, 'up');
  await steer(page, 'pv-poker-details .foot .danger', 'left');
  await pushTo(page, 'a', '[role="alertdialog"] .ghost');
  await pushTo(page, 'b', 'pv-poker-details .foot .danger');
  await pushTo(page, 'b', help);
  expect(!(await page.locator('[role="dialog"]').count()), 'a dialog stayed open');
  expect(
    (await page.locator('[data-card][aria-pressed="true"]').count()) === chosen,
    'the details changed the choice',
  );
}

/** Swaps up to three cards that the best hand does not need, chosen with the D-pad. */
async function swapOthers(page) {
  const others = await page
    .locator('[data-card][aria-pressed="false"]')
    .evaluateAll((all) => all.map((card) => Number(card.dataset.card)));
  await push(page, 'b');
  expect(!(await page.locator('[data-card][aria-pressed="true"]').count()), 'B kept the choice');
  for (const n of others.slice(0, 3)) {
    // First into the row, then along it.
    const now = () => page.evaluate(() => Number(document.activeElement?.dataset?.card ?? 0));
    if (!(await now())) await push(page, 'down');
    if ((await now()) > 4 !== n > 4) await push(page, n > 4 ? 'down' : 'up');
    await steer(page, `[data-card="${n}"]`, (await now()) < n ? 'right' : 'left');
    await push(page, 'a');
  }
  return act(page, 'x');
}

/**
 * Up and down alone come to every row of buttons in the shop; left and right go along a row. The focus
 * goes back to the heading, as if the shop had just come.
 */
async function expectReach(page) {
  const buttons = page.locator('pv-poker-shop button');
  const rows = await buttons.evaluateAll((all) =>
    all.map((el) => {
      const part = el.closest('.bar, section');
      const { top, height } = el.getBoundingClientRect();
      const middle = Math.round(top + height / 2 - part.getBoundingClientRect().top);
      el.dataset.testRow = `${part.className} ${middle}`;
      return el.dataset.testRow;
    }),
  );
  for (const way of ['down', 'up']) {
    const seen = new Set();
    for (let i = 0; i < rows.length + 3; i++) {
      await push(page, way);
      await expectRing(page, `on the way ${way} through the shop`);
      seen.add(await page.evaluate(() => document.activeElement.dataset.testRow));
    }
    const missed = rows.filter((row) => !seen.has(row));
    expect(!missed.length, `${way} never comes to the shop's ${missed.join(', ')}`);
  }
  await page.locator('pv-poker-shop h2').evaluate((el) => el.focus());
}

/** Through the details and the question to the end of the run. */
async function giveUp(page) {
  await pushTo(page, 'y', 'pv-poker-details header button');
  await steer(page, 'pv-poker-details .foot .btn:not(.danger)', 'up');
  await steer(page, 'pv-poker-details .foot .danger', 'left');
  await pushTo(page, 'a', '[role="alertdialog"] .ghost');
  await steer(page, '[role="alertdialog"] .confirm', 'right');
  const { quit } = await act(page, 'a');
  expect(quit, 'the run was not given up');
}

/** Plays rounds until the run is over. True when a shop was on the way. */
async function playRun(page, check, isShort) {
  let isShopSeen = false;
  let { state } = await savedRun(page);
  while (state.phase !== 'end') {
    if (isShort && state.round > 1 && state.phase === 'play') {
      await page.locator('pv-poker-table').waitFor(SLOW);
      await giveUp(page);
      break;
    }
    if (state.phase === 'play') {
      await page.locator('pv-poker-table').waitFor(SLOW);
      await push(page, 'lb');
      const wins = await page.locator('.preview.wins').count();
      if (!state.rev) await readDetails(page);
      state = !wins && state.swaps ? await swapOthers(page) : await act(page, 'start');
      continue;
    }
    await page.locator('pv-poker-shop').waitFor(SLOW);
    if (!isShopSeen) await check('shop');
    isShopSeen = true;
    // Straight from the heading to the card that fits.
    if (state.round === 1) await expectReach(page);
    await push(page, 'down');
    const first = page.locator('[data-item="card-0"]');
    expect(
      await first.evaluate((el) => el === document.activeElement),
      'the first step went wrong',
    );
    if (!(await first.getAttribute('aria-disabled'))) {
      const before = state.deck.length;
      state = await act(page, 'a');
      expect(state.deck.length === before + 1, 'the card was not bought');
    }
    await steer(page, '.go', 'up');
    state = await act(page, 'a');
    expect(state.phase === 'play', 'the next round was not dealt');
  }
  await page.locator('pv-poker-result').waitFor(SLOW);
  return isShopSeen;
}

/** Two won stakes are written into the save: steps to the third one, starts with it, and to the book. */
async function chooseStake(page, base) {
  await page.evaluate((key) => {
    const save = JSON.parse(localStorage.getItem(key));
    save.data.stake.tide = 3;
    localStorage.setItem(key, JSON.stringify(save));
  }, META_KEY);
  await page.goto(`${base}/#/poker?book=all`, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('pv-poker-book').waitFor(SLOW);
  await push(page, 'down');
  await page.waitForFunction(() => window.scrollY > 100, undefined, SLOW);
  await push(page, 'b');
  // The app fades from one address to the next, and nothing can be hit meanwhile.
  await page.waitForFunction(
    () =>
      document.activeElement?.matches('.album') &&
      !document.documentElement.matches(':active-view-transition'),
    undefined,
    SLOW,
  );
  await expectRing(page, 'after the combo book');
  await steer(page, '[data-deck]', 'up');
  await steer(page, '[data-deck="tide"]', 'left');
  await push(page, 'a');
  await page.locator('[role="dialog"] .btn-primary:focus').waitFor(SLOW);
  await page.locator('pv-poker:not([data-locked])').waitFor(SLOW);
  await steer(page, '[data-stake="1"]', 'up');
  await steer(page, '[data-stake="3"]', 'down');
  // Below the last open stake the list only scrolls, so that the closed ones can be read.
  const go = page.locator('[role="dialog"] .btn-primary:focus');
  for (let i = 0; i < FAR && !(await go.count()); i++) await push(page, 'down');
  await expectRing(page, 'after the closed stakes');
  await push(page, 'a');
  // The run before is still open, so the page asks.
  await page.locator('pv-poker-replace [role="dialog"]').waitFor(SLOW);
  await steer(page, 'pv-poker-replace .foot .btn:not(.btn-primary)', 'left');
  await push(page, 'a');
  await page.locator('pv-poker-table').waitFor(SLOW);
  const { stake, deckId } = (await savedRun(page)).state;
  expect(stake === 3 && deckId === 'tide', `the run is ${deckId} at stake ${stake}`);
}

/** `check(label)` is awaited on some screens. Throws when something cannot be done with the pad. */
export async function playPokerByPad(page, base, check = async () => {}, isShort = false) {
  await page.addInitScript(plugIn);
  await page.goto(`${base}/#/poker`, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-deck="tide"]').waitFor(SLOW);
  await steer(page, '[data-deck="tide"]', 'right');
  await push(page, 'a');
  await page.locator('pv-poker-table').waitFor(SLOW);
  await check('table');
  for (let runs = 1; ; runs++) {
    const isShopSeen = await playRun(page, check, isShort);
    await check('result');
    const { seed, state } = await savedRun(page);
    await steer(page, 'pv-poker-result .btn-primary', 'down');
    await push(page, 'a');
    if (state.won) {
      // The win has opened a stake, so the next run asks for it.
      await page.locator('[role="dialog"] [role="radio"]').first().waitFor(SLOW);
      await page.locator('pv-poker:not([data-locked])').waitFor(SLOW);
      await push(page, 'a');
    }
    await page.locator('pv-poker-table').waitFor(SLOW);
    expect((await savedRun(page)).seed !== seed, 'the next run did not start');
    if (isShopSeen) {
      await chooseStake(page, base);
      return { runs, cleared: state.cleared, won: state.won };
    }
    expect(runs < TRIES, `${runs} runs were lost before a shop`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const base = process.argv[2] ?? process.env.SHOTS_BASE ?? 'http://localhost:4200';
  const browser = await openBrowser();
  try {
    for (const [width, height] of [
      [1280, 800],
      [568, 320],
    ]) {
      const context = await browser.newContext({ viewport: { width, height } });
      const { runs, cleared, won } = await playPokerByPad(await context.newPage(), base);
      console.log(
        `${width}x${height}: ${runs} runs with the gamepad only, ${cleared} rounds won in the last one${won ? ', the whole run' : ''}`,
      );
      await context.close();
    }
  } finally {
    await browser.close();
  }
}
