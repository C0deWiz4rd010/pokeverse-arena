/**
 * Accessibility gate: runs axe-core on every main route in English AND German (plus the open
 * command palette) and fails on any `serious` or `critical` violation. `moderate`/`minor`
 * findings are listed but do not fail the run.
 *
 *   npm run build && node tools/serve-dist.mjs 4300          # or `npm start` for :4200
 *   SHOTS_BASE=http://localhost:4300 PW_CHANNEL=chrome npm run e2e:axe
 *   npm run e2e:axe -- "#/battle,#/profile"                    # a subset
 *
 * Env: SHOTS_BASE (default http://localhost:4200), AXE_LOCALES (default "en,de"),
 *      PW_CHANNEL (e.g. "chrome" for the installed browser).
 * The Adventure (#/adventure, the RPG), the Safari, Dex Poker, the Hatchery and Rift Hunter are checked
 * screen by screen, see adventure-states.mjs, safari-states.mjs, poker-states.mjs, hatchery-states.mjs
 * and rift-states.mjs.
 */
import { openBrowser } from './lib/browser.mjs';
import { AxeBuilder } from '@axe-core/playwright';
import { walkAdventure } from './adventure-states.mjs';
import { walkHatchery } from './hatchery-states.mjs';
import { walkPoker } from './poker-states.mjs';
import { walkRift } from './rift-states.mjs';
import { walkSafari } from './safari-states.mjs';

const BASE = (process.env.SHOTS_BASE ?? 'http://localhost:4200').replace(/\/+$/, '');
const LOCALES = (process.env.AXE_LOCALES ?? 'en,de').split(',').map((l) => l.trim());
const ALL = [
  '#/',
  '#/pokedex',
  '#/pokemon/25',
  '#/type-lab',
  '#/type-lab?tab=train',
  '#/team-builder',
  '#/forms',
  '#/damage-calc',
  '#/team',
  // a shared link with three Pokémon (the format is frozen, see team-code.spec.ts)
  '#/team/AWAyyUBKCqgkpTcGFya3kg4pqhgiyDLWGKKiFkroCAIH4AAA3kY',
  '#/duel',
  '#/battle',
  '#/arena',
  '#/tournaments',
  '#/spire',
  '#/odyssey',
  '#/world',
  '#/fusion',
  '#/contest',
  '#/showdown',
  '#/profile',
  '#/settings',
  '#/diary',
  '#/shop',
  '#/adventure',
  '#/play',
  '#/daybook',
  '#/safari',
  '#/poker',
  '#/hatchery',
  '#/rift',
];
const routes = process.argv[2] ? process.argv[2].split(',') : ALL;
/** Routes with screens that a route load never shows. */
const WALKS = {
  '#/adventure': walkAdventure,
  '#/safari': walkSafari,
  '#/poker': walkPoker,
  '#/hatchery': walkHatchery,
  '#/rift': walkRift,
};

/**
 * Elements axe must not scan. Only decorative third-party/canvas output belongs here — never
 * app markup, or real issues get hidden. Each entry needs a reason.
 */
const EXCLUDE = [
  // Pixi/Three render targets: pixel output, not DOM content (the hero canvas is aria-hidden).
  'canvas',
];

const FAILING = new Set(['serious', 'critical']);

/** The static server is started in the background by CI; give it a moment to come up. */
async function waitForServer() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`${BASE}/`);
      if (res.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  console.error(`✘ no server answering at ${BASE}`);
  process.exit(1);
}

/** Route rendered: a routed component sits in <main>, the footer lost its "pending" state. */
async function settle(page) {
  await page
    .waitForSelector('#main-content > :not(router-outlet)', { timeout: 20000 })
    .catch(() => warnings.push(`${page.url()}: routed component did not appear`));
  await page.waitForSelector('.footer:not(.pending)', { timeout: 5000 }).catch(() => {});
  await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(600);
}

const results = []; // { route, locale, violations }
const warnings = []; // reported, but do not fail (e.g. PokéAPI slow to answer)
const errors = []; // fail the run: a page that could not be checked is not a passing page

async function scan(page, route, locale) {
  const builder = new AxeBuilder({ page });
  for (const sel of EXCLUDE) builder.exclude(sel);
  try {
    const { violations } = await builder.analyze();
    results.push({ route, locale, violations });
  } catch (e) {
    errors.push(`${route} [${locale}]: axe failed: ${e.message.split('\n')[0]}`);
  }
}

