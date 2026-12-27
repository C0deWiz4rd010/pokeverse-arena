/**
 * Finds UI text that is still English after switching to German: loads every route with the
 * locale forced to "de" and reports visible text (and title/aria-label/placeholder/alt
 * attributes) that is still English.
 *
 *   - "missing translation": the exact English text has a German dictionary entry, so a `| t`
 *     (or `i18n.t()`) is missing somewhere. These FAIL the run (exit code 1).
 *   - "suspicious": lines containing common English function words. A heuristic with false
 *     positives (names, data), so it is reported but never fails the run.
 *   - <html lang> must be "de".
 *
 *   npm start                                           # dev server on :4200
 *   PW_CHANNEL=chrome node tools/i18n-scan.mjs [#/route,#/other]
 *   SHOTS_BASE=http://localhost:4300 npm run i18n:scan  # against `node tools/serve-dist.mjs`
 *
 * Env: SHOTS_BASE (default http://localhost:4200), PW_CHANNEL, I18N_SCAN_VERBOSE=1 lists all
 * suspicious lines instead of the first 15 per route. The Adventure (#/adventure, the RPG), the
 * Safari, Dex Poker, the Hatchery and Rift Hunter are checked screen by screen, see
 * adventure-states.mjs, safari-states.mjs, poker-states.mjs, hatchery-states.mjs and rift-states.mjs.
 */
import { openBrowser } from './lib/browser.mjs';
import { knownEnglish } from './i18n-dict.mjs';
import { walkAdventure } from './adventure-states.mjs';
import { walkHatchery } from './hatchery-states.mjs';
import { walkPoker } from './poker-states.mjs';
import { walkRift } from './rift-states.mjs';
import { walkSafari } from './safari-states.mjs';

const BASE = (process.env.SHOTS_BASE ?? 'http://localhost:4200').replace(/\/+$/, '');
const VERBOSE = process.env.I18N_SCAN_VERBOSE === '1';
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

const ENGLISH =
  /\b(the|and|your|you|you're|with|from|this|that|for|of|to|is|are|will|have|has|into|once|every|each|more|than|not|only|first|then|their|when|before|after|can|per|any|all|its|it's|one|new|best|win|lose)\b/i;
// proper names / product words that legitimately stay as they are
const IGNORE =
  /PokéVerse|PokéAPI|Pokédex|Pokémon|Angular|PixiJS|Three\.js|GitHub|Nuzlocke|Showdown|Arena|Dex|JSON|Seed/;

/** The static server is started in the background by CI; give it a moment to come up. */
async function waitForServer() {
  for (let i = 0; i < 40; i++) {
    try {
      if ((await fetch(`${BASE}/`)).ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  console.error(`✘ no server answering at ${BASE}`);
  process.exit(1);
}

await waitForServer();
const browser = await openBrowser();
async function newPage() {
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    locale: 'de-DE',
    reducedMotion: 'reduce',
  });
  // I18nService reads the plain string stored under 'pv:locale' (safeGet/safeSet).
  await ctx.addInitScript(() => localStorage.setItem('pv:locale', 'de'));
  return ctx.newPage();
}
const page = await newPage();

let missing = 0;
let suspicious = 0;
const failures = [];
for (const r of routes) {
  const walk = WALKS[r];
  if (walk) {
    // Its own context: the walk starts a new game.
    const own = await newPage();
    await walk(own, BASE, (screen) => report(own, `${r} (${screen})`)).catch((e) =>
      failures.push(`${r}: ${e.message.split('\n')[0]}`),
    );
    await own.context().close();
    continue;
  }
  await page
    .goto(`${BASE}/${r}`, { waitUntil: 'domcontentloaded', timeout: 30000 })
    .catch(() => {});
  // Route rendered: a routed component sits in <main>, then data from PokéAPI has settled.
  await page
    .waitForSelector('#main-content > :not(router-outlet)', { timeout: 20000 })
    .catch(() => console.log(`⚠ ${r}: routed component did not appear`));
  await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(800);
  await report(page, r);
}

async function report(page, r) {
  const { lines, lang } = await page.evaluate(() => {
    const out = new Set();
    // Text marked with another language on purpose (e.g. the "English" endonym in the
    // language picker carries lang="en") is not a missing translation.
    const foreign = (el) => !/^de\b/i.test(el.closest('[lang]')?.getAttribute('lang') ?? 'de');
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const n = walker.currentNode;
      const el = n.parentElement;
      if (!el || ['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(el.tagName) || foreign(el)) continue;
      const t = n.textContent.replace(/\s+/g, ' ').trim();
      if (t.length > 3) out.add(t);
    }
    for (const el of document.querySelectorAll('[title],[aria-label],[placeholder],[alt]')) {
      if (foreign(el)) continue;
      for (const a of ['title', 'aria-label', 'placeholder', 'alt']) {
        const v = el.getAttribute(a);
        if (v && v.length > 3) out.add(`[${a}] ${v}`);
      }
    }
    return { lines: [...out], lang: document.documentElement.lang };
  });
  const known = lines.filter((l) => knownEnglish(l));
  const heuristic = lines.filter((l) => !knownEnglish(l) && ENGLISH.test(l) && !IGNORE.test(l));
  missing += known.length;
  suspicious += heuristic.length;
  if (known.length) failures.push(`${r}: ${known.length} missing translation(s)`);
  if (lang !== 'de') failures.push(`${r}: <html lang="${lang}">, expected "de"`);

  console.log(`\n== ${r}  (${known.length} missing, ${heuristic.length} suspicious)`);
  for (const h of known) console.log('  ✘ ' + h.slice(0, 140));
  const shown = VERBOSE ? heuristic : heuristic.slice(0, 15);
  for (const h of shown) console.log('  · ' + h.slice(0, 140));
  if (shown.length < heuristic.length)
    console.log(`  … ${heuristic.length - shown.length} more (I18N_SCAN_VERBOSE=1 lists all)`);
}
await browser.close();

console.log('\n===== I18N SCAN (de) =====');
console.log(
  `${routes.length} route(s): ${missing} missing translation(s), ${suspicious} suspicious line(s) (advisory)`,
);
for (const f of failures) console.log(`✘ ${f}`);
if (failures.length) process.exit(1);
console.log('no English text with a German entry is visible 🎉');
