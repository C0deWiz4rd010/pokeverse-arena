/**
 * Does Rift Hunter fit on small screens? Goes through every kind of screen of rift-states.mjs, on a
 * phone upright and on its side, and looks in both languages: no sideways scrolling, no target below
 * 44 px, no words cut off, and in a room nothing lies over the words of the tutorial, the HP, the
 * buttons or your Pokémon. The tutorial, the camp, the collector's book and the Daily Run are measured
 * once more with the large text that a browser can be set to: the words of the first stand in the middle
 * of the game, the others have the most. Unit tests have no layout, so this measures them in the page.
 *
 *   PW_CHANNEL=chrome node tools/rift-fit.mjs http://127.0.0.1:4200 [folder for pictures]
 */
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { openBrowser } from './lib/browser.mjs';
import { SLOW, byTouch, drawn, press } from './lib/rift.mjs';
import { walkBook, walkCamp, walkDaily, walkRift } from './rift-states.mjs';
import { followLesson } from './rift-tutorial.mjs';

/** The same letters on every computer, see hatchery-fit.mjs. */
const FONT = "body { font-family: Arial, 'Liberation Sans', sans-serif !important; }";
export const FIT_SIZES = [
  [320, 568],
  [568, 320],
  [375, 812],
  [1280, 800],
];

/** Text sizes for {@link walkLarge}, in percent. */
const LARGE_TEXT = [150, 200];

/** Everything on screen that does not fit, in words. */
function measure() {
  const faults = [];
  const page = document.querySelector('pv-rift');
  const isSeen = (el) =>
    el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
    el.getBoundingClientRect().width > 1;
  const nameOf = (el) =>
    (el.getAttribute('aria-label') ?? el.textContent).trim().replace(/\s+/g, ' ').slice(0, 40);
  if (document.documentElement.scrollWidth > window.innerWidth)
    faults.push('the page scrolls sideways');
  for (const el of page.querySelectorAll('*')) {
    if (!(el instanceof window.HTMLElement) || !isSeen(el)) continue;
    const { overflowX } = window.getComputedStyle(el);
    if (el.scrollWidth <= el.clientWidth + 1 || overflowX === 'visible') continue;
    if (el.classList.contains('sr-only') || !el.textContent.trim()) continue;
    faults.push(`"${nameOf(el)}" is cut off or scrolls sideways (${el.tagName.toLowerCase()})`);
  }
  for (const el of page.querySelectorAll('button, a[href], summary, input, select')) {
    if (!isSeen(el)) continue;
    // A box to tick is as big as its label.
    const { width, height, left, right } = (el.closest('label') ?? el).getBoundingClientRect();
    if (width < 43.5 || height < 43.5)
      faults.push(`"${nameOf(el)}" is only ${Math.round(width)} x ${Math.round(height)}`);
    if (left < -0.5 || right > window.innerWidth + 0.5) faults.push(`"${nameOf(el)}" lies outside`);
  }
  // What stays at the lower edge has all its buttons in sight, and leaves room for the page above it.
  for (const bar of page.querySelectorAll('[role="dialog"] > .bar, .cards-actions.main')) {
    // The one of the start page may lie behind a dialog, scrolled out at the top.
    if (!isSeen(bar) || (bar.matches('.main') && page.querySelector('[role="dialog"]'))) continue;
    const { top, bottom, height } = bar.getBoundingClientRect();
    if (top < -0.5 || bottom > window.innerHeight + 0.5)
      faults.push(`the bar lies outside, at ${Math.round(top)} to ${Math.round(bottom)} px`);
    if (height > window.innerHeight * 0.65)
      faults.push(`the bar takes ${Math.round(height)} of ${window.innerHeight} px`);
  }
  const boxes = ['pv-rift-coach', '.cluster .round', 'pv-rift-pause-button button', 'pv-rift-hp']
    .flatMap((selector) => [...page.querySelectorAll(selector)].map((el) => [selector, el]))
    .filter(([, el]) => isSeen(el) && !el.closest('pv-rift-layer, [role="dialog"]'));
  for (const [i, [a, one]] of boxes.entries()) {
    const p = one.getBoundingClientRect();
    if (p.top < -0.5 || p.bottom > window.innerHeight + 0.5) faults.push(`${a} lies outside`);
    if (p.right - p.left < 44) faults.push(`${a} is only ${Math.round(p.right - p.left)} px wide`);
    // Where you always stand, see rift-camera.ts, and as much of you as has to be seen.
    const you = window.innerHeight * (window.innerHeight > window.innerWidth ? 0.4 : 0.5);
    const isInTheWay = p.top < you + 20 && p.bottom > you - 20;
    if (a === 'pv-rift-coach' && isInTheWay) faults.push(`${a} covers your Pokémon`);
    for (const [b, other] of boxes.slice(i + 1)) {
      const q = other.getBoundingClientRect();
      const [x, y] = [
        Math.min(p.right, q.right) - Math.max(p.left, q.left),
        Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top),
      ];
      if (a !== b && x > 1 && y > 1) faults.push(`${a} and ${b} lie over each other`);
    }
  }
  return [...new Set(faults)];
}

