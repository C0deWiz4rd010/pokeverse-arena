/**
 * Goes through Rift Hunter: start page, help, options, the tutorial, a room, the pause, a reload between
 * two rooms, every kind of cards, a run that is given up and one that is won, with its coins, the camp
 * with nothing, something and everything bought, the levels of risk, the collector's book while it is
 * empty, half full and full, and the Daily Run: open, begun, an older one, its result with coins and with
 * the limit of the day, and done. e2e-flows
 * runs it as a test and fights through the first room for it; e2e-axe and i18n-scan look at every kind
 * of screen on the way, because opening the route shows only the first one. For them the fight is
 * skipped, and whatever lies deeper in a run is always put into the save: playing until there takes
 * minutes, and is luck.
 * Needs a browser context without a save of the Rift. All data is part of the app.
 *
 *   PW_CHANNEL=chrome node tools/rift-states.mjs http://127.0.0.1:4200
 */
import { pathToFileURL } from 'node:url';
import { openBrowser } from './lib/browser.mjs';
import {
  COINS_KEY,
  DAILY_KEY,
  DAYRUN_KEY,
  META_KEY,
  RUN_KEY,
  SLOW,
  byKeys,
  drawn,
  expect,
  press,
  savedState,
  stored,
} from './lib/rift.mjs';
import { expectTaught, followLesson } from './rift-tutorial.mjs';

const START = 'pv-rift-start';
const MAIN = `${START} .cards-actions .btn-primary`;
const PAUSE = 'pv-rift-pause';
const CAMP = 'pv-rift-camp';
const CAMP_DOOR = `${START} .camp button`;
const BOOK = 'pv-rift-book';
/** The last of the small buttons, on the start page as on the result. */
const BOOK_DOOR = '.cards-actions pv-rift-options-button:last-of-type button';
/** With the rooms that are needed below: shop or rest in the third, rest or riddle in the eighth. */
const SEED = 'e2e-b';
const [SHOP, REST, RIDDLE] = [
  { phase: 'shop', path: [0, 0, 0] },
  { phase: 'rest', path: [0, 0, 1] },
  { phase: 'riddle', path: [0, 0, 0, 0, 0, 0, 0, 1] },
];
const LAST_ROOM = 14;
const FIRST_WIN = 100;
const RISK = 'pv-rift-risk';
const CARD = 'pv-rift-daily-card button';
const DAILY = 'pv-rift-daily';
const DAILY_START = `${DAILY} .bar .btn-primary`;
const END = 'pv-rift-end';
/** Behind the second boss, so that two zones are paid, and what all modes together pay in a day. */
const [FAR, TWO_ZONES, COIN_CAP] = [11, 40, 150];
const EVERYTHING = {
  hp: 3,
  rerolls: 3,
  sparks: 3,
  heroes: [473, 169, 105, 823, 150, 212, 248, 94, 149, 359, 376, 35],
  packs: [1, 2],
};

/** What you have met, for the collector's book: something of each kind, and all there is. */
const PARTS = ['first', 'others', 'dodge', 'passive'];
const FULL = {
  boons: ['fire', 'electric', 'ice', 'water', 'grass', 'rock'].flatMap((family) =>
    PARTS.map((part) => `${family}-${part}`),
  ),
  items: [
    ...['life-orb', 'leftovers', 'scope-lens', 'focus-sash'],
    ...['quick-claw', 'wide-lens', 'shell-bell', 'metronome'],
  ],
  foes: [
    ...[10, 187, 19, 84, 60, 37, 41, 595, 111, 302],
    ...[74, 703, 436, 173, 355, 228, 337, 605, 375, 36],
  ],
  bosses: ['snorlax', 'steelix', 'giratina'],
};
const HALF = {
  boons: FULL.boons.filter((_, i) => i % 5 < 3),
  items: FULL.items.slice(1, 4),
  foes: FULL.foes.slice(0, 9),
  bosses: ['snorlax'],
};

/** Attached is enough: some of these elements have no box of their own, only their children do. */
const see = (page, selector) =>
  page
    .locator(selector)
    .first()
    .waitFor({ ...SLOW, state: 'attached' });
const gone = (page, selector) =>
  page
    .locator(selector)
    .first()
    .waitFor({ ...SLOW, state: 'detached' });

