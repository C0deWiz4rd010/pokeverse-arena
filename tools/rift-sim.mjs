/**
 * Plays Rift Hunter rooms without a browser and says how hard they are: win rate, time, damage by
 * who dealt it and how many attacks were announced. The bots are in src/testing/rift-bot.ts.
 *
 *   node tools/rift-sim.mjs --seeds 300 --bot simple --kits free --zone 1 --rooms 5
 *
 * Options, all of them optional:
 *   --seeds N      seeds per kit (200)          --seed TEXT   beginning of every seed (sim)
 *   --bot ID       simple, good or both (simple)
 *   --kits LIST    free, all, or dex numbers like 25,448 (free)
 *   --zone 1|2|3   the zone of the rooms (1)    --rooms N     rooms in a row, HP carried over (5)
 *   --room N       start with this room, 0 to 14, instead of the first of the zone
 *   --kind KIND    fight or elite (fight)       --threads N   worker threads, 1 to 12 (8)
 *   --late N       ticks before the end at which the simple bot leaves a warning, 0 = never (15)
 *   --json         one line of JSON per kit and bot instead of a table
 *
 * With --gifts it measures boons, sets and items instead (src/testing/rift-measure.ts):
 *
 *   node tools/rift-sim.mjs --gifts --rounds 10 --seed report
 *
 *   --gifts        what each of them changes in the same 40 fights, with its standard error
 *   --rounds N     rounds of 40 fights (10)     --only TEXT   only those whose name contains it
 *   --seed, --threads and --json as above; all other options are not used
 *
 * With --runs it plays whole runs through all 15 rooms, with doors, cards, trader, rest and riddles
 * (src/app/game/rift/run.ts). The choices are simple ones: always the first door, the first card or
 * a heal when hurt. Bosses do not fight before D-6b, so their rooms count as cleared at once, and
 * the numbers say nothing about the balance yet:
 *
 *   node tools/rift-sim.mjs --runs --seeds 50 --bot good --kits all
 *
 *   --runs         --seeds, --seed, --bot, --kits, --late, --threads and --json as above
 *
 * Tune with one --seed and report the numbers of another one, with at least 2000 seeds per kit:
 * whoever tunes until the numbers of one sample look right has fitted them to that sample. A
 * win rate also hangs on --late, so it compares rooms and kits, not players.
 *
 * The simulation is bundled in memory with esbuild, which Angular brings along: plain Node cannot
 * load it, because game code imports without file extensions. The same options always give the same
 * numbers, however many threads there are.
 */
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const MAX_THREADS = 12;
/** Seeds per piece of work. */
const BATCH = 10;

if (isMainThread) await main();
else await work();

/* ------------------------------------------------------------------ worker */

async function work() {
  const game = await import(asModule(workerData.code));
  const { playRooms, playRound } = game;
  parentPort.on('message', (job) => {
    const { plan, setup, seeds } = job;
    if (plan?.whole)
      parentPort.postMessage({ plan, runs: seeds.map((seed) => playRun(game, plan, seed)) });
    else if (setup) parentPort.postMessage({ ...job, fights: playRound(setup, job.seed) });
    else parentPort.postMessage({ plan, runs: seeds.map((seed) => playRooms(plan, seed)) });
  });
}

/** A whole run, from the first room to the end. */
function playRun(game, { species, bot, late }, seed) {
  const { H, createBot, heroSpec, maxHpOf, newRun, playRoom, reduceRun, roomOf } = game;
  let s = newRun({
    species,
    risk: 0,
    daily: false,
    assist: { tempo: 100, warnPct: 100, damagePct: 100 },
    perks: { hp: 0, rerolls: 0, sparks: 0, items: [] },
  });
  while (s.phase !== 'end') {
    let action;
    if (s.phase !== 'room') action = choose(game, s, seed);
    else {
      const room = roomOf(s, seed);
      let result = { outcome: 'cleared', hp: s.hp, ticks: 0, kills: 0 };
      let { revived } = s;
      // A boss only walks around until D-6b, and its room would never end.
      if (room.kind !== 'boss') {
        result = playRoom(room, heroSpec(s), seed, createBot(bot, late), undefined, (w) => {
          revived = w.h[H.revived] === 1;
        });
      }
      if (result.outcome === 'running') return { endless: true, room: s.room, state: s };
      const { hp, ticks, kills } = result;
      action =
        result.outcome === 'cleared'
          ? { t: 'cleared', hp, revived, ticks, kills }
          : { t: 'down', ticks, kills };
    }
    const next = reduceRun(s, action, seed);
    if (next === s) throw new Error(`refused ${JSON.stringify(action)} in ${JSON.stringify(s)}`);
    s = next;
  }
  return { endless: false, room: s.room, state: s, share: s.hp / maxHpOf(s) };
}

