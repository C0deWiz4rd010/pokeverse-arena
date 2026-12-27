/**
 * Does the week of the Hatchery fit on one screen (docs/hatchery-contract.md, section 7)? On a phone
 * of 320 x 640 the orders, the places, the sentence about the pair and the egg to come have to stand
 * above the bar without scrolling, also with three places. Held sideways the page stands still, and
 * places and sentence are in sight. On the closing day something ready can be handed over without
 * scrolling. With enough reputation there are gifts, an heir and a family tree. The daily run has its
 * card on the start page, its closing day and its coins. On every screen, in both languages: no
 * sideways scrolling, no target below 44 px, no words cut off that are not given in full elsewhere,
 * and none torn into two lines. The same screens with text at 200 %: nothing lies outside or under
 * something else, and the bars leave at least half of the screen to what is behind them.
 * Unit tests have no layout, so this puts the longest names into the save and measures them.
 * All data is part of the app.
 *
 *   PW_CHANNEL=chrome node tools/hatchery-fit.mjs http://127.0.0.1:4200
 */
import { pathToFileURL } from 'node:url';
import { openBrowser } from './lib/browser.mjs';
import { COINS_KEY, DAILY_KEY, META_KEY, RUN_KEY, faded } from './lib/hatchery.mjs';

const SLOW = { timeout: 20000 };
/**
 * The same letters on every computer: Arial, or Liberation Sans, which is exactly as wide. The font
 * of the system decides otherwise, and the one of Linux is wider than any on a phone.
 */
const FONT = "body { font-family: Arial, 'Liberation Sans', sans-serif !important; }";
export const FIT_SIZES = [
  [320, 640],
  [568, 320],
  [375, 812],
  [768, 1024],
  [1280, 800],
];

/* The longest move names in German: Fähigkeitstausch, Initiativetausch, Giftstachelregen,
   Gefriertrockner, Überschallknall; and lines with long names. */
const [SKILL_SWAP, SPEED_SWAP, BARB_BARRAGE, FREEZE_DRY, BOOMBURST] = [285, 683, 839, 573, 586];
const [CUTIEFLY, SWIRLIX, ORANGURU, MISDREAVUS, FRILLISH] = [742, 684, 765, 200, 592];
const NATURE = 3;

const known = (...ids) => ids.map((id) => ({ id, links: 1 }));
const animal = (id, dex, sex, moves, over = {}) => ({
  id,
  dex,
  sex,
  nature: NATURE,
  ivs: [31, 20, 12, 7, 5, 0],
  moves,
  gen: 0,
  judged: false,
  shiny: false,
  from: null,
  ...over,
});
const order = (no, kind, dex, moves, due) => ({
  no,
  kind,
  dex,
  moves,
  nature: NATURE,
  stat: 3,
  from: 1,
  due,
  client: no,
});

const STABLE = [
  animal(1, CUTIEFLY, 'f', known(SKILL_SWAP, SPEED_SWAP, BARB_BARRAGE, FREEZE_DRY)),
  animal(2, CUTIEFLY, 'm', known(SPEED_SWAP, BOOMBURST)),
  animal(3, CUTIEFLY, 'f', known(SKILL_SWAP)),
  animal(4, SWIRLIX, 'm', known(BARB_BARRAGE, FREEZE_DRY, BOOMBURST)),
  animal(5, ORANGURU, 'f', []),
  animal(6, MISDREAVUS, 'f', known(SKILL_SWAP, SPEED_SWAP), { judged: true, shiny: true }),
  animal(7, FRILLISH, 'm', known(FREEZE_DRY)),
  // Bred here and just right for the first order.
  animal(8, SWIRLIX, 'f', known(BOOMBURST), { gen: 2, from: [SWIRLIX, CUTIEFLY] }),
];
const EGGS = [
  { ...animal(9, CUTIEFLY, 'f', known(SKILL_SWAP, SPEED_SWAP), { gen: 1 }), left: 1, sure: true },
  { ...animal(10, ORANGURU, 'm', known(SKILL_SWAP), { gen: 1 }), left: 4, sure: false },
].map((egg) => ({ ...egg, from: [egg.dex, CUTIEFLY] }));

