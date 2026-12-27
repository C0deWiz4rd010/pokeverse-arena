/** What the browser checks of Rift Hunter share: its saves, waiting for the page, and three ways to play. */
export const RUN_KEY = 'pv:modes:rift:run';
export const DAYRUN_KEY = 'pv:modes:rift:dayrun';
export const DAILY_KEY = 'pv:modes:rift:daily';
export const META_KEY = 'pv:modes:rift:meta';
export const COINS_KEY = 'pv:modes:coins';
/** Without a graphics card a room needs its time, above all next to other browsers. */
export const SLOW = { timeout: 45000 };

export function expect(ok, what) {
  if (!ok) throw new Error(`rift: ${what}`);
}

export const stored = (page, key) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null')?.data ?? null, key);
export const savedState = async (page) => (await stored(page, RUN_KEY))?.state;

/** Presses a button once the page takes it: cards rest for half a second, so that no old press counts. */
export async function press(page, selector) {
  const button = page.locator(`${selector}:not([aria-disabled="true"])`).first();
  await button.click(SLOW);
}

/** Two frames later the page has drawn what was pressed. */
export const drawn = (page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );

/* ------------------------------------------------------------ ways to play */

/** Where the keys and the sticks go. */
const WAYS = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };

/** Holds a key long enough for a tick of the game to see it. */
const HOLD = 60;

export function byKeys(page) {
  const WALK = { left: 'a', right: 'd', up: 'w', down: 's' };
  const BUTTONS = [' ', 'j', 'k', 'l', 'i'];
  return {
    walk: (way) => page.keyboard.down(WALK[way]),
    stand: (way) => page.keyboard.up(WALK[way]),
    button: (n) => page.keyboard.press(BUTTONS[n], { delay: HOLD }),
    /** Presses the button on a page that `selector` finds, with Tab and Enter. */
    choose: async (selector) => {
      const has = () => page.evaluate((q) => !!document.activeElement?.matches(q), selector);
      await page.locator(`${selector}:not([aria-disabled="true"])`).first().waitFor(SLOW);
      for (let i = 0; i < 45 && !(await has()); i++) await page.keyboard.press('Tab');
      expect(await has(), `${selector} is out of reach for the keyboard`);
      await expectRing(page, `on ${selector}`);
      await page.keyboard.press('Enter');
    },
    menu: () => page.keyboard.press('Escape'),
  };
}

/** Positions in the standard layout of a gamepad: dodge, the four attacks, and the rest. */
const PAD = { buttons: [1, 0, 2, 3, 5], a: 0, start: 9, up: 12, down: 13 };

/** Before the page is opened: a test browser has no gamepad. */
export const plugIn = (page) =>
  page.addInitScript(() => {
    const pad = { connected: true, axes: [0, 0, 0, 0], buttons: [] };
    for (let i = 0; i < 17; i++) pad.buttons.push({ pressed: false, value: 0 });
    window.testPad = pad;
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] });
  });

export function byPad(page) {
  const push = (i) =>
    page.evaluate(async (at) => {
      const frame = () => new Promise((done) => requestAnimationFrame(done));
      const button = window.testPad.buttons[at];
      button.pressed = true;
      await frame();
      await frame();
      button.pressed = false;
      await frame();
      await frame();
    }, i);
  const lean = ([x, y]) =>
    page.evaluate(
      (axes) => {
        window.testPad.axes = axes;
      },
      [x, y, 0, 0],
    );
  return {
    walk: (way) => lean(WAYS[way]),
    stand: () => lean([0, 0]),
    button: (n) => push(PAD.buttons[n]),
    choose: async (selector) => {
      const has = () => page.evaluate((q) => !!document.activeElement?.matches(q), selector);
      await page.locator(`${selector}:not([aria-disabled="true"])`).first().waitFor(SLOW);
      // Down to the end and up again: the focus does not go around.
      for (let i = 0; i < 60 && !(await has()); i++) await push(i < 30 ? PAD.down : PAD.up);
      expect(await has(), `${selector} is out of reach for the gamepad`);
      await expectRing(page, `on ${selector}`);
      await push(PAD.a);
    },
    menu: () => push(PAD.start),
  };
}

/** Two real fingers. Needs a context with `hasTouch`. */
export async function byTouch(page) {
  const client = await page.context().newCDPSession(page);
  const { width, height } = page.viewportSize();
  const thumb = { x: width * 0.2, y: height * 0.75, id: 1 };
  /** The thumb on the stick, wherever it is now; null = lifted. */
  let stick = null;
  const send = (type, touchPoints) =>
    client.send('Input.dispatchTouchEvent', { type, touchPoints: touchPoints.filter(Boolean) });
  return {
    walk: async (way) => {
      const [x, y] = WAYS[way];
      await send('touchStart', [thumb]);
      stick = { ...thumb, x: thumb.x + x * 45, y: thumb.y + y * 45 };
      await send('touchMove', [stick]);
    },
    stand: async () => {
      stick = null;
      await send('touchEnd', []);
    },
    button: async (n) => {
      const box = await page.locator(`pv-rift-controls .round.b${n}`).boundingBox();
      const finger = { x: box.x + box.width / 2, y: box.y + box.height / 2, id: 2 };
      await send('touchStart', [stick, finger]);
      await page.waitForTimeout(HOLD);
      await send(stick ? 'touchMove' : 'touchEnd', [stick]);
    },
    choose: (selector) => page.locator(`${selector}:not([aria-disabled="true"])`).first().tap(SLOW),
    menu: () => page.locator('pv-rift-pause-button button').tap(SLOW),
  };
}

/** The focus has to be in sight, on top and with a ring. */
async function expectRing(page, where) {
  const lost = await page.evaluate(() => {
    const el = document.activeElement;
    if (!el?.closest('pv-rift')) return 'the focus left the page';
    const name = (el.getAttribute('aria-label') ?? el.textContent).trim().slice(0, 40);
    if (!el.matches(':focus-visible')) return `"${name}" has no ring`;
    const { left, top, width, height } = el.getBoundingClientRect();
    const [hit] = document
      .elementsFromPoint(left + width / 2, top + height / 2)
      .filter((one) => !one.closest('pv-toasts'));
    return el === hit || el.contains(hit) ? null : `"${name}" is covered`;
  });
  expect(!lost, `${lost} ${where}`);
}
