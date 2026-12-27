/**
 * Plays whole runs of the Hatchery without a browser and says whether a promise can break and whether
 * the numbers still make a good game: it checks the bands of docs/hatchery-contract.md, section 10,
 * and shows where a run is dull. The players are in src/testing/hatchery-bot.ts.
 *
 *   node tools/hatchery-sim.mjs --runs 2000 --seed report
 *
 *   --table NAME   bands     every row of section 10
 *                  weeks     week by week: empty client slots, idle weeks, free nests, conflicts
 *   --runs N       runs per player and length (300)
 *   --seed TEXT    beginning of every seed (sim)
 *   --weeks LIST   12, 6 or both (12,6)
 *   --only LIST    only these players, like note,expert+why (names as in the first column)
 *   --threads N    worker threads, 1 to 12 (3)
 *   --json         one line of JSON per row instead of a table
 *
 * Numbers after +- are standard errors. Tune with one --seed and report the numbers of another one.
 * If a band breaks, change first the stars, then the prices, then how long clients wait, and never
 * the rules of 2.2, 2.3 and 2.8. The bands are made for 1000 runs or more.
 *
 * The rules are bundled in memory with esbuild, which Angular brings along: plain Node cannot load
 * them, because game code imports without file extensions. The same options always give the same
 * numbers, however many threads there are.
 */
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const MAX_THREADS = 12;
/** Runs per piece of work. */
const BATCH = 25;
/** The heir of these rows is made by a run before, with other luck. */
const PARENT_SEED = ':before';
const MOST_SEARCHES = 2100;
const MOST_FACTS = 128;
const ROOM = 20;

/** Every row: who plays, and how. `look` counts what a week was like. */
const ROWS = {
  tip: ['tip', { look: true }],
  note: ['note', { look: true, prove: true }],
  'note, bad luck': ['note', { worst: true }],
  'note+why': ['note', { visitors: 'why', look: true }],
  'note+blind': ['note', { visitors: 'blind', look: true }],
  expert: ['expert', { look: true, prove: true }],
  'expert, bad luck': ['expert', { worst: true }],
  'expert+why': ['expert', { visitors: 'why', look: true }],
  'expert, gifts': ['expert', { level: 5, prove: true }],
  'note, heir': ['note', { heir: 'best', look: true, prove: true }],
  'expert, heir': ['expert', { heir: 'best', look: true, prove: true }],
  'note, gifts and heir': ['note', { level: 5, heir: 'best', look: true, prove: true }],
  'expert, gifts and heir': ['expert', { level: 5, heir: 'best', look: true, prove: true }],
  'expert, careless': ['expert', { careless: true }],
  direct: ['direct', { look: true, prove: true }],
  'direct, incubator': ['direct', { incubator: true, look: true, prove: true }],
  'direct+': ['directPlus', { look: true }],
  random: ['random', { look: true, prove: true }],
};
/** They follow the note, so they may never miss an order. */
const NEVER_MISS = Object.keys(ROWS).filter(
  (name) => /^(tip|note|expert)/.test(name) && !name.includes('careless'),
);

/* ------------------------------------------------------------------ worker */

async function work() {
  const game = await import(asModule(workerData.code));
  const data = dataOf(game, workerData);
  parentPort.on('message', ({ name, weeks, from, seeds }) => {
    const [player, setup] = ROWS[name];
    const runs = seeds.map((seed) => {
      const heir = setup.heir && weeks === 12 ? bestHeir(game, seed, player, data, setup) : null;
      game.work.mostFacts = 0;
      const { state, ...run } = game.playHatchery(seed, player, data, { ...setup, weeks, heir });
      const { points, missed, money } = state;
      const stars = game.stars(points, weeks);
      const big = game.hasBig(state);
      return { ...run, points, missed, money, stars, big, facts: game.work.mostFacts };
    });
    parentPort.postMessage({ from, runs });
  });
}

/** Whom a careful player would take along: the most moves, then the highest values. */
function bestHeir({ playHatchery, childrenOf, heirOf }, seed, player, data, { level }) {
  const { state } = playHatchery(`${seed}${PARENT_SEED}`, player, data, { level });
  const worth = ({ moves, ivs }) => 1000 * moves.length + ivs.reduce((sum, one) => sum + one, 0);
  const [best] = [...childrenOf(state)].sort((a, b) => worth(b) - worth(a));
  return best ? heirOf(best) : null;
}