/** Puts another state into the slot and loads the page anew, as if the run had come that far. */
async function jump(page, over, name = SEED) {
  await page.evaluate(
    ([key, seed, more]) => {
      const save = JSON.parse(localStorage.getItem(key));
      const { state } = save.data;
      const next = { ...state, ...more, rev: state.rev + 100, room: more.path.length - 1 };
      save.data = { ...save.data, seed, state: next };
      localStorage.setItem(key, JSON.stringify(save));
    },
    [RUN_KEY, name, { sparks: 90, hp: 40, ...over }],
  );
  await page.reload({ waitUntil: 'domcontentloaded' });
}

async function goOnWith(page, over, cards) {
  await jump(page, over);
  await see(page, START);
  await press(page, MAIN);
  await see(page, cards);
}

/**
 * Resolves to what is saved once it is as it should be. A page can be there before its save: the lock
 * that guards it is kept for a moment by whatever was written before.
 */
async function saved(page, key, isRight, fault) {
  const { timeout } = SLOW;
  for (const end = Date.now() + timeout; ; await page.waitForTimeout(50)) {
    const data = await stored(page, key);
    if (isRight(data)) return data;
    expect(Date.now() < end, fault);
  }
}

/** Help and options, opened from the start page. */
async function lookAround(page, check) {
  const [options, help] = [1, 2].map(
    (n) => `${START} .cards-actions pv-rift-options-button:nth-of-type(${n}) button`,
  );
  await press(page, help);
  await see(page, 'pv-rift-help');
  await check('help');
  await page.evaluate(() => {
    for (const topic of document.querySelectorAll('pv-rift-help details')) topic.open = true;
  });
  await check('help, all of it');
  await page.keyboard.press('Escape');
  await gone(page, 'pv-rift-help');
  await press(page, options);
  await see(page, 'pv-rift-options');
  await check('options');
  await page.keyboard.press('Escape');
  await gone(page, 'pv-rift-options');
}

/** Puts shards and purchases into what stays between the runs, and comes back to the same page. */
async function own(page, shards, camp, selector, more = {}) {
  await page.evaluate(
    ([key, change]) => {
      // Before the first run nothing is saved; the page repairs what is missing.
      const save = JSON.parse(localStorage.getItem(key) ?? '{"v":1,"data":{"v":1}}');
      save.data = { ...save.data, ...change };
      localStorage.setItem(key, JSON.stringify(save));
    },
    [META_KEY, { shards, camp, ...more }],
  );
  await page.reload({ waitUntil: 'domcontentloaded' });
  await see(page, selector);
}

/** The camp from a page that has a door to it, and back again. */
async function visitCamp(page, from, check, label, work = async () => {}) {
  await press(page, from);
  await see(page, CAMP);
  await check(label);
  await work();
  await page.keyboard.press('Escape');
  await gone(page, CAMP);
}

/** What has to be there without scrolling, on every screen and with every size of text. */
async function inSight(page, selector) {
  const [top, bottom, height] = await page.evaluate((one) => {
    const box = document.querySelector(one).getBoundingClientRect();
    return [box.top, box.bottom, window.innerHeight].map(Math.round);
  }, selector);
  const isSeen = top >= 0 && bottom <= height;
  expect(isSeen, `${selector} lies at ${top} to ${bottom} of ${height} px`);
}

/** With eighteen Pokémon no screen has room for all, and still the button to begin is in sight. */
async function checkFull(page, check) {
  await check('start with all Pokémon');
  await inSight(page, MAIN);
}

/**
 * The collector's book, closed as it opens and with every chapter open, and back again. `from`: the page
 * with a button for it; without one the address leads there, as long as nobody has met anything.
 */
async function visitBook(page, from, check, label, sum) {
  if (from) await press(page, `${from} ${BOOK_DOOR}`);
  else await page.evaluate(() => (window.location.hash = '#/rift?book=all'));
  await see(page, BOOK);
  const found = await page.locator(`${BOOK} .progress`).textContent();
  expect(found.trim().startsWith(`${sum} `), `the book says "${found.trim()}" and not ${sum}`);
  await check(`book, ${label}`);
  await page.evaluate(() => {
    for (const chapter of document.querySelectorAll('pv-rift-book details')) chapter.open = true;
  });
  await check(`book, ${label}, all of it`);
  await page.keyboard.press('Escape');
  await gone(page, BOOK);
  await page.waitForFunction(() => !window.location.hash.includes('book'), null, SLOW);
}

