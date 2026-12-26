/**
 * Does the table of Dex Poker fit on one screen, with every boss text and with the longest words? And
 * is everything still there with text at 200 %?
 * Unit tests have no layout, so this puts the tightest states into the save and measures them.
 * e2e-flows can run it once the mode is linked. All data is part of the app.
 *
 *   PW_CHANNEL=chrome node tools/poker-fit.mjs http://localhost:4200
 */
import { pathToFileURL } from 'node:url';
import { openBrowser } from './lib/browser.mjs';

const RUN_KEY = 'pv:modes:poker:run';
const SLOW = { timeout: 20000 };
/** The screens of the contract, and those between them. */
export const FIT_SIZES = [
  [320, 640],
  [568, 320],
  [375, 812],
  [768, 1024],
  [1280, 800],
];

/** Seeds that bring this boss in round 6 (Sticky Fingers in round 3), for the deck Meadow. */
const SEEDS = {
  fog: 'fit0',
  jumble: 'fit4',
  mirrors: 'fit24',
  ceiling: 'fit20',
  nest: 'fit8',
  short: 'fit1',
  echo: 'fit14',
  tunnel: 'fit6',
  sticky: 'fit0',
  sleepy: 'fit3',
};
/** The longest German names, three with the shape "Insektenflügel", and two more groups. */
const HAND = [735, 985, 12, 49, 267, 765, 1006, 748];
/** Two charms that pay in the first hand of a round, for the longest sum. */
const CHARMS = ['macho-brace', 'quick-claw', 'lucky-egg', 'amulet-coin', 'metronome'];

const inRound = (round, over = {}) => ({ round, cleared: round - 1, eggs: round - 1, ...over });
const bossRound = ([boss, seed]) => {
  const round = boss === 'sticky' ? 3 : 6;
  // The short day has three hands, the sticky one a single swap.
  const over = {
    ...(boss === 'short' && { hands: 3 }),
    ...(boss === 'sticky' && { swaps: 1 }),
  };
  return [boss, { seed, boss, state: inRound(round, { charms: [], ...over }) }];
};
export const FIT_STATES = {
  ...Object.fromEntries(Object.entries(SEEDS).map(bossRound)),
  'echo after a hand': {
    seed: SEEDS.echo,
    boss: 'echo',
    state: inRound(6, { hands: 3, prev: 'egg', streak: 1 }),
  },
  'sleepy with a charm': { seed: SEEDS.sleepy, boss: 'sleepy', state: inRound(6) },
  'the first round': { seed: SEEDS.fog, state: inRound(1, { charms: [] }) },
  'metronome after a hand': {
    seed: SEEDS.fog,
    state: inRound(14, { hands: 3, prev: 'egg', streak: 3, score: 8699 }),
  },
  // The round in which shape and egg group start to count is told in the second line.
  'the fourth round': { seed: SEEDS.fog, state: inRound(4, { charms: [] }) },
  'the longest next boss': {
    seed: SEEDS.sleepy,
    state: inRound(5, { charms: CHARMS.slice(0, 4) }),
  },
  'the longest final boss': {
    seed: SEEDS.fog,
    state: inRound(14, { charms: CHARMS.slice(0, 4), score: 0 }),
  },
};

/** States with the longest lines, for text at 200 %. */
const BIG_STATES = ['ceiling', 'metronome after a hand', 'the longest final boss'];
/** The narrow screens of the contract; the page may be scrolled down there, never sideways. */
export const BIG_SIZES = [
  [320, 640],
  [375, 812],
  [568, 320],
];

