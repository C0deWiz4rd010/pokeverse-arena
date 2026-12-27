/** What the browser checks of the Hatchery share: its saves, waiting for the page, and a whole run. */
export const RUN_KEY = 'pv:modes:hatchery:run';
export const META_KEY = 'pv:modes:hatchery:meta';
export const WEEKS = 12;
export const SLOW = { timeout: 20000 };
/** More presses on the tip than this in one week mean that it goes round in circles. */
const MOST_TIPS = 12;

export const stored = (page, key) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null')?.data ?? null, key);
export const savedState = async (page) => (await stored(page, RUN_KEY))?.state;

export function expect(ok, what) {
  if (!ok) throw new Error(`hatchery: ${what}`);
}

/**
 * The page rests for 300 or 700 ms after a press, so that a double tap is only one. That is most of
 * the time of a run here, and its unit tests look after it, so these two are made ten times shorter.
 */
export const shortenRests = (page) =>
  page.addInitScript(() => {
    const real = window.setTimeout;
    window.setTimeout = (run, ms, ...args) =>
      real(run, ms === 300 || ms === 700 ? ms / 10 : ms, ...args);
  });

/** Two frames later the page has drawn the last press, and its lock can be trusted. */
export async function settle(page) {
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  await page.locator('pv-hatchery:not([data-locked])').waitFor(SLOW);
}

/**
 * Follow the tip until it only wants the week to end. `press` presses the button of the tip,
 * `told(isFirst)` and `done(before, after)` are awaited after its two presses.
 */
export async function followTips(page, press, told = async () => {}, done = async () => {}) {
  for (let i = 0; i < MOST_TIPS; i++) {
    await press();
    await settle(page);
    await page.locator('.said[data-kind="tip"]').waitFor(SLOW);
    await told(i === 0);
    if (!(await page.locator('[data-tip].btn-primary').count())) return;
    const before = await savedState(page);
    await press();
    await settle(page);
    expect(!(await page.locator('[role="alertdialog"]').count()), 'the tip had to ask');
    const after = await savedState(page);
    expect(after.rev > before.rev, 'the second press on the tip did nothing');
    await done(before, after);
  }
  expect(false, `more than ${MOST_TIPS} tips in one week`);
}

/**
 * From the first week to the result with one kind of input. `hand` presses: `tip`, `end` = the end of
 * the week or the run, `yes` = the question about an empty nest, `next` = out of the report.
 */
export async function playRun(page, hand) {
  for (let week = 1; week <= WEEKS; week++) {
    await followTips(page, hand.tip);
    await hand.end();
    const report = page.locator('pv-hatchery-week-report .btn-primary');
    await report.or(page.locator('[role="alertdialog"]')).first().waitFor(SLOW);
    if (await page.locator('[role="alertdialog"]').count()) {
      await settle(page);
      await hand.yes();
      await report.waitFor(SLOW);
    }
    await settle(page);
    expect((await savedState(page)).week === week + 1, `week ${week} did not end`);
    await hand.next();
    await page.locator('#hatchery-week:focus').waitFor(SLOW);
    await settle(page);
  }
  await followTips(page, hand.tip);
  await hand.end();
  await page.locator('#hatchery-end:focus').waitFor(SLOW);
  await settle(page);
  const [run, meta] = [await stored(page, RUN_KEY), await stored(page, META_KEY)];
  expect(run.state.closed, 'the run was not finished');
  expect(meta?.settled === run.seed && meta.runs === 1, 'the run was not recorded once');
  expect(meta.points === run.state.points, 'the points were not recorded');
  return run.state;
}