const asModule = (code) => `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;

function dataOf({ parseBreeding, parseTraits }, { breeding, traits }) {
  const data = parseBreeding(breeding, parseTraits(traits));
  if (!data) throw new Error('breeding.json and traits.json do not belong together');
  return data;
}

/* -------------------------------------------------------------------- main */

async function main() {
  const options = readOptions(process.argv.slice(2));
  const started = performance.now();
  const code = await bundle();
  const groups = options.weeks.flatMap((weeks) =>
    options.only.map((name) => ({ name, weeks, runs: [] })),
  );
  await playAll(code, options, groups);
  const log = options.json ? () => {} : console.log;
  const rows = options.weeks.flatMap((weeks) => {
    log(`\n${weeks} weeks, ${options.runs} runs each`);
    const own = new Map(
      groups.filter((group) => group.weeks === weeks).map(({ name, runs }) => [name, runs]),
    );
    return TABLES[options.table](log, weeks, own);
  });
  if (options.json) for (const row of rows) console.log(JSON.stringify(row));
  const seconds = ((performance.now() - started) / 1000).toFixed(1);
  log(`\nseeds "${options.seed}", ${seconds} s`);
}

function fail(message) {
  console.error(`hatchery-sim: ${message}`);
  process.exit(1);
}

function readOptions(args) {
  const given = {
    table: 'bands',
    runs: '300',
    seed: 'sim',
    weeks: '12,6',
    only: '',
    threads: '3',
    json: false,
  };
  for (let i = 0; i < args.length; i++) {
    const name = args[i].replace(/^--/, '');
    if (!args[i].startsWith('--') || !(name in given)) fail(`what is "${args[i]}"?`);
    given[name] =
      typeof given[name] === 'boolean' ? true : (args[++i] ?? fail(`${name} needs a value`));
  }
  const whole = (name, least, most) => {
    const value = Number(given[name]);
    if (!Number.isInteger(value) || value < least || value > most)
      fail(`--${name} is a number from ${least} to ${most}`);
    return value;
  };
  if (!(given.table in TABLES)) fail(`--table is one of ${Object.keys(TABLES).join(', ')}`);
  const weeks = given.weeks.split(',').map(Number);
  if (!weeks.every((n) => n === 12 || n === 6)) fail('--weeks is 12, 6 or 12,6');
  // A comma is also in some names, so it only separates when no space follows.
  const only = given.only ? given.only.split(/,(?! )/) : Object.keys(ROWS);
  for (const name of only) if (!(name in ROWS)) fail(`nobody is called "${name}"`);
  return {
    table: given.table,
    runs: whole('runs', 2, 1_000_000),
    seed: given.seed,
    weeks,
    only,
    threads: whole('threads', 1, MAX_THREADS),
    json: given.json,
  };
}

/** The rules and the players as one module, never written to disk. */
async function bundle() {
  const result = await build({
    stdin: {
      contents: `export { playHatchery } from './src/testing/hatchery-bot';
export { hasBig, stars } from './src/app/game/modes/hatchery/score';
export { childrenOf, heirOf } from './src/app/game/modes/hatchery/meta';
export { work } from './src/app/game/modes/hatchery/solver';
export { parseBreeding } from './src/app/core/api/breeding-data';
export { parseTraits } from './src/app/core/api/trait-index';`,
      resolveDir: fileURLToPath(new URL('..', import.meta.url)),
      loader: 'ts',
    },
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'neutral',
    target: 'es2022',
    plugins: [NO_ANGULAR],
  });
  return result.outputFiles[0].text;
}

/** The parser of the data shares its file with the loader, which nobody calls here. */
const NO_ANGULAR = {
  name: 'no-angular',
  setup({ onResolve, onLoad }) {
    onResolve({ filter: /^@angular\// }, ({ path }) => ({ path, namespace: 'none' }));
    onLoad({ filter: /.*/, namespace: 'none' }, () => ({
      contents: `export class InjectionToken {}
