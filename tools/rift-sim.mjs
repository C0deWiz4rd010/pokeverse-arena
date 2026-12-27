/**
 * Plays Rift Hunter without a browser and says how hard it is. The players are in
 * src/testing/rift-bot.ts and rift-player.ts, whole runs in rift-run.ts. Every number comes with its
 * standard error: two that lie closer together than twice that are the same number.
 *
 * Fights in a row, HP carried over, no boons:
 *
 *   node tools/rift-sim.mjs --seeds 300 --bot simple --kits free --zone 1 --rooms 5
 *
 *   --zone 1|2|3   the zone of the rooms (1)    --rooms N     rooms in a row, HP carried over (5)
 *   --room N       start with this room, 0 to 14, instead of the first of the zone
 *   --kind KIND    fight or elite (fight)
 *
 * Whole runs through all 15 rooms, with bosses, doors, cards, trader, rest and riddles:
 *
 *   node tools/rift-sim.mjs --runs --seeds 28 --bot walker,simple --kits all
 *
 *   --bot LIST     simple, good, walker, still, or several of them with commas (both = simple,good)
 *   --walker       short for --bot walker       --risk N      0 to 5 (0)
 *   --camp full    with --runs: everything from the camp, none = nothing (none), daily = what the
 *                  Daily Run has, which belongs to --risk 1
 *   --gifts        with --runs: the same runs with and without a boon, a set or an item from the start
 *   --damage N     help from the options: damage taken, 100, 70 or 40 percent (100)
 *   --warn N       and how long warnings take, 100, 130 or 160 percent (100)
 *
 * Bosses alone, for whoever stands there and holds all buttons, with the build of that door; --bot
 * plays them with somebody else, --hp N comes with N percent of the HP (100):
 *
 *   node tools/rift-sim.mjs --still --seeds 30 --kits all
 *
 * The way out of every attack of the bosses for the slowest Pokémon and without a dodge, from every
 * half tile of their rooms and from the places of grids that do not fit the tiles, with shorter
 * and longer warnings (src/app/game/rift/boss-proof.testing.ts); some minutes:
 *
 *   node tools/rift-sim.mjs --proof
 *
 * What boons, sets and items change in the same 40 fights (src/testing/rift-measure.ts):
 *
 *   node tools/rift-sim.mjs --gifts --rounds 10 --seed report
 *
 * For all of them:
 *   --seeds N      seeds per kit (200)          --seed TEXT   beginning of every seed (sim)
 *   --kits LIST    free, all, or dex numbers like 25,448 (free; all with --runs and --still)
 *   --late N       ticks before the end at which the simple bot leaves a warning, 0 = never;
 *                  without it the number follows from the size of the warning
 *   --only TEXT    with --gifts: only those whose name contains it; with --runs also several, with
 *                  commas, like set-fire,leftovers
 *   --threads N    worker threads, 1 to 4 (4)   --json        one line of JSON per row
 *
 * Tune with one --seed and report the numbers of another one: whoever tunes until the numbers of
 * one sample look right has fitted them to that sample. Win rates compare rooms, kits and builds.
 * They say little about people, because they hang on when a bot looks up.
 *
 * The simulation is bundled in memory with esbuild, which Angular brings along: plain Node cannot
 * load it, because game code imports without file extensions. The same options always give the same
 * numbers, however many threads there are.
 */
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import * as report from './lib/rift-report.mjs';

/** More would slow down whatever else runs on the machine. */
const MAX_THREADS = 4;
/** Calls per piece of work. */
const BATCH = 5;
/**
 * Units between two places of the proof: half a tile, and two that do not divide it. The narrowest
 * places lie between those of an even grid.
 */
const PROOF_GRIDS = [443, 512, 700];
/**
 * 85: the shorter warnings from risk 2 on. More than 100: the help in the options, 110 and 136 together
 * with that risk.
 */
const PROOF_WARNINGS = [85, 100, 110, 130, 136, 160];

if (isMainThread) await main();
else await work();

/** A worker calls a function of the simulation with one list of arguments after the other. */
async function work() {
  const game = await import(asModule(workerData.code));
  parentPort.on('message', ({ call, list }) =>
    parentPort.postMessage(list.map((args) => game[call](...args))),
  );
}