const BASE = {
  week: 11,
  phase: 'week',
  offer: [],
  stable: STABLE,
  eggs: EGGS,
  places: [1, 2, null],
  items: { everstone: 1, bracer: null },
  bracerStat: 0,
  owned: { third: false, incubator: false, bracer: false },
  train: [4, SPEED_SWAP],
  pairs: [],
  orders: [
    order(0, 3, CUTIEFLY, [SKILL_SWAP, SPEED_SWAP], 13),
    order(5, 2, ORANGURU, [FREEZE_DRY], 12),
    order(6, 1, SWIRLIX, [BOOMBURST], 11),
  ],
  orderNo: 6,
  recent: [CUTIEFLY, ORANGURU, SWIRLIX],
  visitors: [animal(11, MISDREAVUS, 'm', known(SKILL_SWAP)), animal(12, 132, 'n', [])],
  note: null,
  nextId: 20,
  eggNo: 9,
  money: 1890,
  points: 1905,
  delivered: [],
  born: { chain: 2, dex: [SWIRLIX], shiny: [] },
  missed: 0,
  tips: 3,
  last: {
    laid: [10],
    hatched: [8],
    learnt: [4, BARB_BARRAGE],
    gone: [4],
    came: [6],
    full: false,
  },
};
const ALL = { third: true, incubator: true, bracer: true };
const THIRD = { third: true, incubator: false, bracer: false };
/** Twenty with the two eggs: no pair lays any more. */
const FULL = [
  ...STABLE,
  ...Array.from({ length: 10 }, (_, i) => animal(20 + i, SWIRLIX, 'm', known(BARB_BARRAGE))),
];
export const FIT_STATES = {
  'two places': {},
  'two places, no pair': { places: [1, 7, null], items: { everstone: null, bracer: null } },
  'two places, empty': { places: [null, null, null], items: { everstone: null, bracer: null } },
  'three places': { owned: ALL, places: [1, 2, 3], items: { everstone: 2, bracer: 1 } },
  'three places, one empty': { owned: ALL, places: [1, 2, null] },
  // The nest has to say why nothing comes of a pair that fits.
  'two places, stable full': { stable: FULL, nextId: 40 },
  'three places, stable full': { stable: FULL, nextId: 40, owned: THIRD, places: [1, 2, 3] },
  'three places, too late': { week: 12, owned: THIRD, places: [1, 2, 3] },
  'no order open': { orders: [] },
};

/** The last day with something for everybody, and the longest words on the cards. */
const CLOSING = {
  week: 13,
  phase: 'closing',
  eggs: [],
  places: [null, null, null],
  items: { everstone: null, bracer: null },
  train: null,
  visitors: [],
  stable: [
    ...STABLE,
    animal(13, CUTIEFLY, 'f', known(SKILL_SWAP, SPEED_SWAP), { gen: 1, from: [CUTIEFLY, SWIRLIX] }),
    animal(14, ORANGURU, 'm', known(FREEZE_DRY), { gen: 1, from: [ORANGURU, SWIRLIX] }),
  ],
  orders: BASE.orders.map((one) => ({ ...one, due: 13 })),
};

/** Three gifts are open, and the points of {@link CLOSING} open the fourth. */
const PROGRESS = {
  v: 1,
  settled: null,
  runs: 12,
  points: 12_500,
  best: 1905,
  big: 9,
  bigClean: 1,
  chain: 4,
  heir: animal(1, ORANGURU, 'f', known(SKILL_SWAP, SPEED_SWAP), { from: [ORANGURU, SWIRLIX] }),
  lineage: [CUTIEFLY, SWIRLIX, ORANGURU, MISDREAVUS, FRILLISH, CUTIEFLY, ORANGURU].map(
    (dex, i) => ({
      dex,
      nature: i,
      moves: known(SKILL_SWAP, SPEED_SWAP, BARB_BARRAGE, FREEZE_DRY).slice(0, i % 5),
      from: [dex, MISDREAVUS],
    }),
  ),
};