/** The full book, for a look at it with large text. Needs the start page. */
export async function walkBook(page, check) {
  await own(page, 0, EVERYTHING, START, { runs: 9, seen: FULL });
  await visitBook(page, START, check, 'full', 55);
}

/** Only the start page and the camp, for a look at them with large text. Needs the start page. */
export async function walkCamp(page, check) {
  await own(page, 75, { ...EVERYTHING, rerolls: 1, sparks: 0, packs: [1] }, CAMP_DOOR);
  await checkFull(page, check);
  await visitCamp(page, CAMP_DOOR, check, 'camp, some of it bought', async () => {
    await press(page, `${CAMP} [data-item="pack2"]`);
    await see(page, 'pv-rift-ask');
    await check('question before a purchase');
    await press(page, 'pv-rift-ask .btn-primary');
    await see(page, `${CAMP} .bar [role="status"] pv-icon`);
    await check('camp, just bought');
  });
}

/** The levels of risk, with one of them still locked. Needs the start page. */
async function chooseRisk(page, check) {
  await press(page, `${RISK} summary`);
  await press(page, `${RISK} [role="radio"]:nth-child(5)`);
  await see(page, `${RISK} [role="radio"]:nth-child(5)[aria-checked="true"]`);
  await check('levels of risk');
}

/** Puts the open Daily Run into another state, and with `isOld` into another day, and loads anew. */
async function changeDaily(page, state, isOld = false) {
  await page.evaluate(
    ([runKey, dailyKey, change, old]) => {
      const [run, daily] = [runKey, dailyKey].map((key) => JSON.parse(localStorage.getItem(key)));
      Object.assign(run.data.state, change, { rev: run.data.state.rev + 100 });
      if (old) {
        const day = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
        Object.assign(run.data, { day, seed: `rift-${day}` });
        daily.data.key = day;
      }
      localStorage.setItem(runKey, JSON.stringify(run));
      localStorage.setItem(dailyKey, JSON.stringify(daily));
    },
    [DAYRUN_KEY, DAILY_KEY, state, isOld],
  );
  await page.reload({ waitUntil: 'domcontentloaded' });
}

async function openDaily(page, check, label) {
  await press(page, CARD);
  await see(page, DAILY);
  await check(label);
}

async function beginDaily(page) {
  await press(page, DAILY_START);
  await see(page, 'pv-rift-hud');
  await gone(page, DAILY);
}

/** From the result back to the start page, once the slot is empty. */
async function putAway(page) {
  await press(page, `${END} .cards-actions .btn-primary`);
  await see(page, START);
  await saved(page, DAYRUN_KEY, (run) => run === null, 'the slot of the Daily Run is still full');
}

/**
 * The Daily Run: begun, made an older one that has used up its restarts, and the one of today, won when
 * the coins of the day run out. Needs the start page and a day without a Daily Run.
 */
export async function walkDaily(page, check) {
  const total = async () => (await stored(page, COINS_KEY))?.total ?? 0;
  await openDaily(page, check, 'daily run, open');
  // Nobody may use up the one try without having read that it is one.
  await inSight(page, `${DAILY} .once`);
  await inSight(page, DAILY_START);
  await beginDaily(page);
  const isBegun = (run) => run?.state.daily && run.state.risk === 1 && run.state.phase === 'room';
  await saved(page, DAYRUN_KEY, isBegun, 'the Daily Run was not saved');
  await page.keyboard.press('Escape');
  await see(page, PAUSE);
  await check('paused in the daily run');
  await press(page, `${PAUSE} [data-ask]`);
  await check('question before the end of the daily run');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await see(page, CARD);
  await openDaily(page, check, 'daily run, begun');

  const path = Array(FAR + 1).fill(0);
  const far = { room: FAR, path, shards: 60, hp: 40, restarts: 2, roomRestarts: 2 };
  await changeDaily(page, far, true);
  await see(page, CARD);
  await check('start with an older daily run');
  await openDaily(page, check, 'daily run, an older one');
  // Going on is the third time in this room, so the result comes without another fight.
  await see(page, `${DAILY} .cost.warn`);
  await press(page, `${DAILY} .bar .btn:nth-of-type(2)`);
  await see(page, 'pv-rift-daily-ask');
  await check('question before the daily run of today');
  await page.keyboard.press('Escape');
  await gone(page, 'pv-rift-daily-ask');
  const before = await total();
  await press(page, DAILY_START);
  await see(page, `${END} pv-payout-line`);
  await check('result of a daily run');
  const paid = (coins) => coins?.total === before + TWO_ZONES;
  await saved(page, COINS_KEY, paid, `two zones did not pay ${TWO_ZONES} coins`);
  await putAway(page);

  await press(page, CARD);
  await beginDaily(page);
  await saved(page, DAYRUN_KEY, isBegun, 'the Daily Run of today was not saved');
  await changeDaily(page, {
    phase: 'end',
    won: true,
    path: Array(LAST_ROOM + 1).fill(0),
    room: LAST_ROOM,
  });
  await see(page, `${END} pv-payout-line .limit`);
  await check('result of a daily run, limit reached');
  const isCapped = (coins) => coins?.total === COIN_CAP;
  await saved(page, COINS_KEY, isCapped, 'the limit of the day was not kept');
  await putAway(page);
  await openDaily(page, check, 'daily run, done');
  await page.keyboard.press('Escape');
  await gone(page, DAILY);
}