function asModule(code) {
  return `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
}

/* -------------------------------------------------------------------- main */

async function main() {
  const options = readOptions(process.argv.slice(2));
  const started = performance.now();
  const code = await bundle();
  const game = await import(asModule(code));
  const kits =
    { free: game.FREE_KITS, all: game.ALL_KITS }[options.kits] ??
    options.kits.split(',').map(Number);
  const unknown = kits.filter((kit) => !game.ALL_KITS.includes(kit));
  if (unknown.length) {
    fail(`no kit for ${unknown.join(', ')}; there are ${game.ALL_KITS.join(', ')}`);
  }
  const mode = options.proof
    ? proof
    : options.still
      ? bosses
      : options.gifts
        ? options.runs
          ? giftRuns
          : gifts
        : options.runs
          ? runs
          : fights;
  const play = (calls, batch) => playAll(code, options.threads, calls, batch);
  const rows = await mode({ ...options, kits, game, play });
  if (options.json) for (const row of rows) console.log(JSON.stringify(row));
  else console.log(`\n${((performance.now() - started) / 1000).toFixed(1)} s`);
}

/** All pairs of a plan and a seed as calls, and the results back by plan. */
async function playPlans(play, call, plans, seedsOf, argsOf) {
  const calls = plans.flatMap((plan) => seedsOf(plan).map((seed) => [call, argsOf(plan, seed)]));
  const results = await play(calls);
  let at = 0;
  return plans.map((plan) => ({ plan, results: seedsOf(plan).map(() => results[at++]) }));
}

function seedList({ seeds, seed }, own = '') {
  return Array.from({ length: seeds }, (_, n) => `${seed}${own} ${n}`);
}

/* ------------------------------------------------------------------- modes */

async function fights(o) {
  const { play, bots, kits, rooms, kind, late } = o;
  if (bots.some((bot) => bot !== 'simple' && bot !== 'good')) {
    fail('single fights are for the simple and the good bot');
  }
  const plans = bots.flatMap((bot) => kits.map((species) => ({ species, bot, kind, rooms, late })));
  const played = await playPlans(
    play,
    'playRooms',
    plans,
    () => seedList(o),
    (plan, seed) => [plan, seed],
  );
  return report.fights(played, o);
}

/** Every kit has seeds of its own, so that no two runs share a map and the errors are honest. */
function ownSeeds(o) {
  return ({ species }) => seedList(o, ` ${species}`);
}

async function runs(o) {
  const { play, bots, kits, late, risk, assist, json, game, camp } = o;
  const perks = game.CAMPS[camp];
  const plans = bots.flatMap((player) =>
    kits.map((species) => ({ species, player, late, risk, assist, perks })),
  );
  const played = await playPlans(play, 'playRun', plans, ownSeeds(o), (plan, seed) => [plan, seed]);
  checkHelp(played, assist);
  checkCamp(played, perks);
  if (!json) {
    console.log(`Damage taken ${assist.damagePct} %, warnings ${assist.warnPct} %, camp: ${camp}`);
  }
  return report.runs(played, o);
}

/** Numbers for a help that never reached the run would look right and mean nothing. */
function checkHelp(played, { damagePct, warnPct }) {
  for (const { state } of played.flatMap(({ results }) => results)) {
    if (state.assist.damagePct !== damagePct || state.assist.warnPct !== warnPct) {
      fail('the runs were played without the help of --damage and --warn');
    }
  }
}

/** The same for what comes from the camp. */
function checkCamp(played, perks) {
  for (const { state } of played.flatMap(({ results }) => results)) {
    if (JSON.stringify(state.perks) !== JSON.stringify(perks)) {
      fail('the runs were played without the camp of --camp');
    }
  }
}

async function giftRuns(o) {
  const { play, bots, kits, late, risk, game, only, assist } = o;
  const names = only.split(',');
  const gifts = game.ALL_GIFTS.filter((gift) => names.some((name) => gift.includes(name)));
  if (!gifts.length) fail(`no gift is called "${only}"`);
  const plans = bots.flatMap((player) =>
    [undefined, ...gifts].flatMap((gift) =>
      kits.map((species) => ({ species, player, late, risk, gift, assist })),
    ),
  );
  const played = await playPlans(play, 'playRun', plans, ownSeeds(o), (plan, seed) => [plan, seed]);
  checkHelp(played, assist);
  return report.giftRuns(played, o);
}

async function bosses(o) {
  const { play, bots, kits, late, risk, game } = o;
  const plans = bots.flatMap((player) =>
    game.BOSS_ROOMS.flatMap((room) =>
      kits.map((species) => ({ species, player, late, risk, room })),
    ),
  );
  const played = await playPlans(play, 'playBoss', plans, ownSeeds(o), (plan, seed) => [
    plan,
    plan.room,
    o.hp,
    seed,
  ]);
  return report.bosses(played, o);
}

async function gifts({ play, game, rounds, seed, only, json }) {
  const cases = game.giftCases().filter(({ name }) => name.includes(only));
  if (!cases.length) fail(`no gift is called "${only}"`);
  // Most cases are compared with the same fights.
  const setups = [
    ...new Map(cases.flatMap((one) => [one.without, one.with]).map((s) => [s.key, s])).values(),
  ];
  const played = await playPlans(
    play,
    'playRound',
    setups,
    () => Array.from({ length: rounds }, (_, round) => `${seed} ${round}`),
    (setup, own) => [setup, own],
  );
  const fightsOf = new Map(played.map(({ plan, results }) => [plan.key, results.flat()]));
  const rows = cases.map(({ name, without, with: having }) => ({
    name,
    ...game.effectOf(fightsOf.get(without.key), fightsOf.get(having.key)),
  }));
  return report.gifts(rows, { rounds, seed, json });
}

async function proof({ play, game, json }) {
  // Only for two attacks in a row are longer warnings a question of their own.
  const jobs = PROOF_GRIDS.flatMap((grid) =>
    game.proofSteps().flatMap((one) =>
      PROOF_WARNINGS.filter((warnPct) => one.step.then || warnPct <= 100).map((warnPct) => ({
        ...one,
        warnPct,
        grid,
      })),
    ),
  );
  const results = await play(
    jobs.map(({ grid, ...job }) => ['prove', [job, grid]]),
    1,
  );
  const rows = jobs.map(({ boss, step, warnPct, grid }, n) => ({
    name: `${boss} ${game.stepName(step)} at ${warnPct} %, grid ${grid}`,
    ...results[n],
  }));
  return report.proof(rows, { json });
}

/* ----------------------------------------------------------------- options */

function fail(message) {
  console.error(`rift-sim: ${message}`);
  process.exit(1);
}

function readOptions(args) {
  const given = {
    seeds: '200',
    seed: 'sim',
    bot: '',
    kits: '',
    zone: '1',
    rooms: '5',
    room: '',
    kind: 'fight',
    late: '',
    risk: '0',
    damage: '100',
    warn: '100',
    camp: 'none',
    hp: '100',
    threads: String(MAX_THREADS),
    json: false,
    gifts: false,
    runs: false,
    walker: false,
    still: false,
    proof: false,
    rounds: '10',
    only: '',
  };
  for (let i = 0; i < args.length; i++) {
    const name = args[i].replace(/^--/, '');
    if (!args[i].startsWith('--') || !(name in given)) fail(`what is "${args[i]}"?`);
    given[name] =
      typeof given[name] === 'boolean' ? true : (args[++i] ?? fail(`${name} needs a value`));
  }
  const whole = (name, least, most) => {
    const value = Number(given[name]);
    if (!Number.isInteger(value) || value < least || value > most) {
      fail(`--${name} is a number from ${least} to ${most}`);
    }
    return value;
  };
  const oneOf = (name, steps) =>
    steps.find((step) => String(step) === given[name]) ??
    fail(`--${name} is one of ${steps.join(', ')}`);
  const assist = {
    tempo: 100,
    warnPct: oneOf('warn', [100, 130, 160]),
    damagePct: oneOf('damage', [100, 70, 40]),
  };
  if (!given.runs && (assist.warnPct !== 100 || assist.damagePct !== 100)) {
    fail('--damage and --warn need --runs');
  }
  const camp = oneOf('camp', ['none', 'full', 'daily']);
  if (camp !== 'none' && (!given.runs || given.gifts)) {
    fail('--camp needs --runs and does not go together with --gifts');
  }
  if (!['fight', 'elite'].includes(given.kind)) fail('--kind is one of fight, elite');
  const first = given.room === '' ? (whole('zone', 1, 3) - 1) * 5 : whole('room', 0, 14);
  const rooms = Array.from({ length: whole('rooms', 1, 15) }, (_, n) => first + n);
  if (rooms.at(-1) > 14) fail('room 14 is the last one');
  return {
    seeds: whole('seeds', 1, 1_000_000),
    seed: given.seed,
    bots: readBots(given),
    kits: given.kits || (given.runs || given.still ? 'all' : 'free'),
    kind: given.kind,
    late: given.late === '' ? undefined : whole('late', 0, 60),
    risk: whole('risk', 0, 5),
    assist,
    camp,
    hp: whole('hp', 1, 100),
    rooms,
    threads: whole('threads', 1, MAX_THREADS),
    json: given.json,
    gifts: given.gifts,
    runs: given.runs,
    still: given.still,
    proof: given.proof,
    rounds: whole('rounds', 1, 1000),
    only: given.only,
  };
}

function readBots({ bot, walker, still }) {
  if (bot === '') return [walker ? 'walker' : still ? 'still' : 'simple'];
  const bots = bot === 'both' ? ['simple', 'good'] : bot.split(',');
  const known = ['simple', 'good', 'walker', 'still'];
  if (bots.some((one) => !known.includes(one))) fail(`--bot takes ${known.join(', ')} and both`);
  return bots;
}

/* ----------------------------------------------------------------- workers */

/** The simulation and the players as one module, never written to disk. */
async function bundle() {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const result = await build({
    stdin: {
      contents: `export { FREE_KITS, playRooms } from './src/testing/rift-bot';
export { BOSS_ROOMS, playBoss, playRun } from './src/testing/rift-run';
export { giftCases, playRound, effectOf } from './src/testing/rift-measure';
export { proofSteps, prove, stepName } from './src/app/game/rift/boss-proof.testing';
import { BOON_IDS, FAMILIES } from './src/app/game/rift/boons';
import { ITEM_IDS } from './src/app/game/rift/items';
import { dailyRun } from './src/app/game/rift/daily';
import { KITS } from './src/app/game/rift/data/kits';
import { EMPTY_RIFT_META } from './src/app/game/rift/meta';
import { perksOf } from './src/app/game/rift/perks';
const { camp } = EMPTY_RIFT_META;
export const CAMPS = {
  none: perksOf(camp),
  full: perksOf({ ...camp, hp: 3, rerolls: 3, sparks: 3, packs: [1, 2] }),
  // The same on every day.
  daily: dailyRun('2026-01-01').perks,
};
export const ALL_KITS = KITS.map((kit) => kit.species);
export const ALL_GIFTS = [...BOON_IDS, ...ITEM_IDS, ...FAMILIES.map((family) => 'set-' + family)];`,
      resolveDir: root,
      loader: 'ts',
    },
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'neutral',
    target: 'es2022',
  });
  return result.outputFiles[0].text;
}

/**
 * Plays `calls`, each the name of a function and its arguments, and returns the results in the same
 * order. Every worker gets a new piece of work as soon as it is done with the last one.
 */
async function playAll(code, threads, calls, batch = BATCH) {
  const jobs = [];
  for (let at = 0; at < calls.length; ) {
    const [call] = calls[at];
    const list = [];
    const start = at;
    while (list.length < batch && calls[at]?.[0] === call) list.push(calls[at++][1]);
    jobs.push({ start, call, list });
  }
  const results = Array(calls.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(threads, jobs.length) }, async () => {
      const worker = new Worker(new URL(import.meta.url), { workerData: { code } });
      try {
        while (next < jobs.length) {
          const { start, call, list } = jobs[next++];
          const done = await new Promise((resolve, reject) => {
            worker.removeAllListeners();
            worker.once('message', resolve);
            worker.once('error', reject);
            worker.postMessage({ call, list });
          });
          done.forEach((result, n) => (results[start + n] = result));
        }
      } finally {
        await worker.terminate();
      }
    }),
  );
  return results;
}
