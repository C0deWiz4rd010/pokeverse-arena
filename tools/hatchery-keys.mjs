/**
 * Plays a whole free run of the Hatchery with the keyboard only: from the start page to the result and
 * back, with the keys 1, 2, 3, T and N, and with Tab, Enter, the arrows and Escape for the rest, also
 * for the heir and the family tree. After every step the focus has to be on something in the page that
 * shows it.
 *
 *   PW_CHANNEL=chrome node tools/hatchery-keys.mjs http://127.0.0.1:4200
 */
import { pathToFileURL } from 'node:url';
import { openBrowser } from './lib/browser.mjs';
import { SLOW, expect, playRun, settle, shortenRests } from './lib/hatchery.mjs';

/** More presses than it takes to cross any screen here. */
const FAR = 60;

const has = (page, selector) =>
  page.evaluate((q) => !!document.activeElement?.matches(q), selector);

/** Step with Tab until the focus is on `selector`. */
async function tabTo(page, selector) {
  for (let i = 0; i < FAR; i++) {
    if (await has(page, selector)) {
      const isSeen = await page.evaluate(() => document.activeElement.matches(':focus-visible'));
      expect(isSeen, `the focus on ${selector} cannot be seen`);
      return;
    }
    await page.keyboard.press('Tab');
  }
  expect(false, `${selector} is out of reach for the keyboard`);
}

/** A press once the page takes it. */
async function type(page, key) {
  await settle(page);
  await page.keyboard.press(key);
}

/** The page has to put the focus on `selector` by itself. */
const focused = (page, selector) => page.locator(`${selector}:focus`).waitFor(SLOW);

/** Resolves to the state at the end. Throws when something cannot be done by keyboard. */
export async function playHatcheryByKeys(page, base) {
  await shortenRests(page);
  await page.goto(`${base}/#/hatchery`, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-new]').waitFor({ timeout: 60000 });
  await tabTo(page, '[data-new]');
  await type(page, 'Enter');
  await focused(page, '#hatchery-pick');
  await type(page, 't');
  await page.locator('.sure[data-sure="certain"]').waitFor(SLOW);
  await type(page, 'n');
  await focused(page, '#hatchery-week');

  // The tabs by number and by arrow, and one animal with its sheet.
  await type(page, '3');
  await focused(page, '#tab-orders');
  await type(page, 'ArrowLeft');
  await focused(page, '#tab-stable');
  await tabTo(page, 'pv-hatchery-stable [data-animal]');
  await type(page, 'Enter');
  await focused(page, '[data-menu="place-1"]');
  await settle(page);
  await tabTo(page, '[data-menu="details"]');
  await type(page, 'Enter');
  await focused(page, '[data-menu="everstone"]');
  // The keys of the page rest while a dialog is open.
  await type(page, '1');
  await type(page, 'Escape');
  await focused(page, 'pv-hatchery-stable [data-animal]');
  expect(
    await page.locator('#tab-stable[aria-selected="true"]').count(),
    'a key went through a dialog',
  );
  await type(page, '1');
  await focused(page, '#tab-nest');

  const state = await playRun(page, {
    tip: () => type(page, 't'),
    end: () => type(page, 'n'),
    yes: async () => {
      await tabTo(page, '[role="alertdialog"] .confirm');
      await page.keyboard.press('Enter');
    },
    next: () => page.keyboard.press('Enter'),
    heir: async () => {
      await tabTo(page, '[data-heir="0"]');
      await type(page, 'ArrowDown');
    },
  });
  if (state.heir !== null) {
    await tabTo(page, '.tree-link');
    await type(page, 'Enter');
    await focused(page, 'pv-hatchery-lineage h2');
    await type(page, 'Escape');
    await focused(page, 'pv-hatchery-end .tree-link');
  }
  await tabTo(page, 'pv-hatchery-end [data-pad-back]');
  await type(page, 'Enter');
  await focused(page, '#hatchery-start');
  return state;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const browser = await openBrowser();
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const { points, delivered } = await playHatcheryByKeys(
      await context.newPage(),
      process.argv[2] ?? process.env.SHOTS_BASE ?? 'http://127.0.0.1:4200',
    );
    console.log(`hatchery by keyboard ok: ${delivered.length} orders, ${points} points`);
  } finally {
    await browser.close();
  }
}
