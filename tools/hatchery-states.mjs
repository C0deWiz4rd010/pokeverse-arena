/**
 * Plays the Hatchery through its buttons: choosing the animals, the sheets of nest, training and
 * stable, a pair that does not fit, the question about an empty nest, a reload in the report of a week,
 * and then a whole free run of twelve weeks by the tip alone, which has to deliver the big order. On
 * its closing day an heir is chosen, who has to be there after a reload, on the result and in the
 * family tree. Then a second run with the gifts of 8,000 points and that heir, which is given up, and
 * at last the daily run, which knows neither: its first week by the buttons, and its closing day,
 * which is put into the save, with the coins and the finished card.
 * e2e-flows runs it as a test, and e2e-axe and i18n-scan look at every kind of screen on the way,
 * because opening the route shows only the first one.
 * Needs a browser context without a Hatchery save. The luck of a run is new every time, so the walk
 * reads the saved run instead of expecting a certain one. All data is part of the app.
 *
 *   PW_CHANNEL=chrome node tools/hatchery-states.mjs http://127.0.0.1:4200
 */
import { pathToFileURL } from 'node:url';
import { openBrowser } from './lib/browser.mjs';
import {
  COINS_KEY,
  DAILY_KEY,
  HEIR,
  META_KEY,
  RUN_KEY,
  SLOW,
  WEEKS,
  expect,
  faded,
  followTips,
  nearlyDone,
  patch,
  savedState,
  settle,
  shortenRests,
  stored,
  withChild,
} from './lib/hatchery.mjs';

/** A press on a button that does nothing now has to be told why, so it must be possible. */
const ANYWAY = { ...SLOW, force: true };

/** The focus brings a button out from behind the bar, as with the keyboard; a finger would scroll. */
async function press(page, selector) {
  await settle(page);
  await page.locator(selector).first().focus(SLOW);
  await page.locator(selector).first().click(SLOW);
  await settle(page);
}

/** Whatever was checked before may have kept the page busy, and its lock with it. */
async function tap(page, selector) {
  await settle(page);
  await page.locator(selector).first().click(SLOW);
}

const dialog = (page) => page.locator('[role="dialog"], [role="alertdialog"]');
const closeDialog = async (page) => {
  await page.keyboard.press('Escape');
  await dialog(page).waitFor({ ...SLOW, state: 'detached' });
};

/** The animals: too few are refused, then the suggestion. */
async function choose(page, check) {
  await page.locator('pv-hatchery-pick').waitFor(SLOW);
  await settle(page);
  await check('choosing the animals');
  await page.locator('[data-offer]').first().click(SLOW);
  await page.locator('[data-go]').click(ANYWAY);
  await page.locator('.bar .refusal').waitFor(SLOW);
  await check('choosing, a press refused');
  await press(page, '[data-suggest]');
  await page.locator('.sure[data-sure="certain"]').waitFor(SLOW);
  await check('choosing, the suggestion');
  await press(page, '[data-go]');
  await page.locator('.run').waitFor(SLOW);
  const state = await savedState(page);
  expect(state.phase === 'week' && state.stable.length === 6, 'the run did not begin with six');
  expect(state.orders.length === 3, `${state.orders.length} orders at the start instead of 3`);
}