/** The scored run of six weeks. */
const DAILY = {
  weeks: 6,
  points: 0,
  tips: 0,
  orders: BASE.orders.map((one) => ({ ...one, due: 7 })),
};
/** Nothing can be handed over yet, which the page explains. */
const DAILY_WEEK = {
  ...DAILY,
  week: 2,
  stable: STABLE.filter(({ gen }) => !gen),
  eggs: [EGGS[1]],
  places: [1, 7, null],
  items: { everstone: null, bracer: null },
  orders: DAILY.orders.slice(0, 2),
};
/** Late in the run nobody new comes any more, and the page says why. */
const DAILY_ROOM = { ...DAILY, week: 5, orders: DAILY.orders.slice(0, 1) };
const DAILY_CLOSING = { ...DAILY, ...CLOSING, week: 7, points: 700, orders: DAILY.orders };

/**
 * The whole button has to be in sight with nothing on it, and so has the answer to the last press.
 * Runs in the page.
 */
function measureDelivery(ready) {
  const buttons = [...document.querySelectorAll('[data-deliver]')];
  if (buttons.length < ready) return [`only ${buttons.length} orders can be handed over`];
  const said = document.querySelector('.bar .said');
  const more = said ? said.scrollHeight - said.clientHeight : 0;
  const cut = more > 1 ? [`${more} px of the answer are cut off`] : [];
  const isInSight = (button) => {
    const { left, right, top, bottom } = button.getBoundingClientRect();
    return [
      [left + 8, top + 2],
      [right - 8, top + 2],
      [left + 8, bottom - 2],
      [right - 8, bottom - 2],
    ].every(([x, y]) => button.contains(document.elementFromPoint(x, y)));
  };
  if (buttons.some(isInSight)) return cut;
  const { top, bottom } = buttons[0].getBoundingClientRect();
  return [
    ...cut,
    `no order can be handed over in sight, the first at ${Math.round(top)} to ${Math.round(bottom)}`,
  ];
}

/** What does not fit in the week, as sentences. Runs in the page. */
function measureWeek({ isSideways }) {
  const faults = [];
  const box = (el) => el.getBoundingClientRect();
  const all = (q) =>
    [...document.querySelectorAll(q)].filter(
      (el) => el.getClientRects().length && !el.classList.contains('sr-only'),
    );
  const bar = box(all('.bar')[0]);
  const nav = all('pv-bottom-nav nav')[0];
  const floor = nav ? box(nav).top : window.innerHeight;
  if (bar.bottom > floor + 1)
    faults.push(`the bar ends ${Math.round(bar.bottom - floor)} px too low`);
  // Sideways there is no room for the egg as well: it follows by scrolling, the sentence does not.
  // With three places not even that: then the nest is scrolled for its sentences.
  const isThree = all('.place').length === 3;
  const needed = !isSideways
    ? 'pv-hatchery-order-strip, .place, .pair'
    : isThree
      ? '.place'
      : '.place, .pair .why';
  const low = Math.max(
    ...all(needed).map((el) => {
      // A pair keeps room for its egg; only what is written counts.
      const last = el.matches('.pair')
        ? [...el.children]
            .filter((one) => one.getClientRects().length && !one.classList.contains('sr-only'))
            .at(-1)
        : el;
      return box(last ?? el).bottom;
    }),
  );
  // Upright the bar covers what is below its top. Sideways it stands beside the nest, whose own
  // side can be moved: there everything has to be in sight without that.
  const end = isSideways ? Math.min(box(all('.left')[0]).bottom, floor) : bar.top;
  if (low > end + 0.5) faults.push(`the nest ends ${Math.round(low - end)} px too low`);
  if (isSideways && document.documentElement.scrollHeight > window.innerHeight + 1) {
    const app = document.querySelector('.run').getBoundingClientRect();
    if (app.bottom > floor + 1) faults.push('the page has to be scrolled');
  }
  for (const el of all('.who strong, .values span, .tabs button, .bar .btn > span')) {
    if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth) {
      faults.push(`"${el.textContent.trim()}" is cut by ${el.scrollWidth - el.clientWidth} px`);
    }
  }
  return { faults, free: Math.round(end - low), top: Math.round(box(all('.values')[0]).top) };
}