/** From the result of the first run: nothing is bought yet, then something, then everything. */
async function spend(page, check) {
  const door = 'pv-rift-end .cards-actions pv-rift-options-button:nth-of-type(1) button';
  await visitCamp(page, door, check, 'camp, nothing bought');
  await own(page, 95, { ...EVERYTHING, rerolls: 1, sparks: 0, heroes: [94], packs: [] }, door);
  await check('result with something to buy');
  await visitCamp(page, door, check, 'camp, some of it bought', async () => {
    await press(page, `${CAMP} [data-item="hero35"]`);
    await see(page, 'pv-rift-ask');
    await check('question before a purchase');
    await press(page, 'pv-rift-ask .btn-primary');
    await see(page, `${CAMP} .bar [role="status"] pv-icon`);
    await check('camp, just bought');
    const { shards, camp } = await stored(page, META_KEY);
    expect(shards === 65 && camp.heroes.includes(35), 'the purchase was not saved');
  });
  await own(page, 12, EVERYTHING, door);
  await visitCamp(page, door, check, 'camp, everything bought');
  await own(page, 12, EVERYTHING, door, { seen: HALF });
  await visitBook(page, 'pv-rift-end', check, 'half full', 28);
}

/** Around in a square while attack 1 goes off by itself. The options make sure that this is enough. */
async function fight(page) {
  const [ways, attacks] = [
    ['s', 'd', 'w', 'a'],
    ['k', 'l', 'i'],
  ];
  const cards = page.locator('pv-rift-cards');
  for (let i = 0; !(await cards.count()); i++) {
    expect(i < 300, 'the first room is never over');
    await page.keyboard.down(ways[i % 4]);
    await page.keyboard.press(attacks[i % 3]);
    await page.waitForTimeout(400);
    await page.keyboard.up(ways[i % 4]);
  }
  expect((await savedState(page)).kills > 0, 'nobody was defeated');
}

