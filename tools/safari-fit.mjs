/**
 * Is every word in the picture of the Safari trail readable, and is every button in sight? Unit
 * tests have no layout, so this puts the tightest states into the save and measures them on the
 * two smallest screens of the contract, and on a computer, where the buttons show their keys. e2e-flows runs it. All data is part of the app.
 */
const RUN_KEY = 'pv:modes:safari:run';
const SLOW = { timeout: 20000 };
export const FIT_SIZES = [
  [320, 640],
  [568, 320],
  [1280, 800],
];
/**
 * The same letters on every computer: Arial, or Liberation Sans, which is exactly as wide. The font
 * of the system decides otherwise, and the one of Linux is wider than any on a phone.
 */
const FONT = "body { font-family: Arial, 'Liberation Sans', sans-serif !important; }";

/** Golduck, and Oricorio, whose German name is one of the longest. */
const [DUCK, LONG] = [55, 741];
const met = (id, over) => ({
  phase: 'meet',
  meet: { id, level: 30, throws: 1, baited: true },
  bag: [id],
  last: { t: 'missed', id, p: 0 },
  ...over,
});
const alone = (over) => ({ phase: 'trail', meet: null, bag: [DUCK], ...over });
/** With all equipment; the binoculars were used for the next step. */
const seen = { kit: 6, looks: 1, lookAt: 7 };
/**
 * `bag` holds species here; the area comes from the run. `press` = look through the binoculars;
 * `hint` = the picture explains them, because they were never used.
 */
export const FIT_STATES = {
  'a catch': alone({ last: { t: 'caught', id: DUCK, p: 79 } }),
  'a catch, 4 balls left': alone({ balls: 4, last: { t: 'caught', id: LONG, p: 79 } }),
  'a miss, known, baited': met(LONG, {}),
  'a miss, 3 balls left': met(DUCK, { balls: 3 }),
  'a miss, too few steps for camp': met(LONG, { steps: 1 }),
  'a Pokémon, known, 4 balls left': met(LONG, { balls: 4, last: null }),
  'the last ball': alone({ balls: 0, last: { t: 'missed', id: LONG, p: 0 } }),
  'after a scare': alone({ bag: [], unrest: 0, last: { t: 'scare', id: 0, p: 146 } }),
  // Rock Tunnel, where Charmander needs two lines on the low screen.
  'after a scare, a long name': alone({
    bag: [],
    unrest: 0,
    last: { t: 'scare', id: 0, p: 146 },
    areas: [292, 306, 499],
  }),
  'with new binoculars': alone({ kit: 2, looks: 1, last: null, hint: true }),
  'with binoculars': met(LONG, { kit: 6, looks: 2 }),
  'through the binoculars': alone({ ...seen, last: null }),
  'through them after a catch': alone({ ...seen, last: { t: 'caught', id: LONG, p: 79 } }),
  'through them, 4 balls left': alone({
    ...seen,
    balls: 4,
    last: { t: 'caught', id: LONG, p: 79 },
  }),
  'through them past a Pokémon': met(LONG, { ...seen, press: true }),
};

