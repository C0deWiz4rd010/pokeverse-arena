/**
 * Plays the Hatchery through its buttons: choosing the animals, the sheets of nest, training and
 * stable, a pair that does not fit, the question about an empty nest, a reload, and then a whole free
 * run of twelve weeks by the tip alone, which has to deliver every order. At last a second run that is
 * given up.
 * Step E4-3b lets e2e-flows run it as a test, and e2e-axe and i18n-scan look at every screen on the
 * way, because opening the route shows only the first one.
 * Needs a browser context without a Hatchery save. The luck of a run is new every time, so the walk
 * reads the saved run instead of expecting a certain one. All data is part of the app.
 *
 *   PW_CHANNEL=chrome node tools/hatchery-states.mjs http://127.0.0.1:4200
 */
import { pathToFileURL } from 'node:url';
import { openBrowser } from './lib/browser.mjs';

const RUN_KEY = 'pv:modes:hatchery:run';
const META_KEY = 'pv:modes:hatchery:meta';
const WEEKS = 12;
/** More presses on the tip than this in one week mean that it goes round in circles. */
const MOST_TIPS = 12;
const SLOW = { timeout: 20000 };
/** A press on a button that does nothing now has to be told why, so it must be possible. */
const ANYWAY = { ...SLOW, force: true };

const stored = (page, key) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null')?.data ?? null, key);
const savedState = async (page) => (await stored(page, RUN_KEY))?.state;

function expect(ok, what) {
  if (!ok) throw new Error(`hatchery: ${what}`);
}

/** Two frames later the page has drawn the last press, and its lock can be trusted. */
async function settle(page) {
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  await page.locator('pv-hatchery:not([data-locked])').waitFor(SLOW);
}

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

/** Do what the tip says until it only wants the week to end. */
async function followTips(page, check) {
  for (let i = 0; i < MOST_TIPS; i++) {
    await press(page, '[data-tip]');
    await page.locator('.said[data-kind="tip"]').waitFor(SLOW);
    if (i === 0) await check('a tip');
    if (!(await page.locator('[data-tip].btn-primary').count())) return;
    const { rev, delivered } = await savedState(page);
    await press(page, '[data-tip]');
    if (await page.locator('[role="alertdialog"]').count()) expect(false, 'the tip had to ask');
    const next = await savedState(page);
    expect(next.rev > rev, 'the second press on the tip did nothing');
    if (next.delivered.length > delivered.length) await check('a delivery');
  }
  expect(false, `more than ${MOST_TIPS} tips in one week`);
}

/** End the week and read the report. Returns how long the page was busy with it. */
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
  await press(page, 'pv-hatchery-week-report .btn-primary');
  await page.locator('#hatchery-week:focus').waitFor(SLOW);
  return Math.round(ms);
}

/** Reload, look at the question before a new run, and go on with the old one. */
async function comeBack(page, check) {
  const state = await savedState(page);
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
}

/** `check(label)` is awaited on every screen. Throws when the run does not go as it should. */
export async function walkHatchery(page, base, check = async () => {}) {
  await page.goto(`${base}/#/hatchery`, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-new]').waitFor({ timeout: 60000 });
  await check('start');
  await press(page, '[data-new]');
  await choose(page, check);
  await lookAround(page, check);

  let longest = 0;
  for (let week = 1; week <= WEEKS; week++) {
    await followTips(page, check);
    longest = Math.max(longest, await endWeek(page, check));
    if (week === 3) await comeBack(page, check);
  }
  await page.locator('.run.closing').waitFor(SLOW);
  await check('closing day');
  await followTips(page, check);
  await press(page, '[data-week]');
  await page.locator('pv-hatchery-end').waitFor(SLOW);
  await check('result');
  const [run, meta] = [await stored(page, RUN_KEY), await stored(page, META_KEY)];
  const { points, delivered, missed } = run.state;
  expect(run.state.closed, 'the run was not finished');
  expect(meta?.settled === run.seed && meta.runs === 1, 'the run was not recorded once');
  expect(meta.points === points && meta.best === points, 'the points were not recorded');
  expect(
    delivered.some(({ order }) => order.kind === 3),
    'the big order was not delivered',
  );

  await press(page, 'pv-hatchery-end .btn:not(.btn-primary)');
  await page.locator('pv-hatchery-start .last').waitFor(SLOW);
  await check('start with a last run');
  await press(page, '[data-new]');
  await page.locator('pv-hatchery-pick').waitFor(SLOW);
  await press(page, '[data-suggest]');
  await page.locator('.sure[data-sure="certain"]').waitFor(SLOW);
  await press(page, '[data-go]');
  await press(page, '#tab-orders');
  await press(page, '.give-up');
  await page.locator('[role="alertdialog"]').waitFor(SLOW);
  await check('question before giving up');
  await tap(page, '[role="alertdialog"] .confirm');
  await page.locator('pv-hatchery-end').waitFor(SLOW);
  await check('result of a run given up');
  const after = await stored(page, META_KEY);
  expect(after.points === points, 'the points of a run given up were counted');
  return { points, delivered: delivered.length, missed, longest };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const base = process.argv[2] ?? 'http://127.0.0.1:4200';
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
        `${seen.points} points; longest week change ${seen.longest} ms`,
    );
  } finally {
    await browser.close();
  }
}