/** Before a real fight: attack 1 by itself and as little damage as the options have. */
async function makeEasy(page) {
  await page.evaluate(() => {
    const key = 'pv:rift:options';
    const save = JSON.parse(localStorage.getItem(key));
    save.data = { ...save.data, auto: true, damagePct: 40 };
    localStorage.setItem(key, JSON.stringify(save));
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await see(page, START);
}

/** Start a run, look at its first room and its menu, and reach the cards. */
async function firstRoom(page, check, isReal) {
  if (isReal) await makeEasy(page);
  await press(page, MAIN);
  await see(page, 'pv-rift-hud');
  const state = await savedState(page);
  expect(state?.phase === 'room' && state.room === 0, 'the run did not begin with its first room');
  await check('a room');
  await page.keyboard.press('Escape');
  await see(page, PAUSE);
  await check('paused');
  await press(page, `${PAUSE} [data-ask]`);
  await check('question before the end of a run');
  await press(page, `${PAUSE} .btn-primary`);
  await press(page, `${PAUSE} .btn-primary`);
  await gone(page, PAUSE);
  if (isReal) {
    await fight(page);
    expect((await savedState(page)).phase === 'offer', 'no cards after the first room');
  } else {
    await goOnWith(page, { phase: 'offer', path: [0] }, 'pv-rift-offer');
  }
}

/** Between two rooms: a reload keeps the run, and it goes on where it was. */
async function comeBack(page, check) {
  const before = await savedState(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await see(page, `${START} .where`);
  await check('start with an open run');
  await inSight(page, MAIN);
  await press(page, `${START} .cards-actions .btn:not(.btn-primary):not(.btn-ghost)`);
  await see(page, '#rift-ends');
  await check('question before a new run');
  await press(page, MAIN);
  await see(page, 'pv-rift-fork');
  const after = await savedState(page);
  const same = ({ phase, room, hp, build }) => JSON.stringify([phase, room, hp, build]);
  expect(same(before) === same(after), 'the reload changed the run');
}

/**
 * `look(label)` is awaited on every kind of screen. `isReal`: the first room is really fought, which
 * takes about 25 seconds. Throws when the run does not go as it should.
 */
export async function walkRift(page, base, look = async () => {}, isReal = false) {
  const check = async (label) => {
    await drawn(page);
    await look(label);
  };
  await page.goto(`${base}/#/rift`, { waitUntil: 'domcontentloaded' });
  await page.locator(START).waitFor({ timeout: 60000 });
  await check('start');
  await lookAround(page, check);
  await visitBook(page, null, check, 'empty', 0);
  await press(page, `${START} .lesson .btn:not(.btn-ghost)`);
  await followLesson(page, byKeys(page), check);
  await expectTaught(page);
  await check('start after the tutorial');
  expect(!(await page.locator(CAMP_DOOR).count()), 'the camp has a door before the first run');

  await firstRoom(page, check, isReal);
  await see(page, 'pv-rift-offer');
  await check('cards after a room');
  await press(page, 'pv-rift-offer .card');
  await see(page, 'pv-rift-fork');
  expect((await savedState(page)).build.boons.length === 1, 'the card was not taken');
  await check('two doors');
  await comeBack(page, check);
  await press(page, 'pv-rift-fork .card');
  await see(page, 'pv-rift-hud');
  expect((await savedState(page)).room === 1, 'the door does not lead on');

  await goOnWith(page, SHOP, 'pv-rift-shop');
  await check('shop');
  await goOnWith(page, REST, 'pv-rift-rest');
  await check('rest');
  await goOnWith(page, RIDDLE, 'pv-rift-riddle');
  await check('riddle');
  await press(page, 'pv-rift-riddle button.card');
  await see(page, 'pv-rift-riddle .truth');
  await check('riddle, answered');
  await press(page, 'pv-rift-line pv-rift-pause-button button');
  await press(page, `${PAUSE} [data-ask]`);
  await press(page, `${PAUSE} .btn:not(.btn-primary)`);
  await see(page, 'pv-rift-end');
  await check('result of a run given up');
  const isOnce = (meta) => meta?.runs === 1 && meta.wins === 0;
  await saved(page, META_KEY, isOnce, 'the run was not recorded once');
  await spend(page, check);

  // Another seed: a run counts only once.
  await jump(page, { phase: 'end', won: true, path: Array(LAST_ROOM + 1).fill(0) }, 'e2e-won');
  await see(page, 'pv-rift-end pv-payout-line');
  await check('result of a win');
  const [won, coins] = [await stored(page, META_KEY), await stored(page, COINS_KEY)];
  expect(won?.wins === 1, 'the win was not recorded');
  expect(coins?.total === FIRST_WIN, `the first win paid ${coins?.total} coins`);
  await press(page, 'pv-rift-end .cards-actions > .btn-ghost');
  await gone(page, 'pv-rift');
  await saved(page, RUN_KEY, (run) => run === null, 'a result that was read is still there');
  await page.goto(`${base}/#/rift`, { waitUntil: 'domcontentloaded' });
  await own(page, won.shards, won.camp, `${START} .heroes li:nth-child(18)`, {
    risk: 4,
    seen: FULL,
  });
  await checkFull(page, check);
  await visitBook(page, START, check, 'full', 55);
  await chooseRisk(page, check);
  await walkDaily(page, check);
  return { coins: coins.total, runs: won.runs };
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
    const seen = await walkRift(page, base, async () => void (screens += 1), true);
    expect(!faults.length, faults.join('\n'));
    console.log(`rift ok: ${screens} screens, ${seen.runs} runs, ${seen.coins} coins`);
  } finally {
    await browser.close();
  }
}