/** Every sheet and tab of the first week. Nothing of it changes what the tip can do. */
async function lookAround(page, check) {
  await check('the first week');
  await press(page, '[data-week]');
  await page.locator('[role="alertdialog"]').waitFor(SLOW);
  await check('question about the empty nest');
  await page.keyboard.press('Escape');
  await page.locator('[role="alertdialog"]').waitFor({ ...SLOW, state: 'detached' });
  expect((await savedState(page)).week === 1, 'the week ended without an answer');

  await press(page, '[data-place="1"]');
  await dialog(page).waitFor(SLOW);
  await check('who comes to place 1');
  await tap(page, '[role="dialog"] [data-animal]');
  await page.locator('[data-place="2"]:focus').waitFor(SLOW);
  await press(page, '[data-place="2"]');
  await dialog(page).waitFor(SLOW);
  await check('who fits');
  const all = page.locator('[role="dialog"] button.all');
  if (await all.count()) {
    await press(page, '[role="dialog"] button.all');
    await check('who fits, all of them');
  }
  // Somebody who does not fit, if there is one: the nest has to say why.
  const misfit = page.locator('[role="dialog"] .off');
  if (await misfit.count()) {
    await tap(page, '[role="dialog"] .off');
    await page.locator('[data-fit="no"]').waitFor(SLOW);
    await check('a pair that does not fit');
  } else await closeDialog(page);
  await settle(page);

  await press(page, '[data-train]');
  await dialog(page).waitFor(SLOW);
  await check('who learns');
  await tap(page, '[role="dialog"] [data-animal]');
  await page.locator('[role="dialog"] .move, [role="dialog"] button.all').first().waitFor(SLOW);
  await check('which move');
  const more = page.locator('[role="dialog"] button.all');
  if (await more.count()) {
    await press(page, '[role="dialog"] button.all');
    await check('which move, all of them');
  }
  await closeDialog(page);

  await press(page, '#tab-stable');
  await page.locator('pv-hatchery-market').waitFor(SLOW);
  await check('stable');
  await press(page, '[data-chip]');
  await check('stable, a filter');
  await press(page, '[data-chip][aria-pressed="true"]');
  await press(page, 'pv-hatchery-stable [data-animal]');
  await dialog(page).waitFor(SLOW);
  await check('one animal');
  await press(page, '[data-menu="details"]');
  await page.locator('[data-values]').waitFor(SLOW);
  await check('all about one animal');
  await settle(page);
  await page.locator('[data-menu="sell"]').click(ANYWAY);
  await closeOrAnswer(page);
  // 100 Taler are too few for the third place.
  await page.locator('[data-upgrade="third"]').click(ANYWAY);
  await page.locator('.said[data-kind="refused"]').waitFor(SLOW);
  await check('stable, a press refused');

  await press(page, '#tab-orders');
  await page.locator('pv-hatchery-orders article').first().waitFor(SLOW);
  await check('orders');
  await press(page, '#tab-nest');
}

/** The sale may ask, may be refused, or may sell somebody no order needs. */
async function closeOrAnswer(page) {
  await settle(page);
  while (await dialog(page).count()) {
    await page.keyboard.press('Escape');
    await settle(page);
  }
}

/** End the week and stay in the report. Returns how long the page was busy with it. */
async function endWeek(page, check) {
  const before = await savedState(page);
  await settle(page);
  await page.evaluate(() => {
    window.weekStart = performance.now();
  });
  await page.locator('[data-week]').click(SLOW);
  const report = page.locator('pv-hatchery-week-report .btn-primary');
  await report.or(page.locator('[role="alertdialog"]')).first().waitFor(SLOW);
  if (await page.locator('[role="alertdialog"]').count()) {
    // The tip has nothing for the nest this week, so the page asks once whether that is meant.
    expect(!before.places[0] || !before.places[1], 'the end of the week asked after a tip');
    // An answer in the first moment is not taken: it may be the rest of a double tap.
    await tap(page, '[role="alertdialog"] .confirm');
    await report.waitFor(SLOW);
  }
  const ms = await page.evaluate(() => performance.now() - window.weekStart);
  const state = await savedState(page);
  expect(state.week === before.week + 1, 'the week did not end');
  await check(state.last.hatched.length ? 'week report, somebody has hatched' : 'week report');
  return Math.round(ms);
}

async function closeReport(page) {
  await press(page, 'pv-hatchery-week-report .btn-primary');
  await page.locator('#hatchery-week:focus').waitFor(SLOW);
}

/** Who stands in the stable on screen, and who should by the save: number, sex and line. */
const shownIn = (page) =>
  page.locator('pv-hatchery-stable [data-animal]').evaluateAll((rows) =>
    rows.map((row) => {
      const sex = row.querySelector('.sex')?.classList;
      const line = /(\d+)\.\w+$/.exec(row.querySelector('img').src)[1];
      return `${row.dataset.animal} ${sex?.contains('f') ? 'f' : sex ? 'm' : 'n'} ${line}`;
    }),
  );
const savedIn = ({ stable }) => stable.map(({ id, sex, dex }) => `${id} ${sex} ${dex}`);

/**
 * Reload in the report of a week: the save is the same, and so are the eggs and the animals on
 * screen. The report itself is not shown again; the page goes on with the new week.
 */
async function comeBack(page, check) {
  const state = await savedState(page);
  const eggs = page.locator('pv-hatchery-brood li:not(.none)');
  const laid = await eggs.allTextContents();
  expect(laid.length === state.eggs.length, 'the page does not show every egg in the report');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('pv-hatchery-start [data-resume]').waitFor(SLOW);
  await check('start with an open run');
  await press(page, '[data-new]');
  await dialog(page).waitFor(SLOW);
  await check('question before a new run');
  await tap(page, '[role="dialog"] .btn-primary');
  await page.locator('.run').waitFor(SLOW);
  const again = await savedState(page);
  expect(JSON.stringify(again) === JSON.stringify(state), 'the reload changed the run');
  const now = await eggs.allTextContents();
  expect(JSON.stringify(now) === JSON.stringify(laid), 'the reload shows other eggs');
  await press(page, '#tab-stable');
  const [seen, saved] = [await shownIn(page), savedIn(state)];
  expect(seen.join() === saved.join(), `the reload shows ${seen.join()} for ${saved.join()}`);
  await press(page, '#tab-nest');
  return laid.length;
}