await waitForServer();
const browser = await openBrowser();

async function newContext(locale) {
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    locale: locale === 'de' ? 'de-DE' : 'en-US',
    // No half-faded elements mid-animation: contrast is measured on the settled UI.
    reducedMotion: 'reduce',
  });
  // I18nService reads the plain string stored under 'pv:locale' (safeGet/safeSet).
  await ctx.addInitScript((l) => localStorage.setItem('pv:locale', l), locale);
  return ctx;
}

for (const locale of LOCALES) {
  const ctx = await newContext(locale);
  const page = await ctx.newPage();

  for (const route of routes) {
    const walk = WALKS[route];
    if (walk) {
      // Its own context: the walk starts a new game.
      const own = await newContext(locale);
      await walk(await own.newPage(), BASE, (screen) =>
        scan(own.pages()[0], `${route} (${screen})`, locale),
      ).catch((e) => errors.push(`${route} [${locale}]: ${e.message.split('\n')[0]}`));
      await own.close();
      continue;
    }
    await page
      .goto(`${BASE}/${route}`, { waitUntil: 'domcontentloaded', timeout: 30000 })
      .catch((e) => warnings.push(`${route} [${locale}]: ${e.message.split('\n')[0]}`));
    await settle(page);
    const lang = await page.evaluate(() => document.documentElement.lang);
    if (lang !== locale)
      results.push({
        route,
        locale,
        violations: [
          {
            id: 'pv-html-lang-mismatch',
            impact: 'serious',
            help: `<html lang> is "${lang}" while the UI locale is "${locale}"`,
            nodes: [{ target: ['html'] }],
          },
        ],
      });
    await scan(page, route, locale);
  }

  // The command palette is a modal overlay that a route scan never sees open.
  await page.goto(`${BASE}/#/`, { waitUntil: 'domcontentloaded' }).catch(() => {});
  await settle(page);
  await page
    .waitForSelector('pv-command-palette', { state: 'attached', timeout: 10000 })
    .catch(() => {});
  await page.keyboard.press('Control+k');
  const dialog = await page.waitForSelector('[role="dialog"]', { timeout: 5000 }).catch(() => null);
  if (dialog) {
    await page.keyboard.type('pika');
    await page.waitForTimeout(400);
    await scan(page, '#/ (command palette open)', locale);
    await page.keyboard.press('Escape');
  } else errors.push(`command palette [${locale}]: did not open`);

  await ctx.close();
}
await browser.close();

/* ---- report ------------------------------------------------------------------------ */
const shorten = (s, n = 110) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
let failing = 0;
let advisory = 0;
const byRule = new Map(); // rule id → { impact, help, where: Set }

for (const { route, locale, violations } of results) {
  for (const v of violations) {
    const fail = FAILING.has(v.impact ?? '');
    if (fail) failing++;
    else advisory++;
    const entry = byRule.get(v.id) ?? { impact: v.impact, help: v.help, where: new Set(), fail };
    entry.where.add(`${route} [${locale}]`);
    byRule.set(v.id, entry);
    console.log(
      `\n${fail ? '✘' : '·'} ${route} [${locale}]  ${v.id} (${v.impact ?? 'n/a'}) — ${v.help}`,
    );
    for (const n of v.nodes.slice(0, 6)) console.log(`    ${shorten(n.target.join(' >>> '))}`);
    if (v.nodes.length > 6) console.log(`    … and ${v.nodes.length - 6} more element(s)`);
    if (v.helpUrl) console.log(`    ${v.helpUrl}`);
  }
}

console.log('\n===== AXE (a11y) =====');
console.log(
  `${routes.length} route(s) + command palette × ${LOCALES.join('/')} — ${results.length} scan(s)`,
);
for (const [id, e] of [...byRule].sort((a, b) => Number(b[1].fail) - Number(a[1].fail))) {
  console.log(`${e.fail ? '✘' : '·'} ${id} (${e.impact}) on ${e.where.size} page(s): ${e.help}`);
}
for (const w of warnings) console.log(`⚠ ${w}`);
for (const e of errors) console.log(`✘ ${e}`);
if (failing || errors.length) {
  console.log(
    `\n${failing} serious/critical violation(s), ${errors.length} error(s), ${advisory} advisory`,
  );
  process.exit(1);
}
console.log(`\nno serious/critical violations (${advisory} moderate/minor advisory) 🎉`);