/** What does not fit, as sentences. Runs in the page. */
function measure({ boss }) {
  const faults = [];
  const box = (el) => el.getBoundingClientRect();
  const all = (q) => [...document.querySelectorAll(q)].filter((el) => el.getClientRects().length);
  const table = all('pv-poker-table .table')[0];
  if ((table.dataset.boss ?? null) !== boss) {
    faults.push(`the boss is ${table.dataset.boss}, so the seed of ${boss} is out of date`);
  }
  for (const el of all('pv-poker-table :is(.points, .about span, .kind, .word, .formula, .said)')) {
    const wide = Math.max(
      el.scrollWidth - el.clientWidth,
      box(el).right - box(el.parentElement).right,
    );
    const isInline = window.getComputedStyle(el).display === 'inline';
    if ((isInline ? box(el).right - box(el.parentElement).right : wide) > 1) {
      faults.push(`"${el.textContent.trim()}" is cut by ${Math.round(wide)} px`);
    }
  }
  // A line that wraps makes the table higher, so it may only do that where there is room or big text.
  if (window.innerWidth < 1024) {
    for (const el of all('pv-poker-table :is(.points, .formula)')) {
      const { lineHeight } = window.getComputedStyle(el);
      if (box(el).height > 1.6 * parseFloat(lineHeight)) {
        faults.push(`"${el.textContent.trim()}" needs two lines`);
      }
    }
  }
  const tiles = all('pv-poker-table [data-group]').map((el) => el.dataset.group);
  const letters = all('pv-poker-table .tag').map((el) => el.textContent.trim());
  const unknown = [...new Set(letters)].filter((letter) => !tiles.includes(letter));
  if (!letters.length) faults.push('no card has a letter');
  if (unknown.length) faults.push(`no tile says what ${unknown.join(', ')} on the cards means`);
  const about = all('pv-poker-table .about')[0];
  if (box(about).height > 1.6 * parseFloat(window.getComputedStyle(about).fontSize)) {
    faults.push(`"${about.textContent.trim()}" needs two lines`);
  }
  const nav = all('pv-bottom-nav nav')[0];
  const floor = nav ? box(nav).top : window.innerHeight;
  const buttons = all('pv-poker-table button');
  const low = Math.max(...buttons.map((el) => box(el).bottom));
  if (low > floor) faults.push(`it ends ${Math.round(low - floor)} px too low`);
  for (const el of buttons) {
    const { width, height } = box(el);
    if (width < 43.9 || height < 43.9) {
      faults.push(
        `"${el.textContent.trim()}" is only ${Math.round(width)} x ${Math.round(height)}`,
      );
    }
  }
  if (document.documentElement.scrollWidth > window.innerWidth) faults.push('it scrolls sideways');
  const card = box(all('pv-poker-table [data-card]')[1]);
  return {
    faults,
    free: Math.round(floor - low),
    height: Math.round(box(table).height),
    card: `${Math.round(card.width)} x ${Math.round(card.height)}`,
  };
}

/**
 * What is cut off or lies outside with text at 200 %, as sentences. Runs in the page. Compared with
 * the table and not with the window, because the header of the app is wider there.
 */
function measureBig() {
  const faults = [];
  const table = document.querySelector('pv-poker-table').getBoundingClientRect();
  const range = document.createRange();
  const isShown = (el) => el.getClientRects().length > 0;
  const outside = (el, { left, right }) => {
    range.selectNodeContents(el);
    const rects = [...range.getClientRects()];
    return Math.max(...rects.map((r) => Math.max(r.right - right, left - r.left)), 0);
  };
  for (const el of document.querySelectorAll('pv-poker-table :is(.points, .formula, .said)')) {
    if (!isShown(el)) continue;
    const frame = el.matches('.points') ? el.parentElement.getBoundingClientRect() : table;
    const cut = outside(el, frame);
    if (cut > 1) faults.push(`"${el.textContent.trim()}" is cut by ${Math.round(cut)} px`);
  }
  const inButtons = 'pv-poker-table :is(.buttons button, .groups .count)';
  for (const el of document.querySelectorAll(inButtons)) {
    if (!isShown(el)) continue;
    const cut = outside(el, el.closest('button').getBoundingClientRect());
    if (cut > 1) faults.push(`"${el.textContent.trim()}" sticks out by ${Math.round(cut)} px`);
  }
  for (const el of document.querySelectorAll('pv-poker-table .sources')) {
    if (isShown(el) && el.scrollWidth > el.clientWidth + 1) {
      faults.push(`"${el.textContent.trim()}" is cut`);
    }
  }
  const buttons = [...document.querySelectorAll('pv-poker-table button')].filter(isShown);
  for (const button of buttons) {
    const { left, right } = button.getBoundingClientRect();
    if (left < table.left - 1 || right > table.right + 1) {
      faults.push(`"${button.textContent.trim()}" lies outside of the table`);
    }
  }
  const info = document.querySelector('pv-poker-table .info').getBoundingClientRect();
  for (const button of document.querySelectorAll('pv-poker-table .round')) {
    const { left, right, top, bottom } = button.getBoundingClientRect();
    if (left < info.right && right > info.left && top < info.bottom && bottom > info.top) {
      faults.push(`the button ${button.dataset.key} lies on the round`);
    }
  }
  return { faults };
}

/** Puts a state into the save made from `start`, a run as the page saved it, and opens it. */
async function show(page, start, { seed, state }) {
  const run = JSON.parse(start);
  run.data.seed = `poker:free:${seed}`;
  const { deck } = run.data.state;
  const slots = deck.map((_, slot) => slot);
  Object.assign(run.data.state, {
    deck: [...HAND, ...deck.slice(HAND.length)],
    hand: slots.slice(0, HAND.length),
    draw: slots.slice(HAND.length),
    score: 2899,
    charms: CHARMS,
    ...state,
  });
  if (state.round < 5) run.data.state.score = 699;
  await page.evaluate(
    ([key, raw]) => localStorage.setItem(key, raw),
    [RUN_KEY, JSON.stringify(run)],
  );
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('pv-poker-start .open button').click(SLOW);
  await page.locator('pv-poker-table').waitFor(SLOW);
  await page.evaluate(() => document.fonts.ready);
}

