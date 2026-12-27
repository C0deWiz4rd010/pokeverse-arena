/**
 * Goes through Rift Hunter: start page, help, options, the tutorial, a room, the pause, a reload between
 * two rooms, every kind of cards, a run that is given up and one that is won, with its coins, and the
 * camp with nothing, something and everything bought. e2e-flows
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
/** With the rooms that are needed below: shop or rest in the third, rest or riddle in the eighth. */
const SEED = 'e2e-b';
const [SHOP, REST, RIDDLE] = [
  { phase: 'shop', path: [0, 0, 0] },
  { phase: 'rest', path: [0, 0, 1] },
  { phase: 'riddle', path: [0, 0, 0, 0, 0, 0, 0, 1] },
];
const LAST_ROOM = 14;
const FIRST_WIN = 100;
const EVERYTHING = {
  hp: 3,
  rerolls: 3,
  sparks: 3,
  heroes: [473, 169, 105, 823, 150, 212, 248, 94, 149, 359, 376, 35],
  packs: [1, 2],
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
async function own(page, shards, camp, selector) {
  await page.evaluate(
    ([key, change]) => {
      // Before the first run nothing is saved; the page repairs what is missing.
      const save = JSON.parse(localStorage.getItem(key) ?? '{"v":1,"data":{"v":1}}');
      save.data = { ...save.data, ...change };
      localStorage.setItem(key, JSON.stringify(save));
    },
    [META_KEY, { shards, camp }],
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

/** With eighteen Pokémon no screen has room for all, and still the button to begin is in sight. */
async function checkFull(page, check) {
  await check('start with all Pokémon');
  const [top, bottom, height] = await page.evaluate((selector) => {
    const box = document.querySelector(selector).getBoundingClientRect();
    return [box.top, box.bottom, window.innerHeight].map(Math.round);
  }, MAIN);
  expect(top >= 0 && bottom <= height, `the run starts at ${top} to ${bottom} of ${height} px`);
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
  await own(page, won.shards, won.camp, `${START} .heroes li:nth-child(18)`);
  await checkFull(page, check);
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
