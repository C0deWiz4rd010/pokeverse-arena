/**
 * Plays a whole free run of the Hatchery with a gamepad only: X follows the tip, Start ends the week,
 * LB and RB turn the tabs, Y shows an animal, and D-pad, A and B do the rest. The gamepad is simulated, because a test
 * browser has none. After every push the focus has to be in the page, in sight and with a ring.
 *
 *   PW_CHANNEL=chrome node tools/hatchery-pad.mjs http://127.0.0.1:4200
 */
import { pathToFileURL } from 'node:url';
import { openBrowser } from './lib/browser.mjs';
import { SLOW, expect, playRun, settle, shortenRests } from './lib/hatchery.mjs';

/** Positions in the standard layout of a gamepad. */
const BUTTON = {
  a: 0,
  b: 1,
  x: 2,
  y: 3,
  lb: 4,
  rb: 5,
  start: 9,
  up: 12,
  down: 13,
  left: 14,
  right: 15,
};
/** More pushes than it takes to cross any screen here. */
const FAR = 45;

const plugIn = () => {
  const pad = { connected: true, axes: [0, 0, 0, 0], buttons: [] };
  for (let i = 0; i < 17; i++) pad.buttons.push({ pressed: false, value: 0 });
  window.testPad = pad;
  Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] });
};

/** Holds a button for so many frames; two are as short as a thumb can. */
async function push(page, name, frames = 2) {
  await page.evaluate(
    async ([i, count]) => {
      const frame = () => new Promise((done) => requestAnimationFrame(done));
      const button = window.testPad.buttons[i];
      button.pressed = true;
      for (let n = 0; n < count; n++) await frame();
      button.pressed = false;
      await frame();
      await frame();
    },
    [BUTTON[name], frames],
  );
}

async function expectRing(page, where) {
  const lost = await page.evaluate(() => {
    const el = document.activeElement;
    if (!el?.closest('pv-hatchery, [role="alertdialog"]')) return 'the focus left the page';
    const name = (el.getAttribute('aria-label') ?? el.textContent).trim().slice(0, 40);
    if (!el.matches(':focus-visible')) return `"${name}" has no ring`;
    const { left, top, width, height } = el.getBoundingClientRect();
    const [hit] = document
      .elementsFromPoint(left + width / 2, top + height / 2)
      .filter((one) => !one.closest('pv-toasts'));
    return el === hit || el.contains(hit) ? null : `"${name}" is covered`;
  });
  expect(!lost, `with a gamepad ${lost} ${where}`);
}

const has = (page, selector) =>
  page.evaluate((q) => !!document.activeElement?.matches(q), selector);

/** Pushes until the focus is on `selector`; every stop on the way has to be one that can be seen. */
async function steer(page, selector, way = 'down') {
  for (let i = 0; i < FAR; i++) {
    if (await has(page, selector)) return;
    await push(page, way);
    await expectRing(page, `on the way to ${selector}`);
  }
  expect(false, `${selector} is out of reach for the gamepad`);
}

/** Pushes a button once the page takes it; the focus is at `selector` then, for all to see. */
async function pushTo(page, name, selector) {
  await settle(page);
  await push(page, name);
  await page.locator(`${selector}:focus`).waitFor(SLOW);
  await expectRing(page, `after ${name}`);
}

/** Resolves to the state at the end. Throws when something cannot be done with the gamepad. */
export async function playHatcheryByPad(page, base) {
  await shortenRests(page);
  await page.addInitScript(plugIn);
  await page.goto(`${base}/#/hatchery`, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-new]').waitFor({ timeout: 60000 });
  await steer(page, '[data-new]');
  await pushTo(page, 'a', '#hatchery-pick');
  await settle(page);
  await push(page, 'x');
  await page.locator('.sure[data-sure="certain"]').waitFor(SLOW);
  await steer(page, '[data-go]', 'up');
  await pushTo(page, 'a', '#hatchery-week');

  // Held for long it still turns one tab only.
  await settle(page);
  await push(page, 'rb', 40);
  await page.locator('#tab-stable:focus').waitFor(SLOW);
  await pushTo(page, 'rb', '#tab-orders');
  await pushTo(page, 'lb', '#tab-stable');
  await steer(page, 'pv-hatchery-stable [data-animal]');
  await pushTo(page, 'y', '[data-menu="everstone"]');
  await pushTo(page, 'b', 'pv-hatchery-stable [data-animal]');
  await pushTo(page, 'a', '[data-menu="place-1"]');
  await pushTo(page, 'b', 'pv-hatchery-stable [data-animal]');
  await pushTo(page, 'b', '#tab-nest');

  let weeks = 0;
  const state = await playRun(page, {
    tip: async () => {
      await settle(page);
      await push(page, 'x');
    },
    end: async () => {
      await settle(page);
      if (weeks++) return push(page, 'start');
      // Once the long way: the button lies on the right of the tip.
      if (!(await has(page, '[data-week]'))) {
        await steer(page, '[data-tip]');
        await steer(page, '[data-week]', 'right');
      }
      await push(page, 'a');
    },
    yes: async () => {
      await steer(page, '[role="alertdialog"] .confirm', 'right');
      await push(page, 'a');
    },
    next: async () => {
      await expectRing(page, 'in the report');
      await push(page, 'a');
    },
  });
  await pushTo(page, 'b', '#hatchery-start');
  return state;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const browser = await openBrowser();
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const { points, delivered } = await playHatcheryByPad(
      await context.newPage(),
      process.argv[2] ?? process.env.SHOTS_BASE ?? 'http://127.0.0.1:4200',
    );
    console.log(`hatchery by gamepad ok: ${delivered.length} orders, ${points} points`);
  } finally {
    await browser.close();
  }
}