/** A page without other saves and a run as the page itself saves it. */
async function openTable(browser, base, [width, height], german) {
  const context = await browser.newContext({
    viewport: { width, height },
    locale: german ? 'de-DE' : 'en-US',
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  await page.goto(`${base}/#/poker`, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-deck="meadow"]').click(SLOW);
  await page.locator('pv-poker-table').waitFor(SLOW);
  return { context, page, start: await page.evaluate((key) => localStorage.getItem(key), RUN_KEY) };
}

/** Text at 200 %: nothing may be cut off or lie outside; `look(name, page, found)` follows. */
export async function checkPokerBigText(browser, base, size, german, look = () => {}) {
  const { context, page, start } = await openTable(browser, base, size, german);
  const faults = [];
  try {
    for (const name of BIG_STATES) {
      await show(page, start, FIT_STATES[name]);
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
      });
      for (const step of ['', ', best hand']) {
        if (step) await page.locator('[data-key="b"]').click();
        await page.waitForTimeout(80);
        const found = await page.evaluate(measureBig);
        const where = `${size.join('x')} ${german ? 'de' : 'en'} at 200 %, ${name}${step}`;
        faults.push(...found.faults.map((fault) => `${where}: ${fault}`));
        await look(`${name}${step}`, page, found);
      }
    }
  } finally {
    await context.close();
  }
  return faults;
}

/** Shows every state once, first without and then with a choice; `look(name, page, found)` follows. */
export async function checkPokerFit(browser, base, [width, height], german, look = () => {}) {
  const { context, page, start } = await openTable(browser, base, [width, height], german);
  const faults = [];
  try {
    for (const [name, fit] of Object.entries(FIT_STATES)) {
      const { boss = null } = fit;
      await show(page, start, fit);
      const check = async (step) => {
        await page.waitForTimeout(80);
        const found = await page.evaluate(measure, { boss });
        const where = `${width}x${height} ${german ? 'de' : 'en'}, ${name}${step}`;
        faults.push(...found.faults.map((fault) => `${where}: ${fault}`));
        await look(`${name}${step}`, page, found);
      };
      await check('');
      await page.locator('[data-key="b"]').click();
      await check(', best hand');
      if (name === 'the longest final boss') {
        await page.locator('[data-key="p"]').click();
        await page.locator('pv-poker-table .said').waitFor(SLOW);
        await check(', played');
      }
      if (name !== 'metronome after a hand') continue;
      // The two longest sentences that a press can bring.
      // aria-disabled is no reason for this page to ignore a press.
      await page.locator('[data-key="t"]').click({ force: true });
      await check(', refused');
      await page.locator('[data-group="A"]').click();
      const picked = await page.locator('[data-card][aria-pressed="true"]').count();
      for (let i = 3; i < picked; i++) {
        await page.locator('[data-card][aria-pressed="true"]').last().click();
      }
      await page.locator('[data-key="t"]').click();
      await page.locator('pv-poker-table .said').waitFor(SLOW);
      await check(', swapped');
    }
  } finally {
    await context.close();
  }
  return faults;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const base = process.argv[2] ?? 'http://localhost:4200';
  const browser = await openBrowser();
  let failed = 0;
  try {
    for (const size of FIT_SIZES) {
      for (const german of [true, false]) {
        const seen = [];
        const faults = await checkPokerFit(browser, base, size, german, (_, __, found) =>
          seen.push(found),
        );
        failed += faults.length;
        const free = Math.min(...seen.map((one) => one.free));
        const { height, card } = seen[0];
        console.log(
          `${size.join('x')} ${german ? 'de' : 'en'}: table ${height} px, ${free} px free, card ${card}, ${seen.length} looks, ${faults.length} faults`,
        );
        for (const fault of faults) console.log(`  ${fault}`);
      }
    }
    for (const size of BIG_SIZES) {
      for (const german of [true, false]) {
        const faults = await checkPokerBigText(browser, base, size, german);
        failed += faults.length;
        console.log(
          `${size.join('x')} ${german ? 'de' : 'en'}: text at 200 %, ${faults.length} faults`,
        );
        for (const fault of faults) console.log(`  ${fault}`);
      }
    }
  } finally {
    await browser.close();
  }
  process.exitCode = failed ? 1 : 0;
}