/** Reputation from before the first run here: any delivery then opens the first gift, at 1,500. */
const BEFORE = 1499;
/** Three gifts: 11 animals to choose from, 150 Taler, and seven that come along. */
const THREE_GIFTS = 8000;

/** The closing day: an heir, who is still chosen after a reload. */
async function chooseHeir(page, check) {
  await patch(page, {
    [RUN_KEY]: { state: withChild(await savedState(page)) },
    [META_KEY]: { points: BEFORE },
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await press(page, '[data-resume]');
  await page.locator('.run.closing').waitFor(SLOW);
  await press(page, HEIR);
  const { heir } = await savedState(page);
  expect(heir !== null, 'nobody became the heir');
  await check('closing day, an heir is chosen');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await press(page, '[data-resume]');
  await page.locator(`[data-heir="${heir}"][aria-checked="true"]`).waitFor(SLOW);
}

/** From the result into the family tree and back. */
async function lookAtTree(page, check) {
  await press(page, '.tree-link');
  await page.locator('pv-hatchery-lineage li').first().waitFor(SLOW);
  await faded(page);
  expect((await page.locator('pv-hatchery-lineage li').count()) === 1, 'not one heir in the tree');
  await check('family tree');
  await press(page, 'pv-hatchery-lineage .back');
  await page.locator('pv-hatchery-end .tree-link:focus').waitFor(SLOW);
}

/** A run with gifts and heir up to its first week. */
async function startWithGifts(page, check) {
  await patch(page, { [META_KEY]: { points: THREE_GIFTS } });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('pv-hatchery-gifts .heir').waitFor(SLOW);
  await check('start with gifts and an heir');
  await press(page, '[data-new]');
  await page.locator('pv-hatchery-pick .heir').waitFor(SLOW);
  expect((await page.locator('[data-offer]').count()) === 11, 'not 11 animals to choose from');
  await check('choosing seven, with an heir');
  await press(page, '[data-suggest]');
  await page.locator('.sure[data-sure="certain"]').waitFor(SLOW);
  await press(page, '[data-go]');
  await page.locator('.run').waitFor(SLOW);
  const { stable, money } = await savedState(page);
  expect(stable.length === 8 && money === 150, `${stable.length} animals and ${money} Taler`);
}

/** Three stars and the big order. */
const MOST_COINS = 80;

/** The scored run of today: from its card to its payout, and what the card says then. */
async function walkDaily(page, check) {
  const card = page.locator('pv-hatchery-daily');
  await press(page, '[data-daily]');
  await page.locator('.run').waitFor(SLOW);
  const start = await savedState(page);
  expect(start.weeks === 6 && start.stable.length === 6, 'the daily run is no run of six weeks');
  expect(start.orders.length === 3, 'the daily run does not open with two clients');
  expect(start.level === 0 && start.money === 100, 'the daily run has a gift');
  await check('first week of the daily run');
  await press(page, '#tab-orders');
  await check('orders of the daily run');
  await followTips(page, () => press(page, '[data-tip]'));
  await endWeek(page, (label) => check(`${label}, daily run`));

  await page.evaluate(
    ([key, state]) => {
      const save = JSON.parse(localStorage.getItem(key));
      save.data.state = state;
      localStorage.setItem(key, JSON.stringify(save));
    },
    [RUN_KEY, nearlyDone(await savedState(page))],
  );
  await page.reload({ waitUntil: 'domcontentloaded' });
  await card.locator('[data-daily]').waitFor(SLOW);
  expect(!(await page.locator('[data-resume]').count()), 'the daily run has two cards');
  await check('start with an open daily run');
  await press(page, '[data-daily]');
  await page.locator('.run.closing').waitFor(SLOW);
  expect(!(await page.locator('[data-heir]').count()), 'the daily run asks for an heir');
  await check('closing day of the daily run');
  await press(page, '[data-deliver]');
  await press(page, '[data-week]');
  await page.locator('pv-hatchery-end pv-payout-line .coins').waitFor(SLOW);
  await check('result of the daily run');

  const [run, meta] = [await stored(page, RUN_KEY), await stored(page, META_KEY)];
  const [record, coins] = [await stored(page, DAILY_KEY), await stored(page, COINS_KEY)];
  expect(record?.finished && record.key === run.day, 'the day is not finished');
  expect(record.result === run.state.points, `the day has ${record.result} points`);
  expect(coins?.total === MOST_COINS, `the daily run paid ${coins?.total} coins`);
  expect(meta.settled === run.seed, 'the daily run was not recorded');
  await press(page, 'pv-hatchery-end [data-pad-back]');
  await card.locator('.done').waitFor(SLOW);
  await check('start with a finished daily run');
  return coins.total;
}

/**
 * `look(label)` is awaited on every kind of screen, once. Throws when the run does not go as it
 * should.
 */
export async function walkHatchery(page, base, look = async () => {}) {
  await shortenRests(page);
  const seen = new Set();
  const check = async (label) => {
    if (seen.has(label)) return;
    seen.add(label);
    await look(label);
  };
  await page.goto(`${base}/#/hatchery`, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-new]').waitFor({ timeout: 60000 });
  await check('start');
  await press(page, '[data-new]');
  await choose(page, check);
  await lookAround(page, check);

  const follow = () =>
    followTips(
      page,
      () => press(page, '[data-tip]'),
      () => check('a tip'),
      async (before, after) => {
        if (after.delivered.length > before.delivered.length) await check('a delivery');
      },
    );
  let longest = 0;
  let eggs = null;
  for (let week = 1; week <= WEEKS; week++) {
    await follow();
    longest = Math.max(longest, await endWeek(page, check));
    // Many eggs hatch in the week in which they are laid, so wait for one that has not. In about one
    // run of forty there is none at all: then the last week will do, and only the animals are compared.
    const isTime = (await savedState(page)).eggs.length > 0 || week + 1 === WEEKS;
    if (eggs === null && isTime) eggs = await comeBack(page, check);
    else await closeReport(page);
  }
  expect(eggs !== null, 'the page was never loaded again');
  await page.locator('.run.closing').waitFor(SLOW);
  await check('closing day');
  await follow();
  await chooseHeir(page, check);
  await press(page, '[data-week]');
  await page.locator('pv-hatchery-end').waitFor(SLOW);
  await check('result');
  const [run, meta] = [await stored(page, RUN_KEY), await stored(page, META_KEY)];
  const { points, delivered, missed } = run.state;
  expect(run.state.closed, 'the run was not finished');
  expect(meta?.settled === run.seed && meta.runs === 1, 'the run was not recorded once');
  expect(meta.points === points + BEFORE && meta.best === points, 'the points were not recorded');
  expect(meta.heir && meta.lineage.length === 1, 'the heir was not recorded once');
  expect(
    delivered.some(({ order }) => order.kind === 3),
    'the big order was not delivered',
  );

  await lookAtTree(page, check);
  await press(page, 'pv-hatchery-end .btn:not(.btn-primary)');
  await page.locator('pv-hatchery-start .last').waitFor(SLOW);
  await check('start with a last run');
  await startWithGifts(page, check);
  await press(page, '#tab-orders');
  await press(page, '.give-up');
  await page.locator('[role="alertdialog"]').waitFor(SLOW);
  await check('question before giving up');
  await tap(page, '[role="alertdialog"] .confirm');
  await page.locator('pv-hatchery-end').waitFor(SLOW);
  await check('result of a run given up');
  const after = await stored(page, META_KEY);
  expect(after.points === THREE_GIFTS, 'the points of a run given up were counted');
  expect(after.lineage.length === 1 && after.heir, 'the heir did not outlive the run');
  await press(page, 'pv-hatchery-end [data-pad-back]');
  const coins = await walkDaily(page, check);
  return { points, delivered: delivered.length, missed, longest, eggs, coins };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const base = process.argv[2] ?? process.env.SHOTS_BASE ?? 'http://127.0.0.1:4200';
  const browser = await openBrowser();
  try {
    const context = await browser.newContext({ viewport: { width: 375, height: 812 } });
    const page = await context.newPage();
    const faults = [];
    page.on('pageerror', (error) => faults.push(error.message));
    let screens = 0;
    const seen = await walkHatchery(page, base, async () => void (screens += 1));
    expect(!faults.length, faults.join('\n'));
    console.log(
      `hatchery ok: ${screens} screens, ${seen.delivered} orders delivered, ${seen.missed} missed, ` +
        `${seen.points} points; ${seen.coins} coins for the daily run; ${seen.eggs} eggs in the report with the reload; longest week change with short rests ${seen.longest} ms`,
    );
  } finally {
    await browser.close();
  }
}