function choose({ PRICES, maxHpOf, offersOf, restBoons, riddleOf }, s, seed) {
  const isHurt = s.hp * 10 < maxHpOf(s) * 6;
  switch (s.phase) {
    case 'fork':
      return { t: 'door', i: 0 };
    case 'offer':
      return {
        t: 'pick',
        i: Math.max(
          0,
          offersOf(s, seed).findIndex(({ t }) => t === 'heal'),
        ),
      };
    case 'shop':
      if (isHurt && s.sparks >= PRICES.heal) return { t: 'buy', i: 3 };
      return s.sparks >= PRICES.card ? { t: 'buy', i: 0 } : { t: 'skip' };
    case 'rest':
      return { t: 'rest', i: isHurt || restBoons(s).length === 0 ? 0 : 1 };
    case 'riddle':
      return { t: 'answer', i: riddleOf(s, seed).right };
  }
}

function asModule(code) {
  return `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
}

/* -------------------------------------------------------------------- main */

async function main() {
  const options = readOptions(process.argv.slice(2));
  const started = performance.now();
  const code = await bundle();
  if (options.gifts) return measureGifts(code, options);
  const { FREE_KITS, ALL_KITS } = await import(asModule(code));
  const kits =
    { free: FREE_KITS, all: ALL_KITS }[options.kits] ?? options.kits.split(',').map(Number);
  const unknown = kits.filter((kit) => !ALL_KITS.includes(kit));
  if (unknown.length) fail(`no kit for ${unknown.join(', ')}; there are ${ALL_KITS.join(', ')}`);

  const plans = options.bots.flatMap((bot) =>
    kits.map((species) => ({
      species,
      bot,
      kind: options.kind,
      rooms: options.rooms,
      late: options.late,
      whole: options.runs,
    })),
  );
  const runs = new Map(plans.map((plan) => [keyOf(plan), []]));
  await playAll(code, options.threads, jobsFor(plans, options), ({ plan, runs: some }) =>
    runs.get(keyOf(plan)).push(...some),
  );
  const seconds = (performance.now() - started) / 1000;
  const sumUp = options.runs ? runSummary : summary;
  const rows = plans.map((plan) => sumUp(plan, runs.get(keyOf(plan))));
  if (options.json) for (const row of rows) console.log(JSON.stringify(row));
  else if (options.runs) printRuns(rows, options, seconds);
  else print(rows, options, seconds);
}

function keyOf({ species, bot }) {
  return `${bot} ${species}`;
}

function fail(message) {
  console.error(`rift-sim: ${message}`);
  process.exit(1);
}

function readOptions(args) {
  const given = {
    seeds: '200',
    seed: 'sim',
    bot: 'simple',
    kits: 'free',
    zone: '1',
    rooms: '5',
    room: '',
    kind: 'fight',
    late: '',
    threads: '8',
    json: false,
    gifts: false,
    runs: false,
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
    if (!Number.isInteger(value) || value < least || value > most)
      fail(`--${name} is a number from ${least} to ${most}`);
    return value;
  };
  const oneOf = (name, values) =>
    values.includes(given[name]) ? given[name] : fail(`--${name} is one of ${values.join(', ')}`);
  const first = given.room === '' ? (whole('zone', 1, 3) - 1) * 5 : whole('room', 0, 14);
  const rooms = Array.from({ length: whole('rooms', 1, 15) }, (_, n) => first + n);
  if (rooms.at(-1) > 14) fail('room 14 is the last one');
  const bot = oneOf('bot', ['simple', 'good', 'both']);
  return {
    seeds: whole('seeds', 1, 1_000_000),
    seed: given.seed,
    bots: bot === 'both' ? ['simple', 'good'] : [bot],
    kits: given.kits,
    kind: oneOf('kind', ['fight', 'elite']),
    late: given.late === '' ? undefined : whole('late', 0, 60),
    rooms,
    threads: whole('threads', 1, MAX_THREADS),
    json: given.json,
    gifts: given.gifts,
    runs: given.runs,
    rounds: whole('rounds', 1, 1000),
    only: given.only,
  };
}

/** The simulation and the bots as one module, never written to disk. */
async function bundle() {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const result = await build({
    stdin: {
      contents: `export { FREE_KITS, createBot, playRoom, playRooms } from './src/testing/rift-bot';
export * from './src/app/game/rift/run';
export { riddleOf } from './src/app/game/rift/riddle';
export { H } from './src/app/game/rift/world';
export { giftCases, playRound, effectOf } from './src/testing/rift-measure';
import { KITS } from './src/app/game/rift/data/kits';
export const ALL_KITS = KITS.map((kit) => kit.species);`,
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

function jobsFor(plans, { seeds, seed }) {
  return plans.flatMap((plan) =>
    Array.from({ length: Math.ceil(seeds / BATCH) }, (_, b) => ({
      plan,
      seeds: Array.from(
        { length: Math.min(BATCH, seeds - b * BATCH) },
        (_, n) => `${seed} ${b * BATCH + n}`,
      ),
    })),
  );
}

/** Every worker gets a new piece of work as soon as it is done with the last one. */
async function playAll(code, threads, jobs, done) {
  const count = Math.min(threads, jobs.length);
  await Promise.all(
    Array.from({ length: count }, async () => {
      const worker = new Worker(new URL(import.meta.url), { workerData: { code } });
      try {
        for (let job = jobs.pop(); job; job = jobs.pop()) {
          done(
            await new Promise((resolve, reject) => {
              worker.removeAllListeners();
              worker.once('message', resolve);
              worker.once('error', reject);
              worker.postMessage(job);
            }),
          );
        }
      } finally {
        await worker.terminate();
      }
    }),
  );
}

/* -------------------------------------------------------------------- gifts */

async function measureGifts(code, { rounds, seed, threads, only, json }) {
  const { giftCases, effectOf } = await import(asModule(code));
  const cases = giftCases().filter(({ name }) => name.includes(only));
  if (!cases.length) fail(`no gift is called "${only}"`);
  // Most cases are compared with the same fights.
  const setups = new Map(cases.flatMap((one) => [one.without, one.with]).map((s) => [s.key, s]));
  const played = new Map([...setups.keys()].map((key) => [key, []]));
  const jobs = [...setups.values()].flatMap((setup) =>
    Array.from({ length: rounds }, (_, round) => ({ setup, round, seed: `${seed} ${round}` })),
  );
  await playAll(code, threads, jobs, ({ setup, round, fights }) => {
    played.get(setup.key)[round] = fights;
  });
  const rows = cases.map(({ name, without, with: having }) => ({
    name,
    ...effectOf(played.get(without.key).flat(), played.get(having.key).flat()),
  }));
  if (json) return rows.forEach((row) => console.log(JSON.stringify(row)));
  console.log(`${rounds} x 40 fights, seeds "${seed}"; percent, with standard error\n`);
  const cell = (value, error) => `${value.toFixed(1)} +-${error.toFixed(1)}`.padStart(15);
  console.log(`${' '.repeat(32)}${'deals more'.padStart(15)}${'loses less'.padStart(15)}  effect`);
  for (const row of rows) {
    const { name, dealtMore, dealtError, lostLess, lostError, effect } = row;
    const line = name.padEnd(32) + cell(dealtMore, dealtError) + cell(lostLess, lostError);
    console.log(line + effect.toFixed(1).padStart(8));
  }
}

/* ------------------------------------------------------------------ results */

function summary({ species, bot, rooms }, runs) {
  const add = (into, from) => {
    for (const [name, value] of Object.entries(from)) into[name] = (into[name] ?? 0) + value;
  };
  const taken = {};
  const warnings = {};
  let won = 0;
  let endless = 0;
  let played = 0;
  let ticks = 0;
  const lostIn = {};
  for (const run of runs) {
    const last = run.at(-1);
    if (last.outcome === 'cleared') won++;
    else if (last.outcome === 'running') endless++;
    else lostIn[last.room] = (lostIn[last.room] ?? 0) + 1;
    for (const room of run) {
      played++;
      ticks += room.ticks;
      add(taken, room.taken);
      add(warnings, room.warnings);
    }
  }
  const perRoom = (sums) =>
    Object.fromEntries(
      Object.entries(sums).map(([name, sum]) => [name, +(sum / played).toFixed(1)]),
    );
  return {
    species,
    bot,
    runs: runs.length,
    rooms: rooms.length,
    winPct: +((100 * won) / runs.length).toFixed(1),
    endless,
    secondsPerRoom: +(ticks / 60 / played).toFixed(1),
    lostIn,
    takenPerRoom: perRoom(taken),
    warningsPerRoom: perRoom(warnings),
  };
}

function print(rows, { rooms, kind, seed, late }, seconds) {
  const list = (sums) =>
    Object.entries(sums)
      .sort(([, a], [, b]) => b - a)
      .map(([name, value]) => `${name} ${value}`)
      .join(', ');
  const bots = late === undefined ? '' : `, simple bot leaves ${late} ticks before the end`;
  console.log(
    `${kind} rooms ${rooms[0]} to ${rooms.at(-1)}, HP carried over, no boons, seeds "${seed}"${bots}\n`,
  );
  for (const row of rows) {
    // The error of a share of so many runs.
    const p = row.winPct / 100;
    const error = (100 * Math.sqrt((p * (1 - p)) / row.runs)).toFixed(1);
    console.log(
      `${row.bot} bot, kit ${row.species}: won ${row.winPct} % (+-${error}) of ${row.runs}, ` +
        `${row.secondsPerRoom} s per room${row.endless ? `, ${row.endless} WITHOUT AN END` : ''}`,
    );
    console.log(`  lost in room: ${list(row.lostIn) || 'none'}`);
    console.log(`  HP lost per room: ${list(row.takenPerRoom) || 'none'}`);
    console.log(`  warnings per room: ${list(row.warningsPerRoom)}`);
  }
  console.log(`\n${seconds.toFixed(1)} s`);
}

/* --------------------------------------------------------------- whole runs */

function runSummary({ species, bot }, runs) {
  const mean = (of) => +(runs.reduce((sum, run) => sum + of(run), 0) / runs.length).toFixed(1);
  const lostIn = {};
  for (const { endless, room, state } of runs)
    if (!endless && !state.won) lostIn[room] = (lostIn[room] ?? 0) + 1;
  return {
    species,
    bot,
    runs: runs.length,
    wonPct: mean(({ state }) => (state.won ? 100 : 0)),
    endless: runs.filter(({ endless }) => endless).length,
    lostIn,
    actions: mean(({ state }) => state.rev),
    fightSeconds: mean(({ state }) => state.ticks / 60),
    boons: mean(({ state }) => state.build.boons.length),
    items: mean(({ state }) => state.build.items.length),
    shards: mean(({ state }) => state.shards),
  };
}

function printRuns(rows, { seed }, seconds) {
  console.log(`Whole runs, boss rooms counted as cleared, seeds "${seed}"\n`);
  for (const row of rows) {
    const lost = Object.entries(row.lostIn).map(([room, count]) => `${room}: ${count}`);
    console.log(
      `${row.bot} bot, kit ${row.species}: ${row.wonPct} % of ${row.runs} to the end, ` +
        `${row.fightSeconds} s of fights, ${row.boons} boons, ${row.items} items, ` +
        `${row.shards} shards, ${row.actions} actions` +
        (row.endless ? `, ${row.endless} WITHOUT AN END` : ''),
    );
    console.log(`  lost in room: ${lost.join(', ') || 'none'}`);
  }
  console.log(`\n${seconds.toFixed(1)} s`);
}
