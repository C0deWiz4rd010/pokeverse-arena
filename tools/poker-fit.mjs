/**
 * Does the table of Dex Poker fit on one screen, with every boss text and with the longest words? And
 * is everything still there with text at 200 %? Does the number of a big hand stay over the cards, and
 * the bar keep up with it?
 * On the start page: nothing cut off with text at 200 %, no button that hides behind the bars when
 * the focus comes to it, and the main button on the first screen: that of the day, or the one of an
 * open or finished free run. The same for the choice of the stake and for the combo book. After a win
 * the new stake has to be in sight at once.
 * Unit tests have no layout, so this puts the tightest states into the save and measures them.
 * e2e-flows runs the part for small screens. All data is part of the app.
 *
 *   PW_CHANNEL=chrome node tools/poker-fit.mjs http://localhost:4200
 */
import { pathToFileURL } from 'node:url';
import { openBrowser } from './lib/browser.mjs';

const RUN_KEY = 'pv:modes:poker:run';
const META_KEY = 'pv:modes:poker:meta';
const SLOW = { timeout: 20000 };
/**
 * The same letters on every computer: Arial, or Liberation Sans, which is exactly as wide. The font
 * of the system decides otherwise, and the one of Linux is wider than any on a phone.
 */
const FONT = "body { font-family: Arial, 'Liberation Sans', sans-serif !important; }";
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
  // Whoever plays for the first time reads a hint in place of the second line.
  'the first hints': { seed: SEEDS.fog, isNew: true, state: inRound(1, { charms: [] }) },
  'the first hints and high numbers': {
    seed: SEEDS.fog,
    isNew: true,
    state: inRound(14, { charms: CHARMS.slice(0, 4), score: 0 }),
  },
};

/** Five blue Pokémon of water with many chips, and three others. */
const STRONG = [382, 490, 245, 1009, 130, 1, 25, 41];
/** Hands with four and with five digits; both reach the target, so a tick stands before the number. */
const BURSTS = [
  { digits: 4, seed: SEEDS.fog, cards: STRONG, state: inRound(1, { charms: [], score: 0 }) },
  {
    digits: 5,
    seed: SEEDS.fog,
    cards: STRONG,
    state: inRound(14, {
      hands: 1,
      prev: 'color',
      streak: 3,
      score: 0,
      charms: ['prism-scale', 'expert-belt', 'focus-sash', 'metronome', 'life-orb'],
    }),
  },
];

/** States with the longest lines, for text at 200 %. */
const BIG_STATES = [
  'ceiling',
  'metronome after a hand',
  'the longest final boss',
  'the first hints and high numbers',
];
/** The narrow screens of the contract; the page may be scrolled down there, never sideways. */
export const BIG_SIZES = [
  [320, 640],
  [375, 812],
  [568, 320],
];