const none = () => undefined;
export { none as inject, none as signal, none as computed, none as Injectable, none as effect };`,
    }));
  },
};

const readData = (name) =>
  JSON.parse(readFileSync(new URL(`../public/data/${name}.json`, import.meta.url), 'utf8'));

/** Every worker gets a new piece of work as soon as it is done with the last one. */
async function playAll(code, { runs, seed, threads }, groups) {
  const seeds = Array.from({ length: runs }, (_, n) => `hatchery:${seed}:${n}`);
  const jobs = groups.flatMap((group) =>
    Array.from({ length: Math.ceil(runs / BATCH) }, (_, b) => ({
      group,
      from: b * BATCH,
      seeds: seeds.slice(b * BATCH, (b + 1) * BATCH),
    })),
  );
  const shared = { code, breeding: readData('breeding'), traits: readData('traits') };
  await Promise.all(
    Array.from({ length: Math.min(threads, jobs.length) }, async () => {
      const worker = new Worker(new URL(import.meta.url), { workerData: shared });
      try {
        for (let job = jobs.pop(); job; job = jobs.pop()) {
          const { group, ...rest } = job;
          const done = await new Promise((resolve, reject) => {
            worker.removeAllListeners();
            worker.once('message', resolve);
            worker.once('error', reject);
            worker.postMessage({ name: group.name, weeks: group.weeks, ...rest });
          });
          // In the order of the seeds, so that two players can be compared run by run.
          done.runs.forEach((run, i) => (group.runs[done.from + i] = run));
        }
      } finally {
        await worker.terminate();
      }
    }),
  );
}

/* ----------------------------------------------------------------- numbers */

const sumOf = (runs, of) => runs.reduce((sum, run) => sum + of(run), 0);
const meanOf = (runs, of) => sumOf(runs, of) / runs.length;
const pct = (runs, hit) => 100 * meanOf(runs, (run) => Number(hit(run)));
const errorOf = (runs, of) => {
  const mean = meanOf(runs, of);
  return Math.sqrt(meanOf(runs, (run) => (of(run) - mean) ** 2) / runs.length);
};
const shareError = (runs, hit) => 100 * errorOf(runs, (run) => Number(hit(run)));
const quantile = (numbers, p) =>
  [...numbers].sort((a, b) => a - b)[Math.min(numbers.length - 1, Math.floor(p * numbers.length))];
const most = (runs, of) => runs.reduce((max, run) => Math.max(max, of(run)), 0);
const show = (value, error, digits = 1) =>
  value.toFixed(digits) + (error === undefined ? '' : ` +-${error.toFixed(digits)}`);

const points = (run) => run.points;
const starOf = (n) => (run) => run.stars >= n;
const hasBig = (run) => run.big;
/** Without the big order. */
const normal = (run) => run.kinds[0] + run.kinds[1] + run.kinds[2];
const isPromised = (name) => NEVER_MISS.includes(name);

/** One band of section 10: both ends belong to it. */
function band(log, name, value, least, highest, error) {
  const isOk = value >= least && value <= highest;
  log(`${isOk ? 'ok   ' : 'FAILS'} ${name}: ${show(value, error)} (band ${least} to ${highest})`);
  return { band: name, value, error, least, highest, isOk };
}

/* ------------------------------------------------------------------ tables */

const TABLES = {
  bands(log, weeks, groups) {
    const rows = [...groups].map(([name, runs]) => printRow(log, weeks, name, runs));
    log('');
    return [...rows, ...bandsOf(log, weeks, groups)];
  },

  weeks(log, weeks, groups) {
    return [...groups].flatMap(([name, runs]) => {
      const log12 = runs.flatMap((run) => run.log);
      if (!log12.length) return [];
      const perWeek = (hit) =>
        Array.from({ length: weeks }, (_, w) =>
          pct(
            log12.filter(({ week }) => week === w + 1),
            hit,
          ),
        );
      const row = {
        name,
        weeks,
        empty: perWeek(({ empty }) => empty > 0),
        alone: perWeek(({ empty }) => empty === 2),
        idle: perWeek(({ isIdle }) => isIdle),
        free: perWeek(({ isFree }) => isFree),
        conflict: perWeek(({ isConflict }) => isConflict),
      };
      log(`${name}, percent of the runs in week 1, 2, ...`);
      for (const [key, words] of [
        ['empty', 'an empty client slot'],
        ['alone', 'no client at all'],
        ['idle', 'the tip has nothing to do'],
        ['free', 'the note does not want the nest'],
        ['conflict', 'two orders want the nest'],
      ])
        log(`  ${words.padEnd(34)} ${row[key].map((v) => v.toFixed(0).padStart(3)).join(' ')}`);
      return [row];
    });
  },
};

function printRow(log, weeks, name, runs) {
  const row = {
    name,
    weeks,
    asked: sumOf(runs, (run) => run.asked),
    missed: sumOf(runs, (run) => run.missed),
    mean: meanOf(runs, points),
    error: errorOf(runs, points),
    median: quantile(runs.map(points), 0.5),
    stars: [1, 2, 3].map((n) => pct(runs, starOf(n))),
    big: pct(runs, hasBig),
    kinds: [0, 1, 2].map((kind) => meanOf(runs, (run) => run.kinds[kind])),
    crowd: most(runs, (run) => run.crowd),
    broken: sumOf(runs, (run) => run.broken),
    wrongNone: sumOf(runs, (run) => run.wrongNone),
    bought: meanOf(runs, (run) => run.bought),
    second: meanOf(runs, (run) => run.second),
    bytes: most(runs, (run) => run.bytes),
  };
  const searches = runs.flatMap((run) => run.log.map((week) => week.searches));
  if (searches.length) {
    row.searches = [0.5, 0.99, 1].map((p) => quantile(searches, p));
    row.facts = most(runs, (run) => run.facts);
  }
  log(
    `${name.padEnd(17)} asked ${row.asked}, missed ${row.missed}; points ` +
      `${show(row.mean, row.error, 0)}, median ${row.median}; stars ` +
      `${row.stars.map((v) => v.toFixed(0)).join('/')} %; big ${show(row.big, shareError(runs, hasBig))} %; ` +
      `kinds ${row.kinds.map((v) => v.toFixed(1)).join('/')}; crowd ${row.crowd}` +
      (row.bought ? `; visitors ${show(row.bought)}` : '') +
      (row.second ? `; second pairs ${show(row.second)}` : '') +
      (row.searches ? `; searches ${row.searches.join('/')}, facts ${row.facts}` : ''),
  );
  return row;
}

function bandsOf(log, weeks, groups) {
  const out = [];
  const add = (...args) => out.push(band(log, ...args));
  const share = (name, runs, hit, least, highest) =>
    add(name, pct(runs, hit), least, highest, shareError(runs, hit));
  const { note, expert, direct, random } = Object.fromEntries(groups);

  // One line for all who are asked: the worst of them.
  const worst = (name, asked, of, highest) => {
    const all = [...groups].filter(([player]) => asked(player, ROWS[player][1]));
    if (!all.length) return;
    const values = all.map(([, runs]) => of(runs));
    const value = Math.max(...values);
    const who = value > highest ? `, ${all[values.indexOf(value)][0]}` : '';
    add(`${name} (${all.length} players${who})`, value, 0, highest);
  };
  const looks = (_, { look }) => Boolean(look);
  const sum = (key) => (runs) => sumOf(runs, (run) => run[key]);
  worst('orders missed', isPromised, sum('missed'), 0);
  worst('runs without the big order', isPromised, (runs) => sumOf(runs, (run) => !run.big), 0);
  worst('promises of the forecast that broke', (_, { prove }) => prove, sum('broken'), 0);
  worst('called impossible and then not', looks, sum('wrongNone'), 0);
  worst(
    'animals and eggs at once',
    () => true,
    (runs) => most(runs, (run) => run.crowd),
    ROOM,
  );
  worst(
    'searches in one week change',
    looks,
    (runs) => most(runs, ({ log: own }) => most(own, (week) => week.searches)),
    MOST_SEARCHES,
  );
  worst(
    'facts in one search',
    () => true,
    (runs) => most(runs, (run) => run.facts),
    MOST_FACTS,
  );
  if (note) {
    share('note: third star', note, starOf(3), 10, 45);
    add(
      'note: normal orders',
      meanOf(note, normal),
      weeks === 12 ? 7 : 3,
      99,
      errorOf(note, normal),
    );
    share('note: empty slot in week 1', note, ({ log: own }) => own[0].empty > 0, 0, 0);
  }
  if (expert) share('expert: third star', expert, starOf(3), 55, 80);
  if (direct) {
    share('direct: first star', direct, starOf(1), 65, 90);
    share('direct: big order', direct, hasBig, 2, 20);
  }
  // Below 2, so 2 itself is too many.
  if (random) share('random: big order', random, hasBig, 0, 1.99);
  if (note && expert) out.push(better(log, 'expert over note', note, expert, 7));
  // Whoever thinks more gets more.
  const ranked = ['random', 'direct', 'direct+', 'note', 'expert'].filter((name) =>
    groups.has(name),
  );
  for (const [i, name] of ranked.slice(1).entries()) {
    const [less, more] = [ranked[i], name].map((one) => quantile(groups.get(one).map(points), 0.5));
    add(`median of ${name} over ${ranked[i]}, points`, more - less, 1, 20_000);
  }
  for (const [name, base] of [
    ['note+why', note],
    ['note+blind', note],
    ['expert+why', expert],
  ])
    if (base && groups.has(name))
      out.push(better(log, `${name} over none`, base, groups.get(name), -2));
  return out;
}

/** How many percent more points than `base` with the same seeds. */
function better(log, name, base, runs, least) {
  const mean = meanOf(base, points);
  // Run by run, so the error is that of the differences.
  const gains = runs.map((run, i) => (100 * (run.points - base[i].points)) / mean);
  const one = (v) => v;
  return band(log, `${name}, percent`, meanOf(gains, one), least, 1000, errorOf(gains, one));
}

// Last, because the tables are constants of this file.
if (isMainThread) await main();
else await work();