/**
 * What is wrong on any screen, as sentences. Runs in the page. With big text the long names of moves
 * are wider than a phone, so only there a word may go on in the next line.
 */
function measureScreen({ isBig, width, height }) {
  const faults = [];
  const root = document.querySelector('[role="dialog"]') ?? document.querySelector('pv-hatchery');
  const wide = document.documentElement.scrollWidth - window.innerWidth;
  if (wide > 0) faults.push(`it scrolls sideways by ${wide} px`);
  for (const el of root.querySelectorAll('.content, .left, .panel')) {
    const more = el.scrollWidth - el.clientWidth;
    if (more > 1) faults.push(`${el.className} scrolls sideways by ${more} px`);
  }
  const range = document.createRange();
  for (const el of root.querySelectorAll('h2, h3, h4, p, li, strong, button, small')) {
    if (!el.getClientRects().length || el.closest('.sr-only, [aria-hidden="true"]')) continue;
    // Words for the ears, only on some screens.
    if (window.getComputedStyle(el).clipPath === 'inset(50%)') continue;
    // Lines that may end in dots: their words are given in full for the ears and in the menu.
    if (el.closest('.line') || el.querySelector('.line, pv-hatchery-animal')) continue;
    if (el.closest('pv-hatchery-animal') || el.matches('.week small')) continue;
    const { left, right } = el.getBoundingClientRect();
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const rects = [];
    while (walker.nextNode()) {
      // Words for the ears have no place on the screen.
      if (walker.currentNode.parentElement.closest('.sr-only')) continue;
      range.selectNodeContents(walker.currentNode);
      rects.push(...[...range.getClientRects()].filter((r) => r.width > 1));
    }
    // Nothing may leave the button or the line it is in, nor the screen.
    const ends = [Math.max(0, left), Math.min(width, right)];
    const cut = Math.max(0, ...rects.map((r) => Math.max(r.right - ends[1], ends[0] - r.left)));
    if (cut > 1.5) faults.push(`"${el.textContent.trim()}" sticks out by ${Math.round(cut)} px`);
  }
  const words = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (!isBig && words.nextNode()) {
    const node = words.currentNode;
    if (!node.parentElement.getClientRects().length || node.parentElement.closest('.sr-only'))
      continue;
    for (const { 0: word, index } of node.data.matchAll(/[\p{L}\d]+/gu)) {
      range.setStart(node, index);
      range.setEnd(node, index + word.length);
      const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
      if (lines.size > 1) faults.push(`"${word}" is torn into ${lines.size} lines`);
    }
  }
  const shown = (query) =>
    [...root.querySelectorAll(query)].filter((el) => el.getClientRects().length);
  // A number on a tab must not lie on its word.
  for (const tab of shown('.tabs button')) {
    range.selectNodeContents([...tab.childNodes].find((node) => node.data?.trim()));
    const word = range.getBoundingClientRect();
    const count = tab.querySelector('.count')?.getBoundingClientRect();
    if (!count || count.left >= word.right - 0.5 || count.top >= word.bottom - 0.5) continue;
    faults.push(`the number lies on "${tab.textContent.trim()}"`);
  }
  // Whatever stays in sight while the page moves must leave room for the page.
  const stuck = shown('.bar, .tabs, .left').filter((el) =>
    ['sticky', 'fixed'].includes(window.getComputedStyle(el).position),
  );
  for (const el of stuck) {
    const high = el.getBoundingClientRect().height;
    if (high > height / 2 && el.className.includes('bar'))
      faults.push(`the bar takes ${Math.round(high)} of ${height} px`);
  }
  for (const el of root.querySelectorAll('pv-hatchery-animal .name, .who strong')) {
    const cut = el.scrollWidth - el.clientWidth;
    if (cut > 1) faults.push(`the name "${el.textContent}" is cut by ${cut} px`);
  }
  for (const button of root.querySelectorAll('button, a')) {
    const { width, height } = button.getBoundingClientRect();
    if (width && Math.min(width, height) < 43.9) {
      const name = button.textContent.trim() || button.getAttribute('aria-label');
      faults.push(`"${name}" is only ${Math.round(width)} x ${Math.round(height)}`);
    }
  }
  return faults;
}