/** Only the tutorial, played with fingers, the camp, the book and the Daily Run. */
async function walkLarge(page, base, look) {
  await page.goto(`${base}/#/rift`, { waitUntil: 'domcontentloaded' });
  await page.locator('pv-rift-start').waitFor({ timeout: 60000 });
  await press(page, 'pv-rift-start .lesson .btn:not(.btn-ghost)');
  await page.locator('pv-rift-coach').waitFor(SLOW);
  const check = async (label) => {
    await drawn(page);
    await look(label);
  };
  await followLesson(page, await byTouch(page), check);
  await page.locator('pv-rift-start').waitFor(SLOW);
  await walkCamp(page, check);
  await page.keyboard.press('Escape');
  await page.locator('pv-rift-camp').waitFor({ ...SLOW, state: 'detached' });
  await walkBook(page, check);
  await walkDaily(page, check);
  // The start page with an open run, whose button to go on stays in sight.
  await press(page, 'pv-rift-start .cards-actions .btn-primary');
  await page.locator('pv-rift-hud').waitFor(SLOW);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('pv-rift-start .where').waitFor(SLOW);
  await check('start with an open run');
}

/** Resolves to the number of screens and what does not fit on them. */
export async function fitRift(
  browser,
  base,
  { sizes = FIT_SIZES, langs = ['en', 'de'], large = LARGE_TEXT, shots } = {},
) {
  const faults = [];
  let screens = 0;
  const visit = async ([width, height], lang, text) => {
    const isLarge = text !== 100;
    const context = await browser.newContext({
      ...{ viewport: { width, height }, locale: lang, reducedMotion: 'reduce' },
      ...{ hasTouch: isLarge, isMobile: isLarge },
    });
    await context.addInitScript((l) => localStorage.setItem('pv:locale', l), lang);
    const page = await context.newPage();
    // The setting of the browser and no style, because only that counts for the em of a media query.
    const client = await context.newCDPSession(page);
    const standard = (16 * text) / 100;
    await client.send('Page.setFontSizes', { fontSizes: { standard, fixed: standard } });
    const where = `${width}x${height} ${lang}${isLarge ? ` ${text}%` : ''}`;
    page.on('pageerror', (error) => faults.push(`${where}: ${error.message}`));
    await (isLarge ? walkLarge : walkRift)(page, base, async (label) => {
      screens += 1;
      const style = await page.addStyleTag({ content: FONT });
      for (const fault of await page.evaluate(measure)) faults.push(`${where}, ${label}: ${fault}`);
      await style.evaluate((el) => el.remove());
      if (shots) {
        const name = `${where}-${label}`.replace(/[^a-z0-9]+/g, '-');
        await page.screenshot({ path: join(shots, `${name}.png`) });
      }
    }).catch((error) => faults.push(`${where}: ${error.message.split('\n')[0]}`));
    await context.close();
  };
  for (const size of sizes) {
    for (const lang of langs) {
      for (const text of [100, ...large]) await visit(size, lang, text);
    }
  }
  return { screens, faults };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const base = process.argv[2] ?? process.env.SHOTS_BASE ?? 'http://127.0.0.1:4200';
  const shots = process.argv[3];
  if (shots) await mkdir(shots, { recursive: true });
  const browser = await openBrowser();
  try {
    const { screens, faults } = await fitRift(browser, base, { shots });
    if (faults.length) {
      console.log(faults.join('\n'));
      process.exitCode = 1;
    } else console.log(`rift fits: ${screens} screens`);
  } finally {
    await browser.close();
  }
}
