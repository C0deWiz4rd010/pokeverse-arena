/**
 * Plays the tutorial of Rift Hunter: with the keyboard, with a gamepad and with two fingers, each time
 * once to its end and once only until it is skipped. No step may move on by itself, and nothing of it
 * may count as a run. The gamepad is simulated, because a test browser has none. The way it is played
 * waits for the steps on screen and never for a time, so a slow computer only takes longer.
 * e2e-flows runs it as a test, and rift-states.mjs uses its keyboard part.
 *
 *   PW_CHANNEL=chrome node tools/rift-tutorial.mjs http://127.0.0.1:4200
 */
import { pathToFileURL } from 'node:url';
import { openBrowser } from './lib/browser.mjs';
import {
  META_KEY,
  RUN_KEY,
  SLOW,
  byKeys,
  byPad,
  byTouch,
  expect,
  plugIn,
  stored,
} from './lib/rift.mjs';

const START = '.lesson .btn:not(.btn-ghost)';
/** More tries than this mean that a step cannot be done. */
const MOST_TRIES = 40;

/** Which step is due, 0 to 4; 5 = the cards are there. */
const stepOf = (page) =>
  page.evaluate(() => {
    if (document.querySelector('pv-rift-lesson-cards')) return 5;
    return [...document.querySelectorAll('pv-rift-coach .step')].findIndex((one) =>
      one.classList.contains('now'),
    );
  });

/** Repeats `go` until the step after `step` is due. */
async function until(page, step, go) {
  for (let i = 0; i < MOST_TRIES; i++) {
    if ((await stepOf(page)) > step) return;
    await go(i);
  }
  expect(false, `step ${step + 1} of the tutorial cannot be done`);
}

/** The longest a warned area takes from the first step out of it to its end, and a bit more. */
const AREA_MS = 1400;
/** The game does no more than four ticks in a frame, so on a slow computer its time runs slower. */
const FRAME_MS = 4000 / 60;

/** Waits until the game has gone on for so long. */
const played = (page, ms) =>
  page.evaluate(
    ([time, most]) =>
      new Promise((done) => {
        let last = performance.now();
        let left = time;
        const frame = (now) => {
          left -= Math.min(Math.max(now - last, 0), most);
          last = now;
          if (left > 0) requestAnimationFrame(frame);
          else done();
        };
        requestAnimationFrame(frame);
      }),
    [ms, FRAME_MS],
  );

/** Walks for a moment, with something to do on the way. */
async function stroll(page, hand, way, onTheWay = async () => {}) {
  await hand.walk(way);
  await page.waitForTimeout(150);
  await onTheWay();
  await hand.stand(way);
}

/** From the first step to the word at the end. `look(label)` is awaited on every kind of screen. */
export async function followLesson(page, hand, look = async () => {}) {
  await page.locator('pv-rift-coach').waitFor(SLOW);
  expect((await stepOf(page)) === 0, 'the tutorial does not begin with its first step');
  await look('tutorial, walking');
  await until(page, 0, () => stroll(page, hand, 'right'));
  await look('tutorial, a foe');
  // It stands on the other side, so back you go. On a slow computer every stroll is longer and may
  // end behind it, so walk to and fro, and attack while you stand too: only a hit from close counts.
  await until(page, 1, async (i) => {
    await stroll(page, hand, i % 16 < 8 ? 'left' : 'right', () => hand.button(1));
    if (i % 2) await played(page, 400);
    if (i % 2) await hand.button(1);
  });
  await look('tutorial, a marked area');
  await until(page, 2, async (i) => {
    await stroll(page, hand, i % 2 ? 'down' : 'up', () => hand.button(0));
    // Whoever comes back before it lands is hit, and a roll needs its break.
    await played(page, AREA_MS);
  });
  await look('tutorial, the other attacks');
  await until(page, 3, (i) => hand.button(2 + (i % 3)));
  await page.locator('pv-rift-lesson-cards').waitFor(SLOW);
  await look('tutorial, a card');
  await hand.choose('pv-rift-lesson-cards .card');
  await page.locator('pv-rift-lesson-done').waitFor(SLOW);
  await look('tutorial, the end');
  await hand.choose('pv-rift-lesson-done .btn-primary');
  await page.locator('pv-rift-start').waitFor(SLOW);
}

/** Nobody is asked again, and there is no trace of a run. */
export async function expectTaught(page) {
  expect(!(await page.locator('pv-rift-start .lesson').count()), 'the tutorial is offered again');
  expect((await stored(page, RUN_KEY)) === null, 'the tutorial wrote a run');
  expect(!(await stored(page, META_KEY))?.runs, 'the tutorial counted as a run');
}

const HANDS = { keys: byKeys, pad: byPad, touch: byTouch };

/** The whole tutorial, then once more from the help, and skipped in the pause menu. */
export async function playRiftTutorial(page, base, way) {
  if (way === 'pad') await plugIn(page);
  await page.goto(`${base}/#/rift`, { waitUntil: 'domcontentloaded' });
  await page.locator('pv-rift-start').waitFor({ timeout: 60000 });
  const hand = await HANDS[way](page);
  await hand.choose(`pv-rift-start ${START}`);
  await followLesson(page, hand);
  await expectTaught(page);

  await hand.choose('pv-rift-start pv-rift-options-button:nth-of-type(2) button');
  await hand.choose('pv-rift-help .tutorial .btn');
  await page.locator('pv-rift-coach').waitFor(SLOW);
  await hand.menu();
  await hand.choose('pv-rift-pause .actions > button.btn-ghost');
  await page.locator('pv-rift-start').waitFor(SLOW);
  await expectTaught(page);
}

/** Opens its own contexts, three beside each other. `openPage(context)` listens for errors. */
export async function playRiftTutorials(browser, base, openPage = (context) => context.newPage()) {
  const own = async (way, viewport) => {
    const isTouch = way === 'touch';
    const context = await browser.newContext({
      ...{ locale: 'en-US', viewport, hasTouch: isTouch, isMobile: isTouch },
    });
    try {
      await playRiftTutorial(await openPage(context), base, way);
    } catch (error) {
      throw new Error(`${way}: ${error.message}`, { cause: error });
    } finally {
      await context.close();
    }
  };
  await Promise.all([
    own('keys', { width: 1280, height: 800 }),
    own('pad', { width: 1280, height: 800 }),
    own('touch', { width: 375, height: 812 }),
  ]);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const base = process.argv[2] ?? process.env.SHOTS_BASE ?? 'http://127.0.0.1:4200';
  const browser = await openBrowser();
  try {
    const faults = [];
    const started = Date.now();
    await playRiftTutorials(browser, base, async (context) => {
      const page = await context.newPage();
      page.on('pageerror', (error) => faults.push(error.message));
      return page;
    });
    expect(!faults.length, faults.join('\n'));
    const seconds = Math.round((Date.now() - started) / 1000);
    console.log(`rift tutorial ok with keyboard, gamepad and fingers, ${seconds} s`);
  } finally {
    await browser.close();
  }
}