/** What does not fit, as sentences. Runs in the page. */
function measure() {
  const faults = [];
  const box = (el) => el.getBoundingClientRect();
  const picture = box(document.querySelector('.picture'));
  const all = (q) => [...document.querySelectorAll(q)].filter((el) => el.getClientRects().length);
  const parts = '.sign, .banner, .plate, .often, .label, .said';
  for (const el of all(parts.replace(/\./g, '.picture .'))) {
    const { top, bottom, left, right } = box(el);
    const out = Math.max(
      picture.top - top,
      bottom - picture.bottom,
      picture.left - left,
      right - picture.right,
    );
    if (out > 1) faults.push(`"${el.textContent.trim()}" is cut by ${Math.round(out)} px`);
  }
  const said = all('.picture .said')[0];
  for (const el of said ? all('.picture .plate, .picture .banner, .picture .label') : []) {
    const over = box(el).bottom - box(said).top;
    if (over > 1) faults.push(`the sentence covers "${el.textContent.trim()}"`);
  }
  // The key of a button is drawn over it, in a corner that its words and signs must leave free.
  const range = document.createRange();
  for (const kbd of all('pv-safari-trail kbd')) {
    const key = box(kbd);
    for (const part of kbd.parentElement.childNodes) {
      if (part === kbd || part.classList?.contains('sr-only')) continue;
      range.selectNode(part);
      const { left, right, top, bottom, width } = range.getBoundingClientRect();
      if (width && left < key.right && right > key.left && top < key.bottom && bottom > key.top) {
        const what = part.textContent.trim() || 'the sign of the button';
        faults.push(`the key ${kbd.textContent} covers "${what}"`);
      }
    }
  }
  const bar = all('pv-bottom-nav nav')[0];
  const floor = bar ? box(bar).top : window.innerHeight;
  for (const el of all('pv-safari-trail button')) {
    if (box(el).bottom > floor) faults.push(`"${el.textContent.trim()}" is out of sight`);
  }
  if (document.documentElement.scrollWidth > window.innerWidth) faults.push('it scrolls sideways');
  const sees = all('.picture .way').length > 0;
  return {
    faults,
    height: Math.round(picture.height),
    said: said?.textContent.trim() ?? null,
    sees,
  };
}

/** Shows every state once; `look(name)` is awaited on each. Returns what does not fit. */
export async function checkSafariFit(browser, base, [width, height], german, look = () => {}) {
  const context = await browser.newContext({
    viewport: { width, height },
    locale: german ? 'de-DE' : 'en-US',
    reducedMotion: 'reduce',
  });
  const faults = [];
  const heights = {};
  try {
    const page = await context.newPage();
    await page.goto(`${base}/#/safari`, { waitUntil: 'domcontentloaded' });
    await page.locator('[data-region="kanto"]').click(SLOW);
    await page.locator('pv-safari-camp').waitFor(SLOW);
    const start = await page.evaluate((key) => localStorage.getItem(key), RUN_KEY);
    for (const [name, over] of Object.entries(FIT_STATES)) {
      const run = JSON.parse(start);
      const { press, hint, ...rest } = over;
      const base = { walks: 6, steps: 15, balls: 9, unrest: 40, ...rest };
      const bag = base.bag.map((id) => ({ id, p: 79, a: run.data.state.areas[0] }));
      Object.assign(run.data.state, base, { bag });
      await page.evaluate(
        ([key, raw]) => localStorage.setItem(key, raw),
        [RUN_KEY, JSON.stringify(run)],
      );
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.locator('pv-safari-start .open button').click(SLOW);
      if (!base.unrest) await page.locator('pv-safari-camp .go').click(SLOW);
      await page.locator('pv-safari-trail').waitFor(SLOW);
      if (press) await page.locator('[data-key="f"]').click(SLOW);
      await page.addStyleTag({ content: FONT });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(200);
      const found = await page.evaluate(measure);
      heights[name] = found.height;
      if (base.lookAt && !found.sees) found.faults.push('the binoculars show nothing');
      if ((hint || (base.last && base.unrest && !press)) && !found.said)
        found.faults.push('no sentence is shown');
      if (!base.unrest && found.said) found.faults.push(`old news: "${found.said}"`);
      const where = `${width}x${height} ${german ? 'de' : 'en'}, ${name}`;
      faults.push(...found.faults.map((fault) => `${where}: ${fault}`));
      await look(name, page, found);
    }
    const [without, withThem] = ['a miss, known, baited', 'with binoculars'].map((n) => heights[n]);
    if (withThem < without) {
      faults.push(
        `${width}x${height}: the binoculars cost ${without - withThem} px of the picture`,
      );
    }
  } finally {
    await context.close();
  }
  return faults;
}