/** What does not fit, as sentences. Runs in the page. */
function measure({ boss, hint }) {
  const faults = [];
  const box = (el) => el.getBoundingClientRect();
  const all = (q) => [...document.querySelectorAll(q)].filter((el) => el.getClientRects().length);
  const table = all('pv-poker-table .table')[0];
  if ((table.dataset.boss ?? null) !== boss) {
    faults.push(`the boss is ${table.dataset.boss}, so the seed of ${boss} is out of date`);
  }
  if (all('pv-poker-table .hint').length !== (hint ? 1 : 0)) {
    faults.push(hint ? 'the hint is missing' : 'there is a hint that was learned already');
  }
  const lines = '.points, .about span, .kind, .word, .formula, .said, .hint';
  for (const el of all(`pv-poker-table :is(${lines})`)) {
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
  for (const el of document.querySelectorAll(
    'pv-poker-table :is(.points, .formula, .said, .hint)',
  )) {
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

/**
 * What of a page (`root`) is cut off or lies outside of its card, or of the page, as sentences: also a
 * word that breaks, and the chips of a card. Runs in the page.
 */
function measureStart(root) {
  const faults = [];
  const page = document.querySelector(root).getBoundingClientRect();
  const range = document.createRange();
  for (const el of document.querySelectorAll(
    `${root} :is(h2, h3, p, strong, small, li, dt, dd, .word, .size, [role="radio"] span)`,
  )) {
    if (!el.getClientRects().length || el.closest('[aria-hidden="true"], .sr-only')) continue;
    const frame = (
      el.closest('button, .cover, .glass, .which, .content') ?? el
    ).getBoundingClientRect();
    range.selectNodeContents(el);
    const cut = Math.max(
      ...[...range.getClientRects()].map((r) =>
        Math.max(
          r.right - Math.min(frame.right, page.right),
          Math.max(frame.left, page.left) - r.left,
        ),
      ),
    );
    if (cut > 1) faults.push(`"${el.textContent.trim()}" is cut by ${Math.round(cut)} px`);
  }
  // The names of decks, stakes and combos are read at a glance, so none may break inside of a word,
  // nor between a number and its percent sign.
  const names = `${root} :is([data-deck] strong, .album strong, .word, [role="radio"] span)`;
  for (const el of document.querySelectorAll(names)) {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      for (const { 0: word, index } of walker.currentNode.data.matchAll(/[\p{L}\d]+(?:\s*%)?/gu)) {
        range.setStart(walker.currentNode, index);
        range.setEnd(walker.currentNode, index + word.length);
        const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
        if (lines.size > 1) faults.push(`"${word}" breaks`);
      }
    }
  }
  for (const chips of document.querySelectorAll(`${root} pv-poker-card .top b`)) {
    const card = chips.closest('pv-poker-card').getBoundingClientRect();
    const cut = card.top - chips.getBoundingClientRect().top;
    if (cut > 0.5) faults.push(`the chips ${chips.textContent.trim()} are cut by ${cut} px`);
  }
  for (const button of document.querySelectorAll(`${root} button`)) {
    const { left, right, width, height } = button.getBoundingClientRect();
    const name = button.textContent.trim();
    if (left < page.left - 1 || right > page.right + 1) faults.push(`"${name}" lies outside`);
    if (Math.min(width, height) < 43.9) {
      faults.push(`"${name}" is only ${Math.round(width)} x ${Math.round(height)}`);
    }
  }
  return faults;
}

/** By how many pixels an element lies below the navigation, or above the screen. Runs in the page. */
function hiddenBy(selector) {
  const nav = document.querySelector('pv-bottom-nav nav');
  const floor = nav?.getClientRects().length ? nav.getBoundingClientRect().top : window.innerHeight;
  const { top, bottom } = document.querySelector(selector).getBoundingClientRect();
  return Math.round(Math.max(bottom - floor, -top, 0));
}

/** Whether header or navigation lie on the button with the focus. Runs in the page. */
function isFocusCovered() {
  const el = document.activeElement;
  const { left, top, width, height } = el.getBoundingClientRect();
  return [top + 2, top + height - 2].some(
    (y) => !el.contains(document.elementFromPoint(left + width / 2, y)),
  );
}

/** Puts a state into the save made from `start`, a run and a meta as the page saved it, and opens it. */
async function show(page, start, { seed, state, cards = HAND, isNew = false }) {
  const run = JSON.parse(start.run);
  const meta = JSON.parse(start.meta);
  // The seed of another run: there the star was used.
  meta.data.hints = isNew
    ? { star: null, swap: false, buy: false }
    : { star: 'poker:free:old', swap: true, buy: true };
  run.data.seed = `poker:free:${seed}`;
  const { deck } = run.data.state;
  const slots = deck.map((_, slot) => slot);
  Object.assign(run.data.state, {
    deck: [...cards, ...deck.slice(cards.length)],
    hand: slots.slice(0, cards.length),
    draw: slots.slice(cards.length),
    score: state.round < 5 ? 699 : 2899,
    charms: CHARMS,
    ...state,
  });
  await page.evaluate(
    (saves) => saves.forEach(([key, save]) => localStorage.setItem(key, JSON.stringify(save))),
    [
      [RUN_KEY, run],
      [META_KEY, meta],
    ],
  );
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('pv-poker-start .open button').click(SLOW);
  await page.locator('pv-poker-table').waitFor(SLOW);
  await page.addStyleTag({ content: FONT });
  await page.evaluate(() => document.fonts.ready);
}

/** A page without other saves and a run as the page itself saves it. */
async function openTable(browser, base, [width, height], german, reducedMotion = 'reduce') {
  const context = await browser.newContext({
    viewport: { width, height },
    locale: german ? 'de-DE' : 'en-US',
    reducedMotion,
  });
  const page = await context.newPage();
  await page.goto(`${base}/#/poker`, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-deck="meadow"]').click(SLOW);
  await page.locator('pv-poker-table').waitFor(SLOW);
  const run = await page.evaluate((key) => localStorage.getItem(key), RUN_KEY);
  // The first use of the star is what puts the meta into the save.
  await page.locator('[data-key="b"]').click(SLOW);
  await page.waitForFunction((key) => localStorage.getItem(key), META_KEY, SLOW);
  const meta = await page.evaluate((key) => localStorage.getItem(key), META_KEY);
  return { context, page, start: { run, meta } };
}

/** Plays the chosen hand and looks at every frame of its count. Runs in the page. */
function watchBurst() {
  const box = (q) => document.querySelector(q)?.getBoundingClientRect();
  const hand = box('.hand');
  const seen = { text: '', out: -Infinity, lag: 0, frames: 0 };
  document.querySelector('[data-key="p"]').click();
  return new Promise((done) => {
    const look = () => {
      const pill = box('.burst span');
      if (!pill && seen.frames) return done(seen);
      if (pill) {
        seen.frames += 1;
        seen.text = document.querySelector('.burst').textContent.trim();
        const out = Math.max(hand.left - pill.left, pill.right - hand.right);
        seen.out = Math.max(seen.out, Math.round(out));
        const bar = document.querySelector('.track i:not(.outlook)');
        const drawn = (bar.getBoundingClientRect().width * 100) / box('.track').width;
        seen.lag = Math.max(seen.lag, Math.round(Math.abs(drawn - parseFloat(bar.style.width))));
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
}

/** The number of a big hand may not leave the cards, and the bar has to show what it says. */
export async function checkPokerBursts(browser, base, size, look = () => {}) {
  const { context, page, start } = await openTable(browser, base, size, true, 'no-preference');
  const faults = [];
  try {
    for (const burst of BURSTS) {
      await show(page, start, burst);
      await page.locator('[data-key="b"]').click();
      const found = await page.evaluate(watchBurst);
      const where = `${size.join('x')}, a hand of ${found.text}`;
      const digits = found.text.replace(/\D/g, '').length;
      if (digits !== burst.digits) faults.push(`${where}: it should have ${burst.digits} digits`);
      if (found.out > 0) faults.push(`${where}: it leaves the cards by ${found.out} px`);
      if (found.lag > 2) faults.push(`${where}: the bar is ${found.lag} % behind`);
      await look(found);
    }
  } finally {
    await context.close();
  }
  return faults;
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

/** A player who knows the game: the last stake chosen, and a book with all sizes. */
const OLD_HAND = {
  runs: 9,
  rounds: 400,
  stake: { meadow: 8, tide: 2, ember: 8, grove: 1, sky: 1, dusk: 8 },
  pick: { meadow: 7, tide: 1, ember: 1, grove: 1, sky: 1, dusk: 1 },
  // No five of a color: its achievement would lay a toast over the page.
  book: '03440'.repeat(2) + '03450'.repeat(9),
};

/** The choice of the stake and the combo book, with normal text and with text at 200 %. */
async function checkStakesAndBook(page, base, where, look) {
  const faults = [];
  const bigger = (size) =>
    page.evaluate((to) => {
      document.documentElement.style.fontSize = to;
    }, size);
  const measure = async (name, root) => {
    for (const size of ['', '200%']) {
      await bigger(size);
      await page.waitForTimeout(80);
      const found = await page.evaluate(measureStart, root);
      const at = size ? ', text at 200 %' : '';
      faults.push(...found.map((fault) => `${where}, ${name}${at}: ${fault}`));
      await look(`${name}${at}`, page);
    }
    await bigger('');
  };
  await page.evaluate(
    ([key, over]) => {
      const save = JSON.parse(localStorage.getItem(key));
      Object.assign(save.data, over);
      localStorage.setItem(key, JSON.stringify(save));
    },
    [META_KEY, OLD_HAND],
  );
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('[data-deck="meadow"] .stakes').waitFor(SLOW);
  await page.addStyleTag({ content: FONT });
  await page.evaluate(() => document.fonts.ready);
  await measure('stakes open', 'pv-poker-start');
  await page.locator('[data-deck="meadow"]').click(SLOW);
  await page.locator('[role="dialog"] .btn-primary:focus').waitFor(SLOW);
  const isSeen = await page.evaluate(() => {
    const box = (q) => document.querySelector(q).getBoundingClientRect();
    const [chosen, list] = [box('[aria-checked="true"]'), box('[role="dialog"] .content')];
    return chosen.top >= list.top - 1 && chosen.bottom <= list.bottom + 1;
  });
  if (!isSeen) faults.push(`${where}: the chosen stake is out of sight`);
  await measure('choosing a stake', '[role="dialog"] .panel');
  await page.keyboard.press('Escape');
  await page.locator('[role="dialog"]').waitFor({ ...SLOW, state: 'detached' });
  await page.goto(`${base}/#/poker?book=all`, { waitUntil: 'domcontentloaded' });
  await page.locator('pv-poker-book').waitFor(SLOW);
  await measure('the combo book', 'pv-poker-book');
  return faults;
}

/** One card wins the run at stake 1, which opens stake 2. */
const NEARLY_WON = { seed: SEEDS.fog, state: inRound(15, { hands: 1, score: 8699 }) };

/** The first win: the new stake is in sight without scrolling, and so it is in the choice after it. */
async function checkWin(browser, base, size, german, look) {
  const { context, page, start } = await openTable(browser, base, size, german);
  const faults = [];
  const where = `${size.join('x')} ${german ? 'de' : 'en'}, first win`;
  try {
    await show(page, start, NEARLY_WON);
    await page.locator('[data-card="1"]').click(SLOW);
    await page.locator('[data-key="p"]').click(SLOW);
    await page.locator('pv-poker-result h2:focus').waitFor(SLOW);
    if (!(await page.locator('pv-poker-result .sheet .pill').count())) {
      return [`${where}: the headline names no new stake`];
    }
    const low = await page.evaluate(hiddenBy, 'pv-poker-result .sheet .pill');
    // On a phone the button for the next run stays above the navigation and covers what is below it.
    const under = await page.evaluate(() => {
      const box = (q) => document.querySelector(`pv-poker-result ${q}`).getBoundingClientRect();
      return Math.round(box('.sheet .pill').bottom - box('.again').top);
    });
    if (low || under > 0) faults.push(`${where}: the new stake is out of sight`);
    await look('first win', page);
    await page.locator('pv-poker:not([data-locked])').waitFor(SLOW);
    await page.locator('pv-poker-result .again').click(SLOW);
    await page.locator('[role="dialog"] .btn-primary:focus').waitFor(SLOW);
    const isSeen = await page.evaluate(() => {
      const box = (q) => document.querySelector(q).getBoundingClientRect();
      const list = box('[role="dialog"] .content');
      return ['[data-stake="1"]', '[data-stake="2"]'].every(
        (q) => box(q).top >= list.top - 1 && box(q).bottom <= list.bottom + 1,
      );
    });
    if (!isSeen) faults.push(`${where}: the new stake is out of sight in the choice`);
    for (const text of ['', '200%']) {
      await page.evaluate((to) => {
        document.documentElement.style.fontSize = to;
      }, text);
      await page.waitForTimeout(80);
      const name = `choosing after a win${text ? ', text at 200 %' : ''}`;
      const cut = await page.evaluate(measureStart, '[role="dialog"] .panel');
      faults.push(...cut.map((fault) => `${where}, ${name}: ${fault}`));
      await look(name, page);
    }
  } finally {
    await context.close();
  }
  return faults;
}

const DAILY_BUTTON = 'pv-poker-daily .btn-primary';
const FREE_BUTTON = 'pv-poker-start .open .btn';
/** The states of the start page, each reached from the one before, and the button that matters most. */
const STARTS = {
  new: { begin: async () => {}, main: DAILY_BUTTON },
  'free run open': {
    begin: async (page) => {
      await page.locator('[data-deck="meadow"]').click(SLOW);
      await page.locator('pv-poker-table').waitFor(SLOW);
    },
    main: FREE_BUTTON,
  },
  'free run over': {
    begin: async (page) => {
      await page.locator(FREE_BUTTON).click(SLOW);
      await page.locator('[data-key="i"]').click(SLOW);
      await page.locator('[role="dialog"] .danger').click(SLOW);
      await page.locator('[role="alertdialog"] .confirm').click(SLOW);
      await page.locator('pv-poker-result').waitFor(SLOW);
    },
    main: FREE_BUTTON,
  },
  'daily run open': {
    begin: async (page) => {
      await page.locator(DAILY_BUTTON).click(SLOW);
      await page.locator('pv-poker-table').waitFor(SLOW);
    },
    main: DAILY_BUTTON,
  },
};

/**
 * The start page, new, with a free run open and over, and with an open daily run: walks through it with
 * Tab, and then looks at it with text at 200 %. After that the stakes, the combo book and a win.
 * `look(name, page)` follows on each.
 */
export async function checkPokerStart(browser, base, [width, height], german, look = () => {}) {
  const context = await browser.newContext({
    viewport: { width, height },
    locale: german ? 'de-DE' : 'en-US',
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  const faults = [];
  try {
    for (const [name, { begin, main }] of Object.entries(STARTS)) {
      await page.goto(`${base}/#/poker`, { waitUntil: 'domcontentloaded' });
      await begin(page);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.locator('pv-poker-start .about').first().waitFor(SLOW);
      await page.addStyleTag({ content: FONT });
      await page.evaluate(() => document.fonts.ready);
      const where = `${width}x${height} ${german ? 'de' : 'en'}, start, ${name}`;
      const low = await page.evaluate(hiddenBy, main);
      if (low) faults.push(`${where}: the main button is ${low} px below the first screen`);
      await look(name, page);
      const buttons = await page.locator('pv-poker-start button').count();
      const seen = new Set();
      for (let i = 0; i < 60 && seen.size < buttons; i++) {
        await page.keyboard.press('Tab');
        const button = page.locator('pv-poker-start button:focus');
        if (!(await button.count())) continue;
        const text = (await button.textContent()).trim();
        seen.add(text);
        if (await page.evaluate(isFocusCovered)) {
          faults.push(`${where}: "${text}" is covered when the focus comes to it`);
          await look(`${name}, covered`, page);
        }
      }
      if (seen.size < buttons)
        faults.push(`${where}: Tab reaches ${seen.size} of ${buttons} buttons`);
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
      });
      await page.waitForTimeout(80);
      const cut = await page.evaluate(measureStart, 'pv-poker-start');
      faults.push(...cut.map((fault) => `${where}, text at 200 %: ${fault}`));
      await look(`${name}, 200 %`, page);
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '';
      });
    }
    // The star puts the progress into the save.
    await page.goto(`${base}/#/poker`, { waitUntil: 'domcontentloaded' });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('pv-poker-daily .btn-primary').click(SLOW);
    await page.locator('[data-key="b"]').click(SLOW);
    await page.waitForFunction((key) => localStorage.getItem(key), META_KEY, SLOW);
    const where = `${width}x${height} ${german ? 'de' : 'en'}`;
    faults.push(...(await checkStakesAndBook(page, base, where, look)));
  } finally {
    await context.close();
  }
  faults.push(...(await checkWin(browser, base, [width, height], german, look)));
  return faults;
}

/** Shows every state once, first without and then with a choice; `look(name, page, found)` follows. */
export async function checkPokerFit(browser, base, [width, height], german, look = () => {}) {
  const { context, page, start } = await openTable(browser, base, [width, height], german);
  const faults = [];
  try {
    for (const [name, fit] of Object.entries(FIT_STATES)) {
      const { boss = null, isNew = false } = fit;
      await show(page, start, fit);
      const check = async (step, hint = false) => {
        await page.waitForTimeout(80);
        const found = await page.evaluate(measure, { boss, hint });
        const where = `${width}x${height} ${german ? 'de' : 'en'}, ${name}${step}`;
        faults.push(...found.faults.map((fault) => `${where}: ${fault}`));
        await look(`${name}${step}`, page, found);
      };
      await check('', isNew);
      await page.locator('[data-key="b"]').click();
      await check(', best hand');
      if (isNew) {
        // The second hint comes once nothing is chosen, unless the best hand is enough.
        const wins = await page.locator('.preview.wins').count();
        await page.keyboard.press('Escape');
        await check(', put back', !wins);
        await page.locator('[data-key="b"]').click();
        await page.locator('[data-key="p"]').click();
        if (wins) continue;
        await page.waitForFunction(
          () => !document.querySelector('[data-card][aria-pressed="true"]'),
        );
        await check(', played', true);
      }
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
  const base = process.argv[2] ?? process.env.SHOTS_BASE ?? 'http://localhost:4200';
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
    for (const size of FIT_SIZES) {
      const seen = [];
      const faults = await checkPokerBursts(browser, base, size, (found) => seen.push(found));
      failed += faults.length;
      const told = seen.map(({ text, out, lag }) => `${text} (${-out} px free, bar ${lag} % off)`);
      console.log(`${size.join('x')}: big hands ${told.join(', ')}, ${faults.length} faults`);
      for (const fault of faults) console.log(`  ${fault}`);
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
    for (const size of FIT_SIZES) {
      for (const german of [true, false]) {
        const faults = await checkPokerStart(browser, base, size, german);
        failed += faults.length;
        console.log(
          `${size.join('x')} ${german ? 'de' : 'en'}: start page, ${faults.length} faults`,
        );
        for (const fault of faults) console.log(`  ${fault}`);
      }
    }
  } finally {
    await browser.close();
  }
  process.exitCode = failed ? 1 : 0;
}