/** The reason why a press did nothing has to be in the window without scrolling. Runs in the page. */
function measureRefusal() {
  const { top, bottom } = document.querySelector('.refusal').getBoundingClientRect();
  const nav = document.querySelector('pv-bottom-nav nav');
  const floor = nav?.getClientRects().length ? nav.getBoundingClientRect().top : window.innerHeight;
  return top < 0 || bottom > floor + 1
    ? [`the answer lies at ${Math.round(top)} to ${Math.round(bottom)} of ${Math.round(floor)} px`]
    : [];
}

const drawn = (page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
const settle = async (page) => {
  await drawn(page);
  await page.locator('pv-hatchery:not([data-locked])').waitFor(SLOW);
};
/** The focus brings a button out from behind the bar, as with the keyboard; a finger would scroll. */
const press = async (page, selector) => {
  await settle(page);
  await page.locator(selector).first().focus(SLOW);
  await page.locator(selector).first().click(SLOW);
  await settle(page);
};
const close = async (page) => {
  await page.keyboard.press('Escape');
  await page.locator('[role="dialog"]').waitFor({ ...SLOW, state: 'detached' });
};

/** Put a state into the save made from a real one, as a run of today with `isDaily`, or with `meta`. */
async function put(page, start, over, isDaily = false, meta = null) {
  const run = JSON.parse(start);
  Object.assign(run.data.state, BASE, over);
  const day = new Date().toISOString().slice(0, 10);
  if (isDaily) Object.assign(run.data, { day, seed: `hatchery:${day}` });
  const booked = { key: day, result: 0, finished: false, best: 0, days: 1, streak: 1 };
  // The page writes nothing on its way out, so the save stays as it is put here.
  await page.evaluate(
    ([key, save, records, gone]) => {
      // Once recorded, a run with this seed could not be opened again.
      for (const one of gone) localStorage.removeItem(one);
      localStorage.setItem(key, save);
      for (const [one, data] of records) localStorage.setItem(one, JSON.stringify({ v: 1, data }));
    },
    [
      RUN_KEY,
      JSON.stringify(run),
      [...(isDaily ? [[DAILY_KEY, booked]] : []), ...(meta ? [[META_KEY, meta]] : [])],
      [META_KEY, DAILY_KEY, COINS_KEY],
    ],
  );
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.addStyleTag({ content: FONT });
}

/** The same, and open it at its week. */
async function show(page, start, over, isDaily = false) {
  await put(page, start, over, isDaily);
  await press(page, isDaily ? '[data-daily]' : '[data-resume]');
  await page.locator('.run').waitFor(SLOW);
  await page.evaluate(() => window.scrollTo(0, 0));
  await settle(page);
}

/** One of {@link FIT_STATES} on the screen, for pictures. */
export const showFit = (page, start, name) => show(page, start, FIT_STATES[name]);

/** `seen(label, page)` is awaited on every screen, for pictures. */
export async function fitHatchery(
  browser,
  base,
  { sizes = FIT_SIZES, langs = ['de', 'en'], seen = async () => {} } = {},
) {
  const faults = [];
  const free = [];
  for (const lang of langs) {
    for (const [width, height] of sizes) {
      const context = await browser.newContext({
        viewport: { width, height },
        locale: lang,
        reducedMotion: 'reduce',
        // A phone has no scroll bar that takes room.
        hasTouch: width < 768,
        isMobile: width < 768,
      });
      const page = await context.newPage();
      const add = (what, list) =>
        faults.push(...list.map((fault) => `${lang} ${width}x${height} ${what}: ${fault}`));
      const textAt = (size) =>
        page.evaluate((to) => {
          document.documentElement.style.fontSize = to;
          // The header of the app gets wider than a phone, and the browser then makes the whole page
          // smaller to show it. That is a matter of the app; here only the Hatchery is looked at.
          for (const bar of document.querySelectorAll('.topbar')) bar.style.display = to && 'none';
        }, size);
      const look = async (what) => {
        for (const size of ['', '200%']) {
          const label = size ? `${what}, text at 200 %` : what;
          await textAt(size);
          await drawn(page);
          add(label, await page.evaluate(measureScreen, { isBig: !!size, width, height }));
          await seen(`${lang} ${width}x${height} ${label}`, page);
        }
        await textAt('');
        await drawn(page);
      };
      page.on('pageerror', (error) => add('page', [error.message]));

      await page.goto(`${base}/#/hatchery`, { waitUntil: 'domcontentloaded' });
      await page.addStyleTag({ content: FONT });
      await page.locator('[data-new]').waitFor({ timeout: 60000 });
      await look('start');
      await press(page, '[data-new]');
      await page.locator('pv-hatchery-pick').waitFor(SLOW);
      await press(page, '[data-suggest]');
      await page.locator('.sure').first().waitFor(SLOW);
      await look('choosing');
      // One more than allowed, from the top of the list: the answer has to be where the eyes are.
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.locator('[data-offer][aria-pressed="false"]').first().click(SLOW);
      await page.locator('.refusal').waitFor(SLOW);
      add('choosing one too many', await page.evaluate(measureRefusal));
      await look('choosing one too many');
      await press(page, '[data-go]');
      await page.locator('.run').waitFor(SLOW);
      const start = await page.evaluate((key) => localStorage.getItem(key), RUN_KEY);

      const isSideways = height <= 480;
      for (const [name, over] of Object.entries(FIT_STATES)) {
        await show(page, start, over);
        const week = await page.evaluate(measureWeek, { isSideways });
        add(name, week.faults);
        free.push(`${lang} ${width}x${height} ${name}: ${week.free} px free`);
        await look(name);
      }

      await show(page, start, FIT_STATES['three places, one empty']);
      await press(page, '[data-place="2"]');
      await look('sheet of a place');
      await close(page);
      await press(page, '[data-train]');
      await look('who learns');
      await press(page, '[role="dialog"] [data-animal]');
      await look('which move');
      await close(page);
      await press(page, '#tab-stable');
      await look('stable');
      // Hatched here, so it has parents and a move with a chain.
      await press(page, 'pv-hatchery-stable [data-animal="8"]');
      await look('one animal');
      await press(page, '[data-menu="details"]');
      await look('all about one animal');
      await close(page);
      await press(page, '#tab-orders');
      await look('orders');
      await press(page, '[data-tip]');
      await look('a tip');
      await show(page, start, { ...FIT_STATES['two places'], week: 12, eggs: EGGS });
      await press(page, '[data-week]');
      if (await page.locator('[role="alertdialog"]').count()) {
        await press(page, '[role="alertdialog"] .confirm');
      }
      await page.locator('pv-hatchery-week-report .btn-primary').waitFor(SLOW);
      await look('week report');
      await press(page, 'pv-hatchery-week-report .btn-primary');
      await look('closing day');
      await press(page, '[data-week]');
      // Cutiefly is ready for the big order, and that is asked about.
      await press(page, '[role="alertdialog"] .confirm');
      await page.locator('pv-hatchery-end .btn').first().waitFor(SLOW);
      await look('result');

      await show(page, start, CLOSING);
      add('closing day, all ready', await page.evaluate(measureDelivery, 3));
      await look('closing day, all ready');
      await press(page, '[data-tip]');
      await page.locator('.said').waitFor(SLOW);
      add('closing day, a tip', await page.evaluate(measureDelivery, 3));
      await look('closing day, a tip');
      await press(page, '[data-tip]');
      await page.locator('.said[data-kind="done"]').waitFor(SLOW);
      add('closing day, a delivery', await page.evaluate(measureDelivery, 2));
      await look('closing day, a delivery');

      await put(page, start, CLOSING, false, PROGRESS);
      await page.locator('pv-hatchery-gifts .heir').waitFor(SLOW);
      await look('start with gifts and an heir');
      await press(page, '.tree-link');
      await page.locator('pv-hatchery-lineage li').first().waitFor(SLOW);
      await faded(page);
      await look('family tree');
      await press(page, 'pv-hatchery-lineage .back');
      const chosen = { ...CLOSING, heir: 13 };
      await put(page, start, chosen, false, PROGRESS);
      await press(page, '[data-new]');
      await page.locator('[role="dialog"]').waitFor(SLOW);
      await look('question before a run with an heir is lost');
      await close(page);
      await put(page, start, CLOSING, false, PROGRESS);
      await press(page, '[data-resume]');
      await page.locator('.run.closing').waitFor(SLOW);
      await press(page, '[data-heir="13"]');
      await look('closing day, an heir is chosen');
      // Cutiefly 13 is what the big order wants, so the answer has to say two things.
      await press(page, '[data-deliver="0"]');
      await page.locator('.said[data-kind="done"]').waitFor(SLOW);
      add('closing day, the heir is handed over', await page.evaluate(measureDelivery, 2));
      await look('closing day, the heir is handed over');
      await press(page, '[data-heir="14"]');
      await press(page, '.give-up');
      await page.locator('[role="alertdialog"]').waitFor(SLOW);
      await look('giving up with an heir');
      await page.keyboard.press('Escape');
      await page.locator('[role="alertdialog"]').waitFor({ ...SLOW, state: 'detached' });
      await press(page, '[data-week]');
      await press(page, '[role="alertdialog"] .confirm');
      await page.locator('pv-hatchery-end .tree-link').waitFor(SLOW);
      await look('result with a gift and an heir');
      await press(page, 'pv-hatchery-end [data-pad-back]');
      await press(page, '[data-new]');
      await page.locator('pv-hatchery-pick .heir').waitFor(SLOW);
      await press(page, '[data-suggest]');
      await page.locator('.sure').first().waitFor(SLOW);
      await look('choosing seven, with an heir');

      await show(page, start, DAILY_WEEK, true);
      const week = await page.evaluate(measureWeek, { isSideways });
      add('daily run', week.faults);
      free.push(`${lang} ${width}x${height} daily run: ${week.free} px free`);
      await press(page, '#tab-orders');
      await page.locator('pv-hatchery-orders .rule', { hasText: '4' }).waitFor(SLOW);
      await look('daily run, orders');
      await press(page, '[data-week]');
      if (await page.locator('[role="alertdialog"]').count()) {
        await press(page, '[role="alertdialog"] .confirm');
      }
      await page.locator('pv-hatchery-week-report .btn-primary').waitFor(SLOW);
      await page.locator('[data-line="patience"]').waitFor(SLOW);
      await look('daily run, week report');
      await show(page, start, DAILY_ROOM, true);
      await press(page, '#tab-orders');
      await page.locator('.room').scrollIntoViewIfNeeded(SLOW);
      await look('daily run, room for a client');
      await press(page, '.give-up');
      await page.locator('[role="alertdialog"]').waitFor(SLOW);
      await look('daily run, giving up');

      await put(page, start, DAILY_CLOSING, true);
      await page.locator('[data-daily]').waitFor(SLOW);
      await look('start with an open daily run');
      await press(page, '[data-new]');
      await look('question before the daily run is lost');
      await close(page);
      await press(page, '[data-daily]');
      await page.locator('.run.closing').waitFor(SLOW);
      add('closing day of the daily run', await page.evaluate(measureDelivery, 3));
      await look('closing day of the daily run');
      for (let left = 3; left > 0; left--) await press(page, '[data-deliver]');
      await press(page, '[data-week]');
      await page.locator('pv-hatchery-end pv-payout-line .coins').waitFor(SLOW);
      await look('result of the daily run');
      await press(page, 'pv-hatchery-end [data-pad-back]');
      await page.locator('pv-hatchery-daily .done').waitFor(SLOW);
      await look('start with a finished daily run');
      await context.close();
    }
  }
  return { faults, free };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const browser = await openBrowser();
  try {
    const { faults, free } = await fitHatchery(
      browser,
      process.argv[2] ?? process.env.SHOTS_BASE ?? 'http://127.0.0.1:4200',
    );
    console.log(free.join('\n'));
    if (faults.length) {
      console.error(`hatchery-fit: ${faults.length} faults\n${faults.join('\n')}`);
      process.exitCode = 1;
    } else console.log('hatchery-fit ok');
  } finally {
    await browser.close();
  }
}
